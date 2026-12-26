import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { connectDatabase, disconnectDatabase, getDatabase } from "../src/config/database.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../src/models/index.js";

describe("SQLite Backend Integration Tests (:memory:)", () => {
  const app = createApp();
  let restaurantId: string;
  let closedRestaurantId: string;
  let safeItemId: string;
  let peanutItemId: string;
  let unknownAllergenItemId: string;
  let expensiveItemId: string;
  let unavailableItemId: string;
  let closedRestItemId: string;

  beforeEach(() => {
    connectDatabase(":memory:");

    const openRest = upsertRestaurantBySourceId({
      sourceId: "test-r-1",
      name: "Fixture Kitchen",
      cuisines: ["Indian"],
      city: "Chennai",
      isOpen: true,
      deliveryTimeMinMinutes: 20,
      deliveryTimeMaxMinutes: 35,
      deliveryFee: 25,
      currency: "INR",
    });
    restaurantId = openRest.id;

    const closedRest = upsertRestaurantBySourceId({
      sourceId: "test-r-2",
      name: "Closed Fixture",
      cuisines: ["Cafe"],
      city: "Chennai",
      isOpen: false,
      deliveryFee: 20,
      currency: "INR",
    });
    closedRestaurantId = closedRest.id;

    safeItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-safe",
      restaurantId,
      name: "Plain Rice Bowl",
      category: "Mains",
      price: 150,
      currency: "INR",
      isAvailable: true,
      dietaryTags: ["veg", "vegan"],
      allergens: [],
      ingredients: ["rice", "salt"],
    }).id;

    peanutItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-peanut",
      restaurantId,
      name: "Peanut Curry",
      category: "Mains",
      price: 200,
      currency: "INR",
      isAvailable: true,
      dietaryTags: ["veg"],
      allergens: ["peanuts"],
      ingredients: ["peanut paste", "spices"],
    }).id;

    unknownAllergenItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-unknown",
      restaurantId,
      name: "Chef Special",
      category: "Specials",
      price: 180,
      currency: "INR",
      isAvailable: true,
      dietaryTags: [],
      allergens: null,
      ingredients: null,
    }).id;

    expensiveItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-expensive",
      restaurantId,
      name: "Party Platter",
      category: "Combos",
      price: 900,
      currency: "INR",
      isAvailable: true,
      dietaryTags: [],
      allergens: [],
      ingredients: ["vegetables"],
    }).id;

    unavailableItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-unavail",
      restaurantId,
      name: "Sold Out Item",
      category: "Mains",
      price: 120,
      currency: "INR",
      isAvailable: false,
      dietaryTags: [],
      allergens: [],
      ingredients: [],
    }).id;

    closedRestItemId = upsertMenuItemBySourceId({
      sourceId: "test-m-closed",
      restaurantId: closedRestaurantId,
      name: "Closed Rest Item",
      category: "Snacks",
      price: 100,
      currency: "INR",
      isAvailable: true,
      dietaryTags: [],
      allergens: [],
      ingredients: [],
    }).id;
  });

  afterEach(() => {
    disconnectDatabase();
  });

  async function register(email: string, allergies: string[] = [], budgetCapAmount: number | null = 500) {
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "StrongPassword123!",
      name: "Test User",
      safetyProfile: {
        allergies,
        dietaryPreferences: ["veg"],
        budgetCapAmount,
        budgetCurrency: "INR",
        blockUnknownAllergens: false,
      },
    });
    expect(res.status).toBe(201);
    return res.body as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: string };
    };
  }

  it("handles auth lifecycle: register, duplicate rejection, login, refresh rotation, logout", async () => {
    const created = await register("alice@example.com", ["peanut"]);

    const dup = await request(app).post("/api/v1/auth/register").send({
      email: "alice@example.com",
      password: "StrongPassword123!",
      name: "Duplicate",
    });
    expect(dup.status).toBe(409);

    const login = await request(app).post("/api/v1/auth/login").send({
      email: "alice@example.com",
      password: "StrongPassword123!",
    });
    expect(login.status).toBe(200);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${created.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.safetyProfile.allergies).toEqual(["peanut"]);

    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: created.refreshToken });
    expect(refreshed.status).toBe(200);

    // Reusing rotated refresh token must fail
    const reuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: created.refreshToken });
    expect(reuse.status).toBe(401);

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${refreshed.body.accessToken}`)
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(logout.status).toBe(200);

    const afterLogout = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(afterLogout.status).toBe(401);
  });

  it("enforces restaurant open status, item availability, allergy, and budget guardrails", async () => {
    const user = await register("safety@example.com", ["peanut"], 400);

    // Closed restaurant
    const closedRes = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ menuItemId: closedRestItemId, quantity: 1 });
    expect(closedRes.status).toBe(409);

    // Unavailable item
    const unavailRes = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ menuItemId: unavailableItemId, quantity: 1 });
    expect(unavailRes.status).toBe(409);

    // Declared allergen blocked on cart add
    const allergyRes = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ menuItemId: peanutItemId, quantity: 1 });
    expect(allergyRes.status).toBe(422);
    expect(allergyRes.body.error.code).toBe("ALLERGY_BLOCKED");

    // Unknown allergen requires acknowledgement on order placement
    const addUnknown = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ menuItemId: unknownAllergenItemId, quantity: 1 });
    expect(addUnknown.status).toBe(200);

    const unackedOrder = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({
        idempotencyKey: "idem-key-unknown-1",
        deliveryAddress: "123 Test Street, Chennai",
        confirmOrder: true,
      });
    expect(unackedOrder.status).toBe(422);
    expect(unackedOrder.body.error.code).toBe("CONFIRMATION_REQUIRED");

    // Budget exceeded blocks checkout
    await request(app)
      .delete("/api/v1/cart")
      .set("Authorization", `Bearer ${user.accessToken}`);
    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ menuItemId: expensiveItemId, quantity: 1 });

    const overBudget = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({
        idempotencyKey: "idem-key-budget-1",
        deliveryAddress: "123 Test Street, Chennai",
        confirmOrder: true,
      });
    expect(overBudget.status).toBe(422);
    expect(overBudget.body.error.code).toBe("BUDGET_EXCEEDED");

    // Guardrail events were audited in SQLite
    const countRow = getDatabase()
      .prepare("SELECT COUNT(*) AS count FROM guardrail_events WHERE user_id = ?")
      .get(user.user.id) as { count: number };
    expect(countRow.count).toBeGreaterThanOrEqual(2);
  });

  it("isolates carts and orders per user, supports idempotency, and enforces admin RBAC", async () => {
    const alice = await register("alice-iso@example.com", ["peanut"], 500);
    const bob = await register("bob-iso@example.com", [], 500);

    // Filter safeForMe excludes peanut item for Alice
    const safeMenu = await request(app)
      .get("/api/v1/catalog/menu?dietary=veg&safeForMe=true")
      .set("Authorization", `Bearer ${alice.accessToken}`);
    expect(safeMenu.status).toBe(200);
    const names = safeMenu.body.items.map((item: { name: string }) => item.name);
    expect(names).toContain("Plain Rice Bowl");
    expect(names).not.toContain("Peanut Curry");

    // Alice adds safe item and places order twice with same idempotency key
    const cartAdd = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${alice.accessToken}`)
      .send({ menuItemId: safeItemId, quantity: 2 });
    expect(cartAdd.status).toBe(200);
    expect(cartAdd.body.cart.total).toBe(325); // 2 * 150 + 25 fee

    const order1 = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${alice.accessToken}`)
      .send({
        idempotencyKey: "idem-alice-0001",
        deliveryAddress: "42 Marina Road, Chennai",
        confirmOrder: true,
      });
    expect(order1.status).toBe(201);
    expect(order1.body.order.total).toBe(325);

    const order2 = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${alice.accessToken}`)
      .send({
        idempotencyKey: "idem-alice-0001",
        deliveryAddress: "42 Marina Road, Chennai",
        confirmOrder: true,
      });
    expect(order2.status).toBe(201);
    expect(order2.body.order.id).toBe(order1.body.order.id);

    // Cart was cleared atomically on order creation
    const aliceCartAfter = await request(app)
      .get("/api/v1/cart")
      .set("Authorization", `Bearer ${alice.accessToken}`);
    expect(aliceCartAfter.body.cart.items).toEqual([]);

    // Bob cannot read Alice's order or update status
    const bobRead = await request(app)
      .get(`/api/v1/orders/${order1.body.order.id}`)
      .set("Authorization", `Bearer ${bob.accessToken}`);
    expect(bobRead.status).toBe(404);

    const nonAdminStatus = await request(app)
      .patch(`/api/v1/orders/${order1.body.order.id}/status`)
      .set("Authorization", `Bearer ${alice.accessToken}`)
      .send({ status: "CONFIRMED" });
    expect(nonAdminStatus.status).toBe(403);

    // Promote Bob to admin directly in SQLite and verify valid vs invalid transitions
    getDatabase().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(bob.user.id);
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "bob-iso@example.com",
      password: "StrongPassword123!",
    });
    const adminConfirm = await request(app)
      .patch(`/api/v1/orders/${order1.body.order.id}/status`)
      .set("Authorization", `Bearer ${adminLogin.body.accessToken}`)
      .send({ status: "CONFIRMED", note: "Accepted" });
    expect(adminConfirm.status).toBe(200);
    expect(adminConfirm.body.order.status).toBe("CONFIRMED");

    const invalidJump = await request(app)
      .patch(`/api/v1/orders/${order1.body.order.id}/status`)
      .set("Authorization", `Bearer ${adminLogin.body.accessToken}`)
      .send({ status: "DELIVERED" });
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.error.code).toBe("INVALID_ORDER_TRANSITION");
  });
});
