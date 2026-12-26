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
  runInTransaction,
} from "../src/config/database.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../src/models/index.js";
import { hasExplicitOrderConfirmation } from "../src/modules/chat/genie-prompt.js";
import {
  GeminiProvider,
  parseGeminiResponse,
  sanitizeSchemaForGemini,
} from "../src/services/llm/gemini.provider.js";
import { setLlmProviderOverride } from "../src/services/llm/provider-factory.js";
import type { LlmGenerateInput, LlmGenerateOutput, LlmProvider } from "../src/services/llm/types.js";
import { setMcpServerUrlOverride } from "../src/services/mcp/mcp-bridge.js";
import { AppError } from "../src/utils/app-error.js";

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

class ScriptedLlmProvider implements LlmProvider {
  public readonly name = "scripted-test";
  public readonly model = "deterministic-v1";
  public readonly calls: LlmGenerateInput[] = [];
  private readonly handler: (input: LlmGenerateInput, callIndex: number) => Promise<LlmGenerateOutput>;

  constructor(
    handler: (input: LlmGenerateInput, callIndex: number) => Promise<LlmGenerateOutput>
  ) {
    this.handler = handler;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    const idx = this.calls.length;
    this.calls.push(input);
    return this.handler(input, idx);
  }
}

describe("Gemini Adapter & Prompt Guard Units", () => {
  it("sanitizes unsupported JSON Schema keywords for Gemini", () => {
    const cleaned = sanitizeSchemaForGemini({
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      additionalProperties: false,
      properties: {
        q: { type: "string", default: "dosa" },
        tags: { type: "array", items: { type: "string", $id: "x" } },
      },
    });
    expect(cleaned.$schema).toBeUndefined();
    expect(cleaned.additionalProperties).toBeUndefined();
    expect((cleaned.properties as Record<string, Record<string, unknown>>).q.default).toBeUndefined();
  });

  it("parses Gemini text and functionCall parts", () => {
    const parsed = parseGeminiResponse({
      candidates: [
        {
          content: {
            parts: [
              { text: "Checking restaurants." },
              { functionCall: { name: "search_restaurants", args: { city: "Bengaluru" } } },
            ],
          },
        },
      ],
    });
    expect(parsed.text).toBe("Checking restaurants.");
    expect(parsed.toolCalls).toHaveLength(1);
    expect(parsed.toolCalls[0].name).toBe("search_restaurants");
    expect(parsed.toolCalls[0].args).toEqual({ city: "Bengaluru" });
  });

  it("reports 503 cleanly when Gemini API key is missing or a placeholder", async () => {
    const provider = new GeminiProvider({
      apiKey: "replace-with-your-gemini-api-key",
      model: "gemini-2.5-flash",
    });
    await expect(
      provider.generate({
        systemInstruction: "test",
        messages: [{ role: "user", content: "hi" }],
        tools: [],
      })
    ).rejects.toThrow(/Gemini API key is not configured/);
  });

  it("detects explicit confirmation phrases and rejects negations", () => {
    expect(hasExplicitOrderConfirmation("Yes, confirm and place the order")).toBe(true);
    expect(hasExplicitOrderConfirmation("Please go ahead and order")).toBe(true);
    expect(hasExplicitOrderConfirmation("Show me dosa")).toBe(false);
    expect(hasExplicitOrderConfirmation("No, don't confirm the order")).toBe(false);
    expect(hasExplicitOrderConfirmation("Cancel, wait")).toBe(false);
  });
});

