import { describe, expect, it } from "vitest";
import {
  mapMenuItemRecord,
  mapRestaurantRecord,
} from "../src/scripts/dataset-mapper.js";

describe("Dataset Mapper Validation", () => {
  const restaurantConfig = {
    file: "restaurants.csv",
    fields: {
      sourceId: "id",
      name: "name",
      cuisines: "cuisines",
      rating: "rating",
      isOpen: "open",
      deliveryTimeMinMinutes: "eta_min",
      deliveryTimeMaxMinutes: "eta_max",
      deliveryFee: "fee",
      currency: "currency",
    },
    listDelimiter: ",",
  };

  it("maps valid restaurant rows and preserves rawAttributes", () => {
    const result = mapRestaurantRecord(
      {
        id: "r_101",
        name: "Test Kitchen",
        cuisines: "Indian, South Indian",
        rating: "4.4",
        open: "open",
        eta_min: "20",
        eta_max: "35",
        fee: "30",
        currency: "inr",
        extra_col: "preserved",
      },
      restaurantConfig
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.sourceId).toBe("r_101");
      expect(result.data.cuisines).toEqual(["Indian", "South Indian"]);
      expect(result.data.isOpen).toBe(true);
      expect(result.data.currency).toBe("INR");
      expect(result.data.rawAttributes.extra_col).toBe("preserved");
    }
  });

  it("rejects restaurant rows with invalid delivery range or missing id", () => {
    expect(mapRestaurantRecord({ name: "No ID" }, restaurantConfig).ok).toBe(false);
    expect(
      mapRestaurantRecord(
        { id: "r_1", name: "Bad ETA", eta_min: "40", eta_max: "20" },
        restaurantConfig
      ).ok
    ).toBe(false);
    expect(
      mapRestaurantRecord({ id: "r_2", name: "Bad Rating", rating: "6.5" }, restaurantConfig).ok
    ).toBe(false);
  });

  it("keeps allergens null when missing from menu item dataset", () => {
    const result = mapMenuItemRecord(
      {
        item_id: "m_1",
        rest_id: "r_101",
        title: "Sample Dish",
        price: "199.50",
        available: "yes",
        dietary: "veg",
      },
      {
        file: "menu.csv",
        fields: {
          sourceId: "item_id",
          restaurantSourceId: "rest_id",
          name: "title",
          price: "price",
          isAvailable: "available",
          dietaryTags: "dietary",
          allergens: "allergens",
        },
        listDelimiter: ",",
      }
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.allergens).toBeNull();
      expect(result.data.ingredients).toBeNull();
      expect(result.data.dietaryTags).toEqual(["veg"]);
    }
  });
});

