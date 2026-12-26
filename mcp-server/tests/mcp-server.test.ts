import fs from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp as createBackendApp } from "../../backend/dist/app.js";
import {
  connectDatabase,
  disconnectDatabase,
  runInTransaction,
} from "../../backend/dist/config/database.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../../backend/dist/models/index.js";
import { createMcpApp } from "../src/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, "../../data/twiggy_genie_v1");

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

function parseToolJson(result: Awaited<ReturnType<Client["callTool"]>>) {
  const first = Array.isArray(result.content) ? result.content[0] : undefined;
  const text = first && "text" in first ? String(first.text) : "{}";
  return {
    isError: Boolean(result.isError),
    body: JSON.parse(text),
  };
}

describe("Twiggy Genie MCP Server (Streamable HTTP + Official Dataset + SQLite)", () => {
  let backendServer: Server;
  let backendUrl: string;
  let mcpServer: Server;
  let mcpUrl: string;
  let closeSessions: () => Promise<void>;
  let aliceToken: string;
  let bobToken: string;
  let peanutDishId: string;
  let expensiveDishId: string;

  beforeAll(async () => {
    // Boot real SQLite (:memory:) backend with official twiggy_genie_v1 subset
    connectDatabase(":memory:");
    const restaurants = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "restaurants.json"), "utf8")
    ) as RawRestaurant[];
    const dishes = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "dishes.json"), "utf8")
    ) as RawDish[];

    const selectedRestIds = new Set(["R001", "R002"]);
    const selectedRests = restaurants.filter((r) => selectedRestIds.has(r.id));
    const selectedDishes = dishes.filter((d) => selectedRestIds.has(d.restaurant_id));
    peanutDishId = selectedDishes.find(
      (d) => d.restaurant_id === "R001" && d.allergens.includes("peanut")
    )!.id;
    expensiveDishId = selectedDishes
      .filter((d) => d.restaurant_id === "R001" && d.allergens.length === 0)
      .sort((a, b) => b.price - a.price)[0].id;

    runInTransaction(() => {
      for (const r of selectedRests) {
        upsertRestaurantBySourceId({
          id: r.id,
          sourceId: r.id,
          name: r.name,
          description: r.description,
          cuisines: [r.cuisine],
          city: r.city,
          rating: r.rating,
          isOpen: r.is_open,
          currency: "INR",
          rawAttributes: r as unknown as Record<string, unknown>,
        });
      }
      for (const d of selectedDishes) {
        upsertMenuItemBySourceId({
          id: d.id,
          sourceId: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          price: d.price,
          currency: "INR",
          isAvailable: true,
          dietaryTags: d.jain_friendly ? [d.veg_type, "jain"] : [d.veg_type],
          allergens: d.allergens,
          ingredients: null,
          preparationTimeMinutes: d.prep_minutes,
          rating: d.rating,
          rawAttributes: d as unknown as Record<string, unknown>,
        });
      }
    });

    const backendApp = createBackendApp();
    backendServer = backendApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => backendServer.once("listening", () => resolve()));
    const bAddr = backendServer.address();
    if (!bAddr || typeof bAddr === "string") throw new Error("Bad backend address");
    backendUrl = `http://127.0.0.1:${bAddr.port}`;

    // Register Alice (peanut allergy, ₹500 budget cap) and Bob (no allergy, ₹2000 cap)
    const aliceRes = await fetch(`${backendUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Alice MCP",
        email: "alice-mcp@example.com",
        password: "StrongPassword123!",
        safetyProfile: {
          allergies: ["peanut"],
          dietaryPreferences: ["veg"],
          budgetCapAmount: 500,
          budgetCurrency: "INR",
          blockUnknownAllergens: false,
        },
      }),
    });
    aliceToken = ((await aliceRes.json()) as { accessToken: string }).accessToken;

    const bobRes = await fetch(`${backendUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Bob MCP",
        email: "bob-mcp@example.com",
        password: "StrongPassword123!",
        safetyProfile: {
          allergies: [],
          dietaryPreferences: [],
          budgetCapAmount: 2000,
          budgetCurrency: "INR",
          blockUnknownAllergens: false,
        },
      }),
    });
    bobToken = ((await bobRes.json()) as { accessToken: string }).accessToken;

    // Boot live MCP server pointing at live backend
    const { app: mcpApp, sessionManager } = createMcpApp({
      backendUrl,
      endpointPath: "/mcp",
      allowedHosts: ["localhost", "127.0.0.1"],
    });
    closeSessions = () => sessionManager.closeAll();
    mcpServer = mcpApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => mcpServer.once("listening", () => resolve()));
    const mAddr = mcpServer.address();
    if (!mAddr || typeof mAddr === "string") throw new Error("Bad MCP address");
    mcpUrl = `http://127.0.0.1:${mAddr.port}`;
  });

  afterAll(async () => {
    await closeSessions?.();
    await new Promise<void>((resolve) => mcpServer?.close(() => resolve()));
    await new Promise<void>((resolve) => backendServer?.close(() => resolve()));
    disconnectDatabase();
  });

  async function connectMcpClient(token: string) {
    const transport = new StreamableHTTPClientTransport(new URL(`${mcpUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: "vitest-mcp-client", version: "1.0.0" });
    await client.connect(transport);
    return { client, transport };
  }

  it("exposes /health and rejects unauthenticated /mcp requests", async () => {
    const health = await fetch(`${mcpUrl}/health`);
    expect(health.status).toBe(200);
    const body = (await health.json()) as { transport: string; status: string };
    expect(body.status).toBe("ok");
    expect(body.transport).toBe("streamable-http");

    const unauth = await fetch(`${mcpUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "unauth", version: "1.0" },
        },
      }),
    });
    expect(unauth.status).toBe(401);
  });

  it("lists all required tools and executes catalog, filter, cart, safety, checkout, order, and tracking flows over Streamable HTTP", async () => {
    const alice = await connectMcpClient(aliceToken);
    const bob = await connectMcpClient(bobToken);

    try {
      const toolList = await alice.client.listTools();
      const toolNames = toolList.tools.map((t) => t.name);
      for (const expected of [
        "search_restaurants",
        "search_menu_items",
        "get_restaurant_details",
        "get_restaurant_menu",
        "get_menu_item_details",
        "filter_food",
        "get_safety_profile",
        "add_to_cart",
        "view_cart",
        "update_cart",
        "remove_cart_item",
        "checkout",
        "place_order",
        "list_my_orders",
        "track_order_status",
        "update_order_address",
        "cancel_order",
      ]) {
        expect(toolNames).toContain(expected);
      }

      // Cross-user session hijack blocked (Bob tries using Alice's sessionId)
      const hijack = await fetch(`${mcpUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bobToken}`,
          "mcp-session-id": alice.transport.sessionId!,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list", params: {} }),
      });
      expect(hijack.status).toBe(403);

      // 1. search_restaurants
      const sr = parseToolJson(
        await alice.client.callTool({
          name: "search_restaurants",
          arguments: { name: "Chaat", city: "Bengaluru" },
        })
      );
      expect(sr.isError).toBe(false);
      expect(sr.body.data.items[0].id).toBe("R001");

      // 2. get_restaurant_details
      const rd = parseToolJson(
        await alice.client.callTool({
          name: "get_restaurant_details",
          arguments: { restaurantId: "R001" },
        })
      );
      expect(rd.isError).toBe(false);
      expect(rd.body.data.restaurant.name).toBe("Chaat Hub 1");

      // 3. get_restaurant_menu (safeForMe=true excludes peanut dish for Alice)
      const rm = parseToolJson(
        await alice.client.callTool({
          name: "get_restaurant_menu",
          arguments: { restaurantId: "R001", safeForMe: true, limit: 25 },
        })
      );
      expect(rm.isError).toBe(false);
      const rmIds = rm.body.data.items.map((i: { id: string }) => i.id);
      expect(rmIds).not.toContain(peanutDishId);

      // 4. search_menu_items
      const sm = parseToolJson(
        await alice.client.callTool({
          name: "search_menu_items",
          arguments: { q: "Dosa", dietary: "veg", maxPrice: 400 },
        })
      );
      expect(sm.isError).toBe(false);
      expect(sm.body.data.items.length).toBeGreaterThan(0);

      // 5. get_menu_item_details
      const md = parseToolJson(
        await alice.client.callTool({
          name: "get_menu_item_details",
          arguments: { itemId: "D0001" },
        })
      );
      expect(md.isError).toBe(false);
      expect(md.body.data.item.allergySafety.status).toBe("SAFE");

      // 6. filter_food (cuisine + dietary + budget)
      const ff = parseToolJson(
        await alice.client.callTool({
          name: "filter_food",
          arguments: { cuisine: "South Indian", city: "Bengaluru", dietary: "veg", maxBudget: 400 },
        })
      );
      expect(ff.isError).toBe(false);
      expect(ff.body.appliedSafety.effectiveMaxPrice).toBe(400);
      expect(ff.body.restaurants.items[0].id).toBe("R001");

      // 7. get_safety_profile
      const sp = parseToolJson(
        await alice.client.callTool({ name: "get_safety_profile", arguments: {} })
      );
      expect(sp.isError).toBe(false);
      expect(sp.body.data.user.safetyProfile.allergies).toEqual(["peanut"]);

      // 8. Allergy guardrail blocks Alice from adding peanut dish via MCP
      const blockedAllergy = parseToolJson(
        await alice.client.callTool({
          name: "add_to_cart",
          arguments: { menuItemId: peanutDishId, quantity: 1 },
        })
      );
      expect(blockedAllergy.isError).toBe(true);
      expect(blockedAllergy.body.error.code).toBe("ALLERGY_BLOCKED");

      // 9. Add safe dish D0001 (₹343) and D0002 (₹286), view/update/remove
      const added1 = parseToolJson(
        await alice.client.callTool({
          name: "add_to_cart",
          arguments: { menuItemId: "D0001", quantity: 1 },
        })
      );
      expect(added1.isError).toBe(false);
      expect(added1.body.data.cart.total).toBe(343);

      const added2 = parseToolJson(
        await alice.client.callTool({
          name: "add_to_cart",
          arguments: { menuItemId: "D0002", quantity: 1 },
        })
      );
      expect(added2.isError).toBe(false);

      // Update D0002 qty -> 2
      const upd = parseToolJson(
        await alice.client.callTool({
          name: "update_cart",
          arguments: { menuItemId: "D0002", quantity: 2 },
        })
      );
      expect(upd.isError).toBe(false);
      expect(upd.body.data.cart.guardrails.budget.status).toBe("EXCEEDED"); // > ₹500 cap

      // Budget guardrail blocks checkout placement while > ₹500
      const overBudget = parseToolJson(
        await alice.client.callTool({
          name: "place_order",
          arguments: {
            idempotencyKey: "mcp-overbudget-0001",
            deliveryAddress: "42 MG Road, Bengaluru",
            confirmOrder: true,
          },
        })
      );
      expect(overBudget.isError).toBe(true);
      expect(overBudget.body.error.code).toBe("BUDGET_EXCEEDED");

      // Remove D0002 -> cart is back within ₹500 budget (₹343)
      const rem = parseToolJson(
        await alice.client.callTool({
          name: "remove_cart_item",
          arguments: { menuItemId: "D0002" },
        })
      );
      expect(rem.isError).toBe(false);
      expect(rem.body.data.cart.total).toBe(343);

      // Bob's cart is completely isolated and empty
      const bobCart = parseToolJson(
        await bob.client.callTool({ name: "view_cart", arguments: {} })
      );
      expect(bobCart.isError).toBe(false);
      expect(bobCart.body.data.cart.items).toEqual([]);

      // 10. checkout preview
      const chk = parseToolJson(
        await alice.client.callTool({ name: "checkout", arguments: {} })
      );
      expect(chk.isError).toBe(false);
      expect(chk.body.data.preview.requiresConfirmation).toBe(true);
      expect(chk.body.data.preview.total).toBe(343);

      // 11. place_order WITHOUT explicit confirmation blocked at MCP layer
      const unconfirmed = parseToolJson(
        await alice.client.callTool({
          name: "place_order",
          arguments: {
            idempotencyKey: "mcp-unconfirmed-0001",
            deliveryAddress: "42 MG Road, Bengaluru",
            confirmOrder: false,
          },
        })
      );
      expect(unconfirmed.isError).toBe(true);
      expect(unconfirmed.body.error.code).toBe("CONFIRMATION_REQUIRED");

      // 12. place_order WITH explicit confirmation succeeds
      const placed = parseToolJson(
        await alice.client.callTool({
          name: "place_order",
          arguments: {
            idempotencyKey: "mcp-confirmed-0001",
            deliveryAddress: "42 MG Road, Bengaluru",
            confirmOrder: true,
          },
        })
      );
      expect(placed.isError).toBe(false);
      const orderId = placed.body.data.order.id as string;
      expect(placed.body.data.order.status).toBe("PLACED");

      // 13. list_my_orders (Alice sees 1, Bob sees 0)
      const aliceOrders = parseToolJson(
        await alice.client.callTool({ name: "list_my_orders", arguments: {} })
      );
      expect(aliceOrders.body.data.totalItems).toBe(1);

      const bobOrders = parseToolJson(
        await bob.client.callTool({ name: "list_my_orders", arguments: {} })
      );
      expect(bobOrders.body.data.totalItems).toBe(0);

      // 14. track_order_status (Alice succeeds, Bob gets 404 NOT_FOUND)
      const aliceTrack = parseToolJson(
        await alice.client.callTool({
          name: "track_order_status",
          arguments: { orderId },
        })
      );
      expect(aliceTrack.isError).toBe(false);
      expect(aliceTrack.body.data.tracking.status).toBe("PLACED");

      const bobTrack = parseToolJson(
        await bob.client.callTool({
          name: "track_order_status",
          arguments: { orderId },
        })
      );
      expect(bobTrack.isError).toBe(true);
      expect(bobTrack.body.error.code).toBe("NOT_FOUND");

      // 15. update_order_address (Bob blocked with 404, Alice succeeds)
      const bobEdit = parseToolJson(
        await bob.client.callTool({
          name: "update_order_address",
          arguments: { orderId, deliveryAddress: "Bob Hijack Address 99" },
        })
      );
      expect(bobEdit.isError).toBe(true);
      expect(bobEdit.body.error.code).toBe("NOT_FOUND");

      const aliceEdit = parseToolJson(
        await alice.client.callTool({
          name: "update_order_address",
          arguments: { orderId, deliveryAddress: "100 Indiranagar, Bengaluru" },
        })
      );
      expect(aliceEdit.isError).toBe(false);
      expect(aliceEdit.body.data.order.deliveryAddress).toBe("100 Indiranagar, Bengaluru");

      // 16. cancel_order (Bob blocked with 404, Alice succeeds)
      const bobCancel = parseToolJson(
        await bob.client.callTool({
          name: "cancel_order",
          arguments: { orderId },
        })
      );
      expect(bobCancel.isError).toBe(true);
      expect(bobCancel.body.error.code).toBe("NOT_FOUND");

      const aliceCancel = parseToolJson(
        await alice.client.callTool({
          name: "cancel_order",
          arguments: { orderId },
        })
      );
      expect(aliceCancel.isError).toBe(false);
      expect(aliceCancel.body.data.order.status).toBe("CANCELLED");

      // Typed schema validation check (invalid restaurant ID returns MCP validation error)
      const invalidRes = await alice.client.callTool({
        name: "get_restaurant_details",
        arguments: { restaurantId: "bad!id" },
      });
      expect(invalidRes.isError).toBe(true);
      const invalidText =
        Array.isArray(invalidRes.content) && invalidRes.content[0] && "text" in invalidRes.content[0]
          ? String(invalidRes.content[0].text)
          : "";
      expect(invalidText).toContain("Input validation error");

      // Terminate session cleanly
      const delRes = await fetch(`${mcpUrl}/mcp`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${aliceToken}`,
          "mcp-session-id": alice.transport.sessionId!,
        },
      });
      expect(delRes.status).toBe(200);
    } finally {
      await alice.client.close().catch(() => {});
      await bob.client.close().catch(() => {});
    }

    expect(expensiveDishId).toBeTruthy();
  });
});