describe("Step 7: Genie AI Chatbot (Multi-Turn + Real Streamable HTTP MCP + SQLite)", () => {
  let backendServer: Server;
  let mcpServer: Server;
  let closeSessions: () => Promise<void>;
  let app: ReturnType<typeof createApp>;
  let peanutDishId: string;

  beforeAll(async () => {
    connectDatabase(":memory:");
    const restaurants = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "restaurants.json"), "utf8")
    ) as RawRestaurant[];
    const dishes = JSON.parse(
      fs.readFileSync(path.join(DATASET_DIR, "dishes.json"), "utf8")
    ) as RawDish[];

    const selectedIds = new Set(["R001", "R003"]);
    const selectedRests = restaurants.filter((r) => selectedIds.has(r.id));
    const selectedDishes = dishes.filter((d) => selectedIds.has(d.restaurant_id));
    peanutDishId = selectedDishes.find(
      (d) => d.restaurant_id === "R001" && d.allergens.includes("peanut")
    )!.id;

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

    app = createApp();
    backendServer = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => backendServer.once("listening", () => resolve()));
    const bAddr = backendServer.address();
    if (!bAddr || typeof bAddr === "string") throw new Error("Bad backend address");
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
    if (!mAddr || typeof mAddr === "string") throw new Error("Bad MCP address");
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

  async function register(email: string, allergies: string[] = ["peanut"], budget = 400) {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: email.split("@")[0],
      email,
      password: "StrongPassword123!",
      safetyProfile: {
        allergies,
        dietaryPreferences: ["veg"],
        budgetCapAmount: budget,
        budgetCurrency: "INR",
        blockUnknownAllergens: false,
      },
    });
    expect(res.status).toBe(201);
    return res.body.accessToken as string;
  }

  it("handles multi-turn MCP tool calls, allergy & budget blocks, confirmation gate, and order tracking", async () => {
    const aliceToken = await register("alice-genie@example.com", ["peanut"], 400);
    const bobToken = await register("bob-genie@example.com", [], 1000);
    const aliceHdr = { Authorization: `Bearer ${aliceToken}` };
    const bobHdr = { Authorization: `Bearer ${bobToken}` };

    // Turn 1: Find veg food under ₹350 (calls real MCP filter_food)
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [
              {
                id: "tc-1",
                name: "filter_food",
                args: { cuisine: "South Indian", city: "Bengaluru", dietary: "veg", maxBudget: 350 },
              },
            ],
          };
        }
        return {
          text: "I found Mysore Masala Dosa (D0001, ₹343) at Chaat Hub 1 (R001). Would you like to add it?",
          toolCalls: [],
        };
      })
    );
    const turn1 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ message: "Find vegetarian South Indian food under ₹350 in Bengaluru" });
    expect(turn1.status).toBe(200);
    const conversationId = turn1.body.conversationId as string;
    expect(turn1.body.toolActions[0].toolName).toBe("filter_food");
    expect(turn1.body.toolActions[0].isError).toBe(false);
    expect(turn1.body.reply).toContain("D0001");

    // Turn 2: Allergy guardrail blocks adding peanut dish via Genie -> MCP
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [
              { id: "tc-2", name: "add_to_cart", args: { menuItemId: peanutDishId, quantity: 1 } },
            ],
          };
        }
        return { text: "Blocked due to your peanut allergy.", toolCalls: [] };
      })
    );
    const turn2 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ conversationId, message: `Add ${peanutDishId} to my cart` });
    expect(turn2.status).toBe(200);
    expect(turn2.body.toolActions[0].isError).toBe(true);
    expect(turn2.body.toolActions[0].result.error.code).toBe("ALLERGY_BLOCKED");

    // Turn 3: Premature place_order BEFORE checkout preview is blocked by Genie server-side guard
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [
              {
                id: "tc-3",
                name: "place_order",
                args: {
                  idempotencyKey: "premature-genie-0001",
                  deliveryAddress: "12 MG Road, Bengaluru",
                  confirmOrder: true,
                },
              },
            ],
          };
        }
        return { text: "I must preview your order first.", toolCalls: [] };
      })
    );
    const turn3 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ conversationId, message: "Yes, confirm and place the order" });
    expect(turn3.status).toBe(200);
    expect(turn3.body.toolActions[0].isError).toBe(true);
    expect(turn3.body.toolActions[0].result.error.code).toBe("CONFIRMATION_REQUIRED");

    // Turn 4: Add 2x D0001 (₹686 > ₹400 budget cap), verify budget enforcement
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [{ id: "tc-4a", name: "add_to_cart", args: { menuItemId: "D0001", quantity: 2 } }],
          };
        }
        return { text: "Added 2x D0001 (₹686). Note this exceeds your ₹400 budget.", toolCalls: [] };
      })
    );
    const turn4 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ conversationId, message: "Add two masala dosas to my cart" });
    expect(turn4.status).toBe(200);
    expect(turn4.body.toolActions[0].result.data.cart.guardrails.budget.status).toBe("EXCEEDED");

    // Turn 5: Reduce to 1x D0001 (₹343 <= ₹400) and call checkout preview
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [{ id: "tc-5a", name: "update_cart", args: { menuItemId: "D0001", quantity: 1 } }],
          };
        }
        if (idx === 1) {
          return {
            text: "",
            toolCalls: [{ id: "tc-5b", name: "checkout", args: {} }],
          };
        }
        return { text: "Ready to order 1x Mysore Masala Dosa for ₹343. Please confirm.", toolCalls: [] };
      })
    );
    const turn5 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ conversationId, message: "Change it to 1 and show checkout summary" });
    expect(turn5.status).toBe(200);
    expect(turn5.body.pendingCheckout).not.toBeNull();
    expect(turn5.body.pendingCheckout.total).toBe(343);

    // Turn 6: Explicit confirmation places order via real MCP tool
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (input, idx) => {
        // Verify multi-turn memory: history passed to LLM includes turn 1 message
        const sawTurn1 = input.messages.some(
          (m) => m.role === "user" && m.content.includes("South Indian")
        );
        expect(sawTurn1).toBe(true);

        if (idx === 0) {
          return {
            text: "",
            toolCalls: [
              {
                id: "tc-6",
                name: "place_order",
                args: {
                  idempotencyKey: "genie-order-0001",
                  deliveryAddress: "12 MG Road, Bengaluru",
                  confirmOrder: true,
                },
              },
            ],
          };
        }
        return { text: "Order placed!", toolCalls: [] };
      })
    );
    const turn6 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({
        conversationId,
        message: "Yes, confirm and place the order to 12 MG Road, Bengaluru",
      });
    expect(turn6.status).toBe(200);
    expect(turn6.body.toolActions[0].isError).toBe(false);
    expect(turn6.body.pendingCheckout).toBeNull();
    const orderId = turn6.body.toolActions[0].result.data.order.id as string;

    // Turn 7: Track order via real MCP tool
    setLlmProviderOverride(
      new ScriptedLlmProvider(async (_input, idx) => {
        if (idx === 0) {
          return {
            text: "",
            toolCalls: [{ id: "tc-7", name: "track_order_status", args: { orderId } }],
          };
        }
        return { text: "Your order is PLACED.", toolCalls: [] };
      })
    );
    const turn7 = await request(app)
      .post("/api/v1/chat/messages")
      .set(aliceHdr)
      .send({ conversationId, message: "Track my order" });
    expect(turn7.status).toBe(200);
    expect(turn7.body.toolActions[0].result.data.tracking.status).toBe("PLACED");

    // Strict user isolation: Bob cannot read, continue, or delete Alice's conversation
    expect(
      (await request(app).get(`/api/v1/chat/conversations/${conversationId}`).set(bobHdr)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post("/api/v1/chat/messages")
          .set(bobHdr)
          .send({ conversationId, message: "Show Alice's order" })
      ).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/chat/conversations/${conversationId}`).set(bobHdr)).status
    ).toBe(404);

    // Alice can list and inspect her conversation
    const aliceList = await request(app).get("/api/v1/chat/conversations").set(aliceHdr);
    expect(aliceList.body.totalItems).toBe(1);
    const bobList = await request(app).get("/api/v1/chat/conversations").set(bobHdr);
    expect(bobList.body.totalItems).toBe(0);
  });

  it("handles LLM provider errors gracefully without crashing or leaking secrets", async () => {
    const token = await register("err-genie@example.com");
    setLlmProviderOverride(
      new ScriptedLlmProvider(async () => {
        throw new AppError(502, "INTERNAL_ERROR", "AI provider error: upstream quota exceeded.");
      })
    );

    const res = await request(app)
      .post("/api/v1/chat/messages")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "Suggest dosa near me" });
    expect(res.status).toBe(502);
    expect(res.body.error.message).toContain("AI provider error");
  });
});
