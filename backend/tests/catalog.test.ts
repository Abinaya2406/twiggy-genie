import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { connectDatabase, disconnectDatabase, getDatabase } from "../src/config/database.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../src/models/index.js";

describe("Restaurant & Menu Management APIs (SQLite)", () => {
  const app = createApp();

  beforeEach(() => {
    connectDatabase(":memory:");
  });

  afterEach(() => {
    disconnectDatabase();
  });

  async function registerAndToken(email: string, role: "user" | "admin" = "user", allergies: string[] = []) {
    const reg = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "StrongPassword123!",
      name: "Catalog Tester",
      safetyProfile: { allergies, blockUnknownAllergens: false },
    });
    expect(reg.status).toBe(201);
    if (role === "admin") {
      getDatabase().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(reg.body.user.id);
      const login = await request(app).post("/api/v1/auth/login").send({
        email,
        password: "StrongPassword123!",
      });
      return login.body.accessToken as string;
    }
    return reg.body.accessToken as string;
  }

  function seedFixtures() {
    const r1 = upsertRestaurantBySourceId({
      sourceId: "src-r1",
      name: "Spice Courtyard",
      cuisines: ["South Indian", "Indian"],
      city: "Chennai",
      area: "T. Nagar",
      address: "12 Pondy Bazaar",
      rating: 4.6,
      ratingCount: 320,
      isOpen: true,
      deliveryTimeMinMinutes: 20,
      deliveryTimeMaxMinutes: 30,
      deliveryFee: 25,
      currency: "INR",
      rawAttributes: { source_column_example: "from-dataset" },
    });
    const r2 = upsertRestaurantBySourceId({
      sourceId: "src-r2",
      name: "Noodle Craft",
      cuisines: ["Chinese", "Asian"],
      city: "Bengaluru",
      area: "Indiranagar",
      address: "88 100 Feet Road",
      rating: 4.1,
      ratingCount: 150,
      isOpen: true,
      deliveryTimeMinMinutes: 30,
      deliveryTimeMaxMinutes: 45,
      deliveryFee: 40,
      currency: "INR",
    });
    const r3 = upsertRestaurantBySourceId({
      sourceId: "src-r3",
      name: "Late Night Grill",
      cuisines: ["BBQ", "Indian"],
      city: "Chennai",
      area: "Adyar",
      address: "5 LB Road",
      rating: 3.8,
      ratingCount: 90,
      isOpen: false,
      deliveryTimeMinMinutes: 35,
      deliveryTimeMaxMinutes: 50,
      deliveryFee: 50,
      currency: "INR",
    });

    const m1 = upsertMenuItemBySourceId({
      sourceId: "src-m1",
      restaurantId: r1.id,
      name: "Masala Dosa",
      description: "Crispy rice crepe with spiced potato filling",
      category: "Tiffin",
      price: 120,
      currency: "INR",
      isAvailable: true,
      dietaryTags: ["veg"],
      allergens: [],
      ingredients: ["rice", "lentils", "potato"],
      rating: 4.7,
      rawAttributes: { spice_level: "medium" },
    });
    const m2 = upsertMenuItemBySourceId({
      sourceId: "src-m2",
      restaurantId: r1.id,
      name: "Peanut Chutney Bowl",
      description: "Roasted peanut chutney side",
      category: "Sides",
      price: 60,
      currency: "INR",
      isAvailable: true,
      dietaryTags: ["veg", "vegan"],
      allergens: ["peanuts"],
      ingredients: ["peanuts", "chilli"],
      rating: 4.3,
    });
    const m3 = upsertMenuItemBySourceId({
      sourceId: "src-m3",
      restaurantId: r1.id,
      name: "Filter Coffee",
      description: "Traditional decoction coffee",
      category: "Beverages",
      price: 50,
      currency: "INR",
      isAvailable: false,
      dietaryTags: ["veg"],
      allergens: ["milk"],
      ingredients: ["milk", "coffee"],
      rating: 4.8,
    });
    const m4 = upsertMenuItemBySourceId({
      sourceId: "src-m4",
      restaurantId: r2.id,
      name: "Veg Hakka Noodles",
      description: "Wok-tossed noodles with vegetables",
      category: "Noodles",
      price: 220,
      currency: "INR",
      isAvailable: true,
      dietaryTags: ["veg"],
      allergens: ["gluten", "soy"],
      ingredients: ["wheat noodles", "soy sauce"],
      rating: 4.2,
    });

    return { r1, r2, r3, m1, m2, m3, m4 };
  }

  it("returns empty consistent JSON payloads when no dataset has been imported", async () => {
    const rest = await request(app).get("/api/v1/catalog/restaurants");
    expect(rest.status).toBe(200);
    expect(rest.body).toEqual({
      items: [],
      page: 1,
      limit: 20,
      totalItems: 0,
      totalPages: 1,
    });

    const filters = await request(app).get("/api/v1/catalog/filters");
    expect(filters.status).toBe(200);
    expect(filters.body.filters).toEqual({
      cuisines: [],
      cities: [],
      areas: [],
      categories: [],
      dietaryTags: [],
      priceRange: { min: null, max: null },
    });
  });

  it("supports restaurant search, location/cuisine/rating/availability filters, sorting, and pagination", async () => {
    const { r1 } = seedFixtures();

    const byName = await request(app).get("/api/v1/catalog/restaurants?name=spice");
    expect(byName.status).toBe(200);
    expect(byName.body.items.map((r: { name: string }) => r.name)).toEqual(["Spice Courtyard"]);

    const byLocation = await request(app).get("/api/v1/catalog/restaurants?location=indiranagar");
    expect(byLocation.status).toBe(200);
    expect(byLocation.body.items.map((r: { name: string }) => r.name)).toEqual(["Noodle Craft"]);

    const byRatingAndCuisine = await request(app).get(
      "/api/v1/catalog/restaurants?cuisine=indian&minRating=4.2&openOnly=true"
    );
    expect(byRatingAndCuisine.status).toBe(200);
    expect(byRatingAndCuisine.body.items.map((r: { name: string }) => r.name)).toEqual([
      "Spice Courtyard",
    ]);

    const sortedFast = await request(app).get(
      "/api/v1/catalog/restaurants?sortBy=delivery_time_asc&page=1&limit=2"
    );
    expect(sortedFast.status).toBe(200);
    expect(sortedFast.body.items).toHaveLength(2);
    expect(sortedFast.body.items[0].name).toBe("Spice Courtyard");
    expect(sortedFast.body.totalItems).toBe(3);
    expect(sortedFast.body.totalPages).toBe(2);

    const detail = await request(app).get(`/api/v1/catalog/restaurants/${r1.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.restaurant.availability.isOpenNow).toBe(true);
    expect(detail.body.restaurant.deliveryEstimate.displayText).toBe("20-30 mins");
    expect(detail.body.restaurant.rawAttributes).toEqual({
      source_column_example: "from-dataset",
    });

    const facets = await request(app).get("/api/v1/catalog/filters");
    expect(facets.status).toBe(200);
    expect(facets.body.filters.cities).toEqual(["Bengaluru", "Chennai"]);
    expect(facets.body.filters.priceRange).toEqual({ min: 50, max: 220 });
  });

  it("retrieves restaurant menu with facets, search, filtering, sorting, and accurate safeForMe pagination", async () => {
    const { r1, m1 } = seedFixtures();
    const userToken = await registerAndToken("safe-user@example.com", "user", ["peanut"]);

    const restMenu = await request(app).get(
      `/api/v1/catalog/restaurants/${r1.id}/menu?availableOnly=true&sortBy=price_asc`
    );
    expect(restMenu.status).toBe(200);
    expect(restMenu.body.restaurant.name).toBe("Spice Courtyard");
    expect(restMenu.body.categories).toEqual(["Beverages", "Sides", "Tiffin"]);
    expect(restMenu.body.items.map((i: { name: string }) => i.name)).toEqual([
      "Peanut Chutney Bowl",
      "Masala Dosa",
    ]);

    const byCategory = await request(app).get(
      `/api/v1/catalog/restaurants/${r1.id}/menu?category=Tiffin`
    );
    expect(byCategory.status).toBe(200);
    expect(byCategory.body.items.map((i: { name: string }) => i.name)).toEqual(["Masala Dosa"]);

    const priceRange = await request(app).get(
      "/api/v1/catalog/menu?minPrice=100&maxPrice=230&dietary=veg&sortBy=price_desc"
    );
    expect(priceRange.status).toBe(200);
    expect(priceRange.body.items.map((i: { name: string }) => i.name)).toEqual([
      "Veg Hakka Noodles",
      "Masala Dosa",
    ]);

    const safeOnly = await request(app)
      .get("/api/v1/catalog/menu?safeForMe=true&page=1&limit=1")
      .set("Authorization", `Bearer ${userToken}`);
    expect(safeOnly.status).toBe(200);
    expect(safeOnly.body.totalItems).toBe(3); // excludes Peanut Chutney Bowl accurately
    expect(safeOnly.body.totalPages).toBe(3);
    expect(safeOnly.body.items).toHaveLength(1);
    expect(safeOnly.body.items[0].name).not.toBe("Peanut Chutney Bowl");

    const itemDetail = await request(app)
      .get(`/api/v1/catalog/menu/${m1.id}`)
      .set("Authorization", `Bearer ${userToken}`);
    expect(itemDetail.status).toBe(200);
    expect(itemDetail.body.item.allergySafety.status).toBe("SAFE");
    expect(itemDetail.body.item.rawAttributes).toEqual({ spice_level: "medium" });
  });

  it("validates query params and enforces admin RBAC on restaurant and menu management endpoints", async () => {
    const userToken = await registerAndToken("regular@example.com", "user");
    const adminToken = await registerAndToken("admin@example.com", "admin");

    // Validation errors
    expect((await request(app).get("/api/v1/catalog/restaurants/not-a-uuid")).status).toBe(400);
    expect((await request(app).get("/api/v1/catalog/restaurants?unknownParam=1")).status).toBe(400);
    expect((await request(app).get("/api/v1/catalog/menu?minPrice=300&maxPrice=100")).status).toBe(400);
    expect((await request(app).get("/api/v1/catalog/restaurants?minRating=9")).status).toBe(400);

    // Unauthenticated & non-admin blocked
    expect(
      (
        await request(app)
          .post("/api/v1/catalog/restaurants")
          .send({ sourceId: "adm-r1", name: "Admin Test Kitchen" })
      ).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1/catalog/restaurants")
          .set("Authorization", `Bearer ${userToken}`)
          .send({ sourceId: "adm-r1", name: "Admin Test Kitchen" })
      ).status
    ).toBe(403);

    // Admin create, duplicate check, update, add menu item, delete cascade
    const created = await request(app)
      .post("/api/v1/catalog/restaurants")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        sourceId: "adm-r1",
        name: "Admin Test Kitchen",
        cuisines: ["Indian"],
        city: "Chennai",
        deliveryTimeMinMinutes: 15,
        deliveryTimeMaxMinutes: 25,
        deliveryFee: 20,
        currency: "INR",
      });
    expect(created.status).toBe(201);
    const restId = created.body.restaurant.id;

    const dup = await request(app)
      .post("/api/v1/catalog/restaurants")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ sourceId: "adm-r1", name: "Duplicate" });
    expect(dup.status).toBe(409);

    const patched = await request(app)
      .patch(`/api/v1/catalog/restaurants/${restId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isOpen: false });
    expect(patched.status).toBe(200);
    expect(patched.body.restaurant.isOpen).toBe(false);

    const menuItem = await request(app)
      .post(`/api/v1/catalog/restaurants/${restId}/menu`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        sourceId: "adm-m1",
        name: "Test Soup",
        price: 110,
        category: "Starters",
      });
    expect(menuItem.status).toBe(201);
    expect(menuItem.body.item.allergens).toBeNull();

    const deleted = await request(app)
      .delete(`/api/v1/catalog/restaurants/${restId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);

    // Child menu item was cascaded
    expect((await request(app).get(`/api/v1/catalog/menu/${menuItem.body.item.id}`)).status).toBe(404);
  });
});
