import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

function loadOfficialSubset() {
  const restaurants = JSON.parse(
    fs.readFileSync(path.join(DATASET_DIR, "restaurants.json"), "utf8")
  ) as RawRestaurant[];
  const dishes = JSON.parse(
    fs.readFileSync(path.join(DATASET_DIR, "dishes.json"), "utf8")
  ) as RawDish[];

  const closedRest = restaurants.find((r) => !r.is_open)!;
  const selectedRestIds = new Set(["R001", "R002", closedRest.id]);
  const selectedRests = restaurants.filter((r) => selectedRestIds.has(r.id));
  const selectedDishes = dishes.filter((d) => selectedRestIds.has(d.restaurant_id));
  const closedDish = selectedDishes.find((d) => d.restaurant_id === closedRest.id)!;

  runInTransaction(() => {
    for (const r of selectedRests) {
      // Omit operatingHours so tests stay deterministic regardless of wall-clock hour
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

  return {
    d0001: selectedDishes.find((d) => d.id === "D0001")!, // R001 Mysore Masala Dosa ₹343
    d0002: selectedDishes.find((d) => d.id === "D0002")!, // R001 Chettinad Chicken ₹286
    d0026: selectedDishes.find((d) => d.id === "D0026")!, // R002 Chettinad Chicken ₹272
    closedRest,
    closedDish,
  };
}

describe("Step 5: Cart & Order Management (SQLite + Official Dataset)", () => {
  const app = createApp();
  let fixture: ReturnType<typeof loadOfficialSubset>;

  beforeEach(() => {
    connectDatabase(":memory:");
    fixture = loadOfficialSubset();
  });

  afterEach(() => {
    disconnectDatabase();
  });

  async function register(email: string, budgetCapAmount: number | null = 2000) {
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "StrongPassword123!",
      name: "Order Tester",
      safetyProfile: {
        allergies: [],
        dietaryPreferences: [],
        budgetCapAmount,
        budgetCurrency: "INR",
        blockUnknownAllergens: false,
      },
    });
    expect(res.status).toBe(201);
    return res.body as {
      accessToken: string;
      user: { id: string };
    };
  }

  it("manages cart CRUD with official dataset IDs, computes totals accurately, and enforces single-restaurant rule", async () => {
    const user = await register("cart@example.com");
    const hdr = { Authorization: `Bearer ${user.accessToken}` };

    // Unauthenticated cart blocked
    expect((await request(app).get("/api/v1/cart")).status).toBe(401);

    // Add real items D0001 (₹343) x2 and D0002 (₹286) x1 from R001
    const add1 = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0001", quantity: 2, notes: "Extra crisp" });
    expect(add1.status).toBe(200);
    expect(add1.body.cart.restaurant.id).toBe("R001");
    expect(add1.body.cart.subtotal).toBe(fixture.d0001.price * 2);
    expect(add1.body.cart.deliveryFee).toBe(0);
    expect(add1.body.cart.total).toBe(fixture.d0001.price * 2);

    const add2 = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0002", quantity: 1 });
    expect(add2.status).toBe(200);
    expect(add2.body.cart.subtotal).toBe(fixture.d0001.price * 2 + fixture.d0002.price);

    // Update quantity of D0001 to 1
    const updated = await request(app)
      .patch("/api/v1/cart/items/D0001")
      .set(hdr)
      .send({ quantity: 1 });
    expect(updated.status).toBe(200);
    expect(updated.body.cart.subtotal).toBe(fixture.d0001.price + fixture.d0002.price);

    // Remove D0002 explicitly
    const removed = await request(app)
      .delete("/api/v1/cart/items/D0002")
      .set(hdr);
    expect(removed.status).toBe(200);
    expect(removed.body.cart.items).toHaveLength(1);
    expect(removed.body.cart.total).toBe(fixture.d0001.price);

    // Cross-restaurant item D0026 (R002) rejected unless replaceRestaurantCart: true
    const crossRest = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0026", quantity: 1 });
    expect(crossRest.status).toBe(409);

    const replaced = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0026", quantity: 2, replaceRestaurantCart: true });
    expect(replaced.status).toBe(200);
    expect(replaced.body.cart.restaurant.id).toBe("R002");
    expect(replaced.body.cart.subtotal).toBe(fixture.d0026.price * 2);

    // Closed official restaurant rejected
    const closedAttempt = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({
        menuItemId: fixture.closedDish.id,
        quantity: 1,
        replaceRestaurantCart: true,
      });
    expect(closedAttempt.status).toBe(409);
  });

  it("rejects client-supplied pricing, requires explicit confirmation, and uses live DB prices/availability at checkout", async () => {
    const user = await register("checkout@example.com");
    const hdr = { Authorization: `Bearer ${user.accessToken}` };

    // Reject client-supplied price tampering on cart add
    const tamperCart = await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0001", quantity: 1, price: 1 });
    expect(tamperCart.status).toBe(400);
    expect(tamperCart.body.error.code).toBe("VALIDATION_ERROR");

    await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0001", quantity: 2 });

    // Reject client-supplied total/subtotal tampering on order placement
    const tamperOrder = await request(app)
      .post("/api/v1/orders")
      .set(hdr)
      .send({
        idempotencyKey: "tamper-order-0001",
        deliveryAddress: "12 MG Road, Bengaluru",
        confirmOrder: true,
        total: 1,
      });
    expect(tamperOrder.status).toBe(400);

    // Preview returns confirmation requirement & exact calculated totals
    const preview = await request(app).post("/api/v1/orders/preview").set(hdr);
    expect(preview.status).toBe(200);
    expect(preview.body.preview.requiresConfirmation).toBe(true);
    expect(preview.body.preview.canPlaceOrder).toBe(true);
    expect(preview.body.preview.total).toBe(fixture.d0001.price * 2);

    // Missing confirmOrder -> 422 CONFIRMATION_REQUIRED, cart preserved
    const noConfirm = await request(app)
      .post("/api/v1/orders")
      .set(hdr)
      .send({
        idempotencyKey: "no-confirm-0001",
        deliveryAddress: "12 MG Road, Bengaluru",
      });
    expect(noConfirm.status).toBe(422);
    expect(noConfirm.body.error.code).toBe("CONFIRMATION_REQUIRED");

    const falseConfirm = await request(app)
      .post("/api/v1/orders")
      .set(hdr)
      .send({
        idempotencyKey: "false-confirm-0001",
        deliveryAddress: "12 MG Road, Bengaluru",
        confirmOrder: false,
      });
    expect(falseConfirm.status).toBe(422);
    expect(falseConfirm.body.error.code).toBe("CONFIRMATION_REQUIRED");

    // Simulate backend DB price & delivery fee update before checkout
    getDatabase().prepare("UPDATE restaurants SET delivery_fee = 35 WHERE id = 'R001'").run();
    getDatabase().prepare("UPDATE menu_items SET price = 350 WHERE id = 'D0001'").run();

    // Confirmed order uses updated live DB price (2 * 350 + 35 = 735)
    const placed = await request(app)
      .post("/api/v1/orders")
      .set(hdr)
      .send({
        idempotencyKey: "confirmed-order-0001",
        deliveryAddress: "12 MG Road, Bengaluru",
        confirmOrder: true,
      });
    expect(placed.status).toBe(201);
    expect(placed.body.order.subtotal).toBe(700);
    expect(placed.body.order.deliveryFee).toBe(35);
    expect(placed.body.order.total).toBe(735);
    expect(placed.body.order.status).toBe("PLACED");

    // Verify persisted in SQLite orders and order_items tables
    const orderRow = getDatabase()
      .prepare("SELECT id, subtotal, delivery_fee, total, status FROM orders WHERE id = ?")
      .get(placed.body.order.id) as {
      id: string;
      subtotal: number;
      delivery_fee: number;
      total: number;
      status: string;
    };
    expect(orderRow.total).toBe(735);
    const orderItemsCount = getDatabase()
      .prepare("SELECT COUNT(*) AS c FROM order_items WHERE order_id = ?")
      .get(placed.body.order.id) as { c: number };
    expect(orderItemsCount.c).toBe(1);

    // Cart was cleared atomically
    const cartAfter = await request(app).get("/api/v1/cart").set(hdr);
    expect(cartAfter.body.cart.items).toEqual([]);

    // Item becomes unavailable after adding -> checkout blocked
    await request(app)
      .post("/api/v1/cart/items")
      .set(hdr)
      .send({ menuItemId: "D0002", quantity: 1 });
    getDatabase().prepare("UPDATE menu_items SET is_available = 0 WHERE id = 'D0002'").run();

    const blockedUnavailable = await request(app)
      .post("/api/v1/orders")
      .set(hdr)
      .send({
        idempotencyKey: "unavail-checkout-0001",
        deliveryAddress: "12 MG Road, Bengaluru",
        confirmOrder: true,
      });
    expect(blockedUnavailable.status).toBe(409);
  });

  it("isolates carts and orders between users and tracks status lifecycle end-to-end", async () => {
    const alice = await register("alice-step5@example.com");
    const bob = await register("bob-step5@example.com");
    const aliceHdr = { Authorization: `Bearer ${alice.accessToken}` };
    const bobHdr = { Authorization: `Bearer ${bob.accessToken}` };

    await request(app)
      .post("/api/v1/cart/items")
      .set(aliceHdr)
      .send({ menuItemId: "D0001", quantity: 1 });

    // Bob's cart is private and empty
    const bobCart = await request(app).get("/api/v1/cart").set(bobHdr);
    expect(bobCart.status).toBe(200);
    expect(bobCart.body.cart.items).toEqual([]);

    // Bob cannot modify Alice's cart item
    expect(
      (await request(app).patch("/api/v1/cart/items/D0001").set(bobHdr).send({ quantity: 5 }))
        .status
    ).toBe(404);

    // Alice places confirmed order
    const placed = await request(app)
      .post("/api/v1/orders")
      .set(aliceHdr)
      .send({
        idempotencyKey: "track-order-0001",
        deliveryAddress: "99 Indiranagar, Bengaluru",
        confirmOrder: true,
      });
    const orderId = placed.body.order.id as string;

    // Bob cannot read, track, or cancel Alice's order
    expect((await request(app).get(`/api/v1/orders/${orderId}`).set(bobHdr)).status).toBe(404);
    expect((await request(app).get(`/api/v1/orders/${orderId}/tracking`).set(bobHdr)).status).toBe(
      404
    );
    expect((await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(bobHdr)).status).toBe(
      404
    );

    // Promote Bob to admin and advance order lifecycle
    getDatabase().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(bob.user.id);
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "bob-step5@example.com",
      password: "StrongPassword123!",
    });
    const adminHdr = { Authorization: `Bearer ${adminLogin.body.accessToken}` };

    for (const nextStatus of ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]) {
      const stepRes = await request(app)
        .patch(`/api/v1/orders/${orderId}/status`)
        .set(adminHdr)
        .send({ status: nextStatus, note: `Moved to ${nextStatus}` });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.order.status).toBe(nextStatus);
    }

    const trackRes = await request(app).get(`/api/v1/orders/${orderId}/tracking`).set(aliceHdr);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.tracking.status).toBe("DELIVERED");
    expect(trackRes.body.tracking.allowedNextStatuses).toEqual([]);
    expect(trackRes.body.tracking.statusHistory).toHaveLength(5);

    // Cannot cancel delivered order
    const cancelDelivered = await request(app)
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set(aliceHdr);
    expect(cancelDelivered.status).toBe(409);
  });
});
