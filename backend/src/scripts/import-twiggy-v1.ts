/**
 * Official India AI Open Round 2 dataset importer (twiggy_genie_v1).
 *
 * Reads ONLY the untouched JSON files inside `data/twiggy_genie_v1/`:
 *   - restaurants.json (120 records: R001..R120)
 *   - dishes.json (3,000 records: D0001..D3000)
 *
 * Preserves exact dataset IDs (R001, D0001, ...) as both `id` and `source_id`,
 * as required by the dataset README. Never modifies source files and never invents
 * missing fields (category, description on dishes, deliveryFee, delivery ETA, ingredients
 * remain NULL).
 *
 * Usage:
 *   npm run import:twiggy-v1 --workspace=backend
 *   npm run import:twiggy-v1 --workspace=backend -- --dry-run
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  connectDatabase,
  disconnectDatabase,
  runInTransaction,
} from "../config/database.js";
import { logger } from "../config/logger.js";
import {
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../models/index.js";
import type { OperatingHourEntry } from "../utils/time.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, "../../../data/twiggy_genie_v1");

const OfficialRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3,6}$/),
  name: z.string().trim().min(1),
  city: z.string().trim().min(1),
  cuisine: z.string().trim().min(1),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const OfficialDishSchema = z.object({
  id: z.string().regex(/^D\d{4,6}$/),
  restaurant_id: z.string().regex(/^R\d{3,6}$/),
  name: z.string().trim().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().trim().min(1)),
  price: z.number().min(0),
  prep_minutes: z.number().min(0),
  rating: z.number().min(0).max(5),
});

function parseDailyHours(openHours: string): OperatingHourEntry[] {
  const [openTime, closeTime] = openHours.split("-");
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    openTime,
    closeTime,
    isClosed: false,
  }));
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const restaurantsPath = path.join(DATASET_DIR, "restaurants.json");
  const dishesPath = path.join(DATASET_DIR, "dishes.json");

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    logger.error("Official dataset JSON files not found in data/twiggy_genie_v1/", {
      restaurantsPath,
      dishesPath,
    });
    process.exit(1);
  }

  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf8")) as unknown;
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, "utf8")) as unknown;

  if (!Array.isArray(rawRestaurants) || !Array.isArray(rawDishes)) {
    logger.error("Expected top-level JSON arrays in restaurants.json and dishes.json.");
    process.exit(1);
  }

  const validRestaurants: z.infer<typeof OfficialRestaurantSchema>[] = [];
  let rejectedRestaurants = 0;
  for (let i = 0; i < rawRestaurants.length; i += 1) {
    const parsed = OfficialRestaurantSchema.safeParse(rawRestaurants[i]);
    if (!parsed.success) {
      rejectedRestaurants += 1;
      logger.warn("Skipped invalid restaurant row", {
        row: i + 1,
        issues: parsed.error.issues,
      });
      continue;
    }
    validRestaurants.push(parsed.data);
  }

  const restaurantIdSet = new Set(validRestaurants.map((r) => r.id));
  const validDishes: z.infer<typeof OfficialDishSchema>[] = [];
  let rejectedDishes = 0;
  for (let i = 0; i < rawDishes.length; i += 1) {
    const parsed = OfficialDishSchema.safeParse(rawDishes[i]);
    if (!parsed.success) {
      rejectedDishes += 1;
      logger.warn("Skipped invalid dish row", {
        row: i + 1,
        issues: parsed.error.issues,
      });
      continue;
    }
    if (!restaurantIdSet.has(parsed.data.restaurant_id)) {
      rejectedDishes += 1;
      logger.warn("Skipped dish with unknown restaurant_id", {
        row: i + 1,
        dishId: parsed.data.id,
        restaurantId: parsed.data.restaurant_id,
      });
      continue;
    }
    validDishes.push(parsed.data);
  }

  if (dryRun) {
    logger.info("Dry-run validation complete", {
      restaurants: {
        total: rawRestaurants.length,
        valid: validRestaurants.length,
        rejected: rejectedRestaurants,
      },
      dishes: {
        total: rawDishes.length,
        valid: validDishes.length,
        rejected: rejectedDishes,
      },
    });
    return;
  }

  connectDatabase();
  try {
    runInTransaction(() => {
      for (const r of validRestaurants) {
        upsertRestaurantBySourceId({
          id: r.id,
          sourceId: r.id,
          name: r.name,
          description: r.description,
          cuisines: [r.cuisine],
          city: r.city,
          rating: r.rating,
          isOpen: r.is_open,
          operatingHours: parseDailyHours(r.open_hours),
          timeZone: "Asia/Kolkata",
          deliveryTimeMinMinutes: null,
          deliveryTimeMaxMinutes: null,
          deliveryFee: null,
          currency: "INR",
          rawAttributes: r,
        });
      }

      for (const d of validDishes) {
        const dietaryTags = d.jain_friendly ? [d.veg_type, "jain"] : [d.veg_type];
        upsertMenuItemBySourceId({
          id: d.id,
          sourceId: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          description: null,
          category: null,
          price: d.price,
          currency: "INR",
          isAvailable: true,
          dietaryTags,
          // Preserve exact array from dishes.json ([] explicitly means zero listed allergens)
          allergens: d.allergens,
          ingredients: null,
          preparationTimeMinutes: d.prep_minutes,
          rating: d.rating,
          rawAttributes: d,
        });
      }
    });

    logger.info("Official twiggy_genie_v1 import complete", {
      restaurants: {
        total: rawRestaurants.length,
        imported: validRestaurants.length,
        rejected: rejectedRestaurants,
      },
      dishes: {
        total: rawDishes.length,
        imported: validDishes.length,
        rejected: rejectedDishes,
      },
    });
  } finally {
    disconnectDatabase();
  }
}

main();
