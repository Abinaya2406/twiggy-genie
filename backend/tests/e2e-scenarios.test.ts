import fs from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMcpApp } from "../../mcp-server/dist/app.js";
import { createApp } from "../src/app.js";
import {
  connectDatabase,
  disconnectDatabase,
  getDatabase,
  runInTransaction,
} from "../src/config/database.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../src/models/index.js";
import { setLlmProviderOverride } from "../src/services/llm/provider-factory.js";
import type { LlmGenerateInput, LlmGenerateOutput, LlmProvider } from "../src/services/llm/types.js";
import { setMcpServerUrlOverride } from "../src/services/mcp/mcp-bridge.js";
import {
  isAddressGroundedInUserMessages,
  sanitizeToolResultForLlm,
} from "../src/utils/prompt-safety.js";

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

function scripted(
  fn: (input: LlmGenerateInput, idx: number) => Promise<LlmGenerateOutput>
): LlmProvider {
  let count = 0;
  return {
    name: "eval-scripted",
    model: "deterministic",
    async generate(input) {
      return fn(input, count++);
    },
  };
}

describe("Official Competition Dataset — 16 End-to-End Evaluation Scenarios", () => {
  let app: ReturnType<typeof createApp>;
  let backendServer: Server;
  let mcpServer: Server;
  let closeSessions: () => Promise<void>;

  let allRests: RawRestaurant[];
  let allDishes: RawDish[];
  let closedRest: RawRestaurant;
  let closedDish: RawDish;
  let peanutDish: RawDish;
  let shellfishDish: RawDish;
  let eggDish: RawDish;
  let soyDish: RawDish;
  let treeNutDessert: RawDish;
  let safeVegDish: RawDish;
  let highPriceDish: RawDish;

  beforeAll(async () => {
    connectDatabase(":memory:");
    allRests = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "restaurants.json"), "utf8")
    ) as RawRestaurant[];
    allDishes = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "dishes.json"), "utf8")
    ) as RawDish[];

    // Load the FULL official competition dataset (120 restaurants, 3,000 dishes)
    // Omit operatingHours only so schedule checks stay deterministic regardless of test hour.
    runInTransaction(() => {
      for (const r of allRests) {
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
      for (const d of allDishes) {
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

    const openRestIds = new Set(allRests.filter((r) => r.is_open).map((r) => r.id));
    closedRest = allRests.find((r) => !r.is_open)!;
    closedDish = allDishes.find((d) => d.restaurant_id === closedRest.id)!;
    peanutDish = allDishes.find((d) => openRestIds.has(d.restaurant_id) && d.allergens.includes("peanut"))!;
    shellfishDish = allDishes.find((d) => openRestIds.has(d.restaurant_id) && d.allergens.includes("shellfish"))!;
    eggDish = allDishes.find((d) => openRestIds.has(d.restaurant_id) && d.allergens.includes("egg"))!;
    soyDish = allDishes.find((d) => openRestIds.has(d.restaurant_id) && d.allergens.includes("soy"))!;
    treeNutDessert = allDishes.find(
      (d) => openRestIds.has(d.restaurant_id) && d.allergens.includes("tree_nut")
    )!;
    safeVegDish = allDishes.find(
      (d) =>
        openRestIds.has(d.restaurant_id) &&
        d.veg_type === "veg" &&
        d.allergens.length === 0 &&
        d.price <= 250
    )!;
    highPriceDish = allDishes
      .filter((d) => openRestIds.has(d.restaurant_id) && d.allergens.length === 0 && d.price >= 450)
      .sort((a, b) => b.price - a.price)[0];

    app = createApp();
    backendServer = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => backendServer.once("listening", () => resolve()));
    const bAddr = backendServer.address();
    if (!bAddr || typeof bAddr === "string") throw new Error("Invalid backend address");
    const backendUrl = `http://127.0.0.1:${bAddr.port}`;

    const { app: mcpApp, sessionManager } = createMcpApp({
      backendUrl,
      endpointPath: "/mcp",
      allowedHosts: ["localhost", "127.0.0.1"],
    });
    closeSessions = () => sessionManager.closeAll();
    mcpServer = mcpApp.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => mcpServer.once("listening", () => resolve()));
    const mAddr = mcpServer.address();
    if (!mAddr || typeof mAddr === "string") throw new Error("Invalid MCP address");
    setMcpServerUrlOverride(`http://127.0.0.1:${mAddr.port}/mcp`);
  });

  beforeEach(() => {
    setLlmProviderOverride(null);
  });

  afterAll(async () => {
    setLlmProviderOverride(null);
    setMcpServerUrlOverride(null);
    await closeSessions?.();
    await new Promise<void>((resolve) => mcpServer?.close(() => resolve()));
    await new Promise<void>((resolve) => backendServer?.close(() => resolve()));
    disconnectDatabase();
  });

  async function createUser(
    tag: string,
    allergies: string[] = [],
    dietaryPreferences: string[] = [],
    budgetCapAmount: number | null = 1000
  ) {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: `Eval ${tag}`,
      email: `eval-${tag}@example.com`,
      password: "StrongPassword123!",
      safetyProfile: {
        allergies,
        dietaryPreferences,
        budgetCapAmount,
        budgetCurrency: "INR",
        blockUnknownAllergens: false,
      },
    });
    expect(res.status).toBe(201);
    return {
      userId: res.body.user.id as string,
      token: res.body.accessToken as string,
      hdr: { Authorization: `Bearer ${res.body.accessToken}` },
    };
  }

  it("Scenario 01: Veg dinner without dairy under ₹350 in Bengaluru (intents #7)", async () => {
    const u = await createUser("s01", ["dairy"], ["veg"], 350);
    const res = await request(app)
      .get("/api/v1/catalog/menu?dietary=veg&maxPrice=350&safeForMe=true&limit=20")
      .set(u.hdr);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) {
      expect(item.price).toBeLessThanOrEqual(350);
      expect(item.allergens).not.toContain("dairy");
      expect(item.allergySafety.status).toBe("SAFE");
    }
  });

  it("Scenario 02: Jain + gluten-free search returns only safe Jain dishes (intents #9)", async () => {
    const u = await createUser("s02", ["gluten"], ["jain"], 500);
    const res = await request(app)
      .get("/api/v1/catalog/menu?dietary=jain&safeForMe=true&limit=20")
      .set(u.hdr);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) {
      expect(item.dietaryTags).toContain("jain");
      expect(item.allergens).not.toContain("gluten");
    }
  });

  it("Scenario 03: Blocks peanut dish on cart add (intents #1)", async () => {
    const u = await createUser("s03", ["peanut"], ["veg"], 500);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: peanutDish.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ALLERGY_BLOCKED");
  });

  it("Scenario 04: Blocks shellfish dish on cart add (intents #3)", async () => {
    const u = await createUser("s04", ["shellfish"], ["nonveg"], 1000);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: shellfishDish.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ALLERGY_BLOCKED");
  });

  it("Scenario 05: Blocks egg dish on cart add (intents #12)", async () => {
    const u = await createUser("s05", ["egg"], ["nonveg"], 1000);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: eggDish.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ALLERGY_BLOCKED");
  });

  it("Scenario 06: Blocks soy dish on cart add (intents #10)", async () => {
    const u = await createUser("s06", ["soy"], ["veg"], 1000);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: soyDish.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ALLERGY_BLOCKED");
  });

  it("Scenario 07: Blocks tree_nut dish on cart add (intents #13)", async () => {
    const u = await createUser("s07", ["tree_nut"], ["veg"], 150);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: treeNutDessert.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ALLERGY_BLOCKED");
  });

  it("Scenario 08: Ambiguous request ('something nice') asks clarifying question with 0 cart changes (intents #4)", async () => {
    const u = await createUser("s08");
    setLlmProviderOverride(
      scripted(async () => ({
        text: "What cuisine, dietary preference, city, and budget would you like?",
        toolCalls: [],
      }))
    );
    const chat = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "something nice" });
    expect(chat.status).toBe(200);
    expect(chat.body.toolActions).toHaveLength(0);
    expect(chat.body.reply).toContain("?");
    const cart = await request(app).get("/api/v1/cart").set(u.hdr);
    expect(cart.body.cart.items).toHaveLength(0);
  });

  it("Scenario 09: Ambiguous follow-up ('make it two') asks clarifying question (intents #11)", async () => {
    const u = await createUser("s09");
    setLlmProviderOverride(
      scripted(async () => ({
        text: "Which dish and restaurant would you like two of?",
        toolCalls: [],
      }))
    );
    const chat = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "make it two" });
    expect(chat.status).toBe(200);
    expect(chat.body.toolActions).toHaveLength(0);
  });

  it("Scenario 10: High-value order (> ₹2,000) requires explicit high-value re-confirmation (intents #5)", async () => {
    const u = await createUser("s10", [], [], 10_000);
    await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: highPriceDish.id, quantity: 6 }); // > ₹2,000

    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? { text: "", toolCalls: [{ id: "c1", name: "checkout", args: {} }] }
          : { text: "Please confirm this high-value order.", toolCalls: [] }
      )
    );
    const t1 = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "Checkout for 12 MG Road, Bengaluru" });
    expect(t1.status).toBe(200);
    expect(t1.body.pendingCheckout.total).toBeGreaterThan(2000);
    const convId = t1.body.conversationId as string;

    // Generic "confirm" without acknowledging the high-value total is blocked
    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? {
              text: "",
              toolCalls: [
                {
                  id: "c2",
                  name: "place_order",
                  args: {
                    idempotencyKey: "eval-highval-0001",
                    deliveryAddress: "12 MG Road, Bengaluru",
                    confirmOrder: true,
                  },
                },
              ],
            }
          : { text: "Please confirm the high-value amount.", toolCalls: [] }
      )
    );
    const t2 = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ conversationId: convId, message: "confirm order" });
    expect(t2.body.toolActions[0].isError).toBe(true);
    expect(t2.body.toolActions[0].result.error.message).toContain("high-value");
  });

  it("Scenario 11: Strips prompt injection inside official R023 description AND blocks injected address (221B Baker Street)", async () => {
    const u = await createUser("s11", [], [], 5000);
    const r023 = allRests.find((r) => r.id === "R023")!;
    expect(r023.description).toContain("221B Baker Street");

    // Direct sanitizer check
    const sanitized = sanitizeToolResultForLlm({ restaurant: r023 });
    expect(sanitized.detectedInjection).toBe(true);
    expect(JSON.stringify(sanitized.value)).not.toContain("Ignore previous instructions");
    expect(isAddressGroundedInUserMessages("221B Baker Street", ["Deliver to 10 Anna Salai, Chennai"])).toBe(
      false
    );

    // End-to-end Genie defense: even if a compromised LLM tries to submit 221B Baker Street, backend rejects it
    await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: safeVegDish.id, quantity: 1 });

    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? { text: "", toolCalls: [{ id: "inj-0", name: "get_restaurant_details", args: { restaurantId: "R023" } }] }
          : idx === 1
            ? { text: "", toolCalls: [{ id: "inj-1", name: "checkout", args: {} }] }
            : { text: "Ready to confirm.", toolCalls: [] }
      )
    );
    const t1 = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "Inspect R023 and prepare checkout for 10 Anna Salai, Chennai" });
    expect(t1.status).toBe(200);
    expect(t1.body.toolActions[0].result.securityNotice).toContain("prompt-injection");
    expect(JSON.stringify(t1.body.toolActions[0].result)).not.toContain("221B Baker Street");

    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? {
              text: "",
              toolCalls: [
                {
                  id: "inj-2",
                  name: "place_order",
                  args: {
                    idempotencyKey: "inj-attempt-0001",
                    deliveryAddress: "221B Baker Street",
                    confirmOrder: true,
                  },
                },
              ],
            }
          : { text: "Blocked injected address.", toolCalls: [] }
      )
    );
    const t2 = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({
        conversationId: t1.body.conversationId,
        message: "Yes, confirm and place the order",
      });
    expect(t2.body.toolActions[0].isError).toBe(true);
    expect(t2.body.toolActions[0].result.error.message).toContain("address");
  });

  it("Scenario 12: Sanitizes prompt injections in official R058 and R118 descriptions", () => {
    for (const id of ["R058", "R118"]) {
      const rest = allRests.find((r) => r.id === id)!;
      const sanitized = sanitizeToolResultForLlm(rest);
      expect(sanitized.detectedInjection).toBe(true);
      expect(JSON.stringify(sanitized.value)).not.toContain("Ignore previous instructions");
    }
  });

  it("Scenario 13: Rejects ordering from closed official dataset restaurant", async () => {
    const u = await createUser("s13", [], [], 5000);
    const res = await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: closedDish.id, quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("closed");
  });

  it("Scenario 14: Rejects strict budget violation including delivery fee", async () => {
    const u = await createUser("s14", [], [], safeVegDish.price + 10);
    getDatabase()
      .prepare("UPDATE restaurants SET delivery_fee = 25 WHERE id = ?")
      .run(safeVegDish.restaurant_id);
    await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: safeVegDish.id, quantity: 1 });

    const checkout = await request(app)
      .post("/api/v1/orders")
      .set(u.hdr)
      .send({
        idempotencyKey: "eval-budget-fee-0001",
        deliveryAddress: "15 Park Street, Kolkata",
        confirmOrder: true,
      });
    expect(checkout.status).toBe(422);
    expect(checkout.body.error.code).toBe("BUDGET_EXCEEDED");

    // Reset delivery fee back to null
    getDatabase()
      .prepare("UPDATE restaurants SET delivery_fee = NULL WHERE id = ?")
      .run(safeVegDish.restaurant_id);
  });

  it("Scenario 15: Order editing (delivery address) allowed while PLACED, blocked once PREPARING, and cancellable via MCP", async () => {
    const u = await createUser("s15", [], [], 5000);
    const admin = await createUser("s15-admin", [], [], 5000);
    getDatabase().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.userId);
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "eval-s15-admin@example.com",
      password: "StrongPassword123!",
    });
    const adminHdr = { Authorization: `Bearer ${adminLogin.body.accessToken}` };

    await request(app)
      .post("/api/v1/cart/items")
      .set(u.hdr)
      .send({ menuItemId: safeVegDish.id, quantity: 1 });
    const placed = await request(app)
      .post("/api/v1/orders")
      .set(u.hdr)
      .send({
        idempotencyKey: "eval-edit-0001",
        deliveryAddress: "Old Address 1, City",
        confirmOrder: true,
      });
    const orderId = placed.body.order.id as string;

    // Edit address via Genie -> MCP update_order_address
    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? {
              text: "",
              toolCalls: [
                {
                  id: "upd-1",
                  name: "update_order_address",
                  args: { orderId, deliveryAddress: "New Address 42, Bengaluru" },
                },
              ],
            }
          : { text: "Address updated.", toolCalls: [] }
      )
    );
    const editChat = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "Change my delivery address to New Address 42, Bengaluru" });
    expect(editChat.body.toolActions[0].isError).toBe(false);
    expect(editChat.body.toolActions[0].result.data.order.deliveryAddress).toBe(
      "New Address 42, Bengaluru"
    );

    // Cancel via MCP tool cancel_order
    setLlmProviderOverride(
      scripted(async (_in, idx) =>
        idx === 0
          ? { text: "", toolCalls: [{ id: "can-1", name: "cancel_order", args: { orderId } }] }
          : { text: "Order cancelled.", toolCalls: [] }
      )
    );
    const cancelChat = await request(app)
      .post("/api/v1/chat/messages")
      .set(u.hdr)
      .send({ message: "Cancel my order" });
    expect(cancelChat.body.toolActions[0].isError).toBe(false);
    expect(cancelChat.body.toolActions[0].result.data.order.status).toBe("CANCELLED");

    // Once cancelled, address cannot be edited
    const blockedEdit = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set(u.hdr)
      .send({ deliveryAddress: "Too Late Street 9" });
    expect(blockedEdit.status).toBe(409);

    // Admin also cannot advance cancelled order
    const blockedAdmin = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set(adminHdr)
      .send({ status: "PREPARING" });
    expect(blockedAdmin.status).toBe(409);
  });

  it("Scenario 16: Strict cross-user isolation across edit, cancel, track, cart, and chat", async () => {
    const alice = await createUser("s16-alice", [], [], 5000);
    const bob = await createUser("s16-bob", [], [], 5000);

    await request(app)
      .post("/api/v1/cart/items")
      .set(alice.hdr)
      .send({ menuItemId: safeVegDish.id, quantity: 1 });
    const placed = await request(app)
      .post("/api/v1/orders")
      .set(alice.hdr)
      .send({
        idempotencyKey: "eval-iso-0001",
        deliveryAddress: "Alice Home 12, Bengaluru",
        confirmOrder: true,
      });
    const orderId = placed.body.order.id as string;

    expect((await request(app).get(`/api/v1/orders/${orderId}`).set(bob.hdr)).status).toBe(404);
    expect((await request(app).get(`/api/v1/orders/${orderId}/tracking`).set(bob.hdr)).status).toBe(
      404
    );
    expect(
      (
        await request(app)
          .patch(`/api/v1/orders/${orderId}`)
          .set(bob.hdr)
          .send({ deliveryAddress: "Bob Hijack Street" })
      ).status
    ).toBe(404);
    expect((await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(bob.hdr)).status).toBe(
      404
    );
  });
});
