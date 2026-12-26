import { z } from "zod";

/**
 * Explicit field-mapping contract supplied after inspecting the real dataset in `data/`.
 * Never hardcode assumed competition dataset column names here.
 */
export const DatasetMappingConfigSchema = z.object({
  restaurants: z
    .object({
      file: z.string().min(1),
      collectionPath: z.string().optional(),
      fields: z.object({
        sourceId: z.string().min(1),
        name: z.string().min(1),
        description: z.string().optional(),
        cuisines: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        area: z.string().optional(),
        rating: z.string().optional(),
        ratingCount: z.string().optional(),
        isOpen: z.string().optional(),
        deliveryTimeMinMinutes: z.string().optional(),
        deliveryTimeMaxMinutes: z.string().optional(),
        deliveryFee: z.string().optional(),
        currency: z.string().optional(),
        timeZone: z.string().optional(),
      }),
      listDelimiter: z.string().optional().default(","),
    })
    .optional(),
  menuItems: z
    .object({
      file: z.string().min(1),
      collectionPath: z.string().optional(),
      fields: z.object({
        sourceId: z.string().min(1),
        restaurantSourceId: z.string().min(1),
        name: z.string().min(1),
        description: z.string().optional(),
        category: z.string().optional(),
        price: z.string().min(1),
        currency: z.string().optional(),
        isAvailable: z.string().optional(),
        dietaryTags: z.string().optional(),
        allergens: z.string().optional(),
        ingredients: z.string().optional(),
        preparationTimeMinutes: z.string().optional(),
        rating: z.string().optional(),
      }),
      listDelimiter: z.string().optional().default(","),
    })
    .optional(),
});

export type DatasetMappingConfig = z.infer<typeof DatasetMappingConfigSchema>;

export interface MappedRestaurant {
  sourceId: string;
  name: string;
  description?: string;
  cuisines: string[];
  address?: string;
  city?: string;
  area?: string;
  rating: number | null;
  ratingCount: number | null;
  isOpen: boolean;
  deliveryTimeMinMinutes: number | null;
  deliveryTimeMaxMinutes: number | null;
  deliveryFee: number | null;
  currency: string | null;
  timeZone?: string;
  rawAttributes: Record<string, unknown>;
}

export interface MappedMenuItem {
  sourceId: string;
  restaurantSourceId: string;
  name: string;
  description?: string;
  category?: string;
  price: number;
  currency: string | null;
  isAvailable: boolean;
  dietaryTags: string[];
  /** `null` when absent/blank in source data (never silently assumed allergen-free). */
  allergens: string[] | null;
  ingredients: string[] | null;
  preparationTimeMinutes: number | null;
  rating: number | null;
  rawAttributes: Record<string, unknown>;
}

export function getByPath(record: Record<string, unknown>, fieldPath?: string): unknown {
  if (!fieldPath) return undefined;
  if (fieldPath in record) return record[fieldPath];
  return fieldPath.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && !Array.isArray(acc)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, record);
}

function toTrimmedString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const str = String(value).trim();
  return str.length > 0 ? str : undefined;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[^\d.-]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (["true", "1", "yes", "y", "open", "available"].includes(norm)) return true;
    if (["false", "0", "no", "n", "closed", "unavailable"].includes(norm)) return false;
  }
  return fallback;
}

function toStringArrayOrNull(value: unknown, delimiter: string): string[] | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.toLowerCase() === "none") return [];
    return trimmed
      .split(delimiter)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return null;
}

export function mapRestaurantRecord(
  record: Record<string, unknown>,
  config: NonNullable<DatasetMappingConfig["restaurants"]>
): { ok: true; data: MappedRestaurant } | { ok: false; reason: string } {
  const f = config.fields;
  const sourceId = toTrimmedString(getByPath(record, f.sourceId));
  const name = toTrimmedString(getByPath(record, f.name));
  if (!sourceId) return { ok: false, reason: `Missing required sourceId (${f.sourceId})` };
  if (!name) return { ok: false, reason: `Missing required name (${f.name})` };

  const minDelivery = toNullableNumber(getByPath(record, f.deliveryTimeMinMinutes));
  const maxDelivery = toNullableNumber(getByPath(record, f.deliveryTimeMaxMinutes));
  if (minDelivery !== null && minDelivery < 0) {
    return { ok: false, reason: "deliveryTimeMinMinutes cannot be negative" };
  }
  if (maxDelivery !== null && minDelivery !== null && maxDelivery < minDelivery) {
    return { ok: false, reason: "deliveryTimeMaxMinutes must be >= deliveryTimeMinMinutes" };
  }

  const rating = toNullableNumber(getByPath(record, f.rating));
  if (rating !== null && (rating < 0 || rating > 5)) {
    return { ok: false, reason: `Invalid rating (${rating}); expected 0-5` };
  }

  const deliveryFee = toNullableNumber(getByPath(record, f.deliveryFee));
  if (deliveryFee !== null && deliveryFee < 0) {
    return { ok: false, reason: "deliveryFee cannot be negative" };
  }

  const cuisines =
    toStringArrayOrNull(getByPath(record, f.cuisines), config.listDelimiter) ?? [];

  return {
    ok: true,
    data: {
      sourceId,
      name,
      description: toTrimmedString(getByPath(record, f.description)),
      cuisines,
      address: toTrimmedString(getByPath(record, f.address)),
      city: toTrimmedString(getByPath(record, f.city)),
      area: toTrimmedString(getByPath(record, f.area)),
      rating,
      ratingCount: toNullableNumber(getByPath(record, f.ratingCount)),
      isOpen: toBoolean(getByPath(record, f.isOpen), true),
      deliveryTimeMinMinutes: minDelivery,
      deliveryTimeMaxMinutes: maxDelivery,
      deliveryFee,
      currency: toTrimmedString(getByPath(record, f.currency))?.toUpperCase() ?? null,
      timeZone: toTrimmedString(getByPath(record, f.timeZone)),
      rawAttributes: record,
    },
  };
}

export function mapMenuItemRecord(
  record: Record<string, unknown>,
  config: NonNullable<DatasetMappingConfig["menuItems"]>
): { ok: true; data: MappedMenuItem } | { ok: false; reason: string } {
  const f = config.fields;
  const sourceId = toTrimmedString(getByPath(record, f.sourceId));
  const restaurantSourceId = toTrimmedString(getByPath(record, f.restaurantSourceId));
  const name = toTrimmedString(getByPath(record, f.name));
  const price = toNullableNumber(getByPath(record, f.price));

  if (!sourceId) return { ok: false, reason: `Missing required sourceId (${f.sourceId})` };
  if (!restaurantSourceId) {
    return { ok: false, reason: `Missing required restaurantSourceId (${f.restaurantSourceId})` };
  }
  if (!name) return { ok: false, reason: `Missing required name (${f.name})` };
  if (price === null || price < 0) {
    return { ok: false, reason: `Invalid or missing price (${f.price})` };
  }

  const rating = toNullableNumber(getByPath(record, f.rating));
  if (rating !== null && (rating < 0 || rating > 5)) {
    return { ok: false, reason: `Invalid rating (${rating}); expected 0-5` };
  }

  const prepTime = toNullableNumber(getByPath(record, f.preparationTimeMinutes));
  if (prepTime !== null && prepTime < 0) {
    return { ok: false, reason: "preparationTimeMinutes cannot be negative" };
  }

  return {
    ok: true,
    data: {
      sourceId,
      restaurantSourceId,
      name,
      description: toTrimmedString(getByPath(record, f.description)),
      category: toTrimmedString(getByPath(record, f.category)),
      price,
      currency: toTrimmedString(getByPath(record, f.currency))?.toUpperCase() ?? null,
      isAvailable: toBoolean(getByPath(record, f.isAvailable), true),
      dietaryTags:
        (toStringArrayOrNull(getByPath(record, f.dietaryTags), config.listDelimiter) ?? []).map(
          (tag) => tag.toLowerCase()
        ),
      // Keep `null` when absent so missing allergen metadata is never treated as safe.
      allergens: f.allergens
        ? toStringArrayOrNull(getByPath(record, f.allergens), config.listDelimiter)
        : null,
      ingredients: f.ingredients
        ? toStringArrayOrNull(getByPath(record, f.ingredients), config.listDelimiter)
        : null,
      preparationTimeMinutes: prepTime,
      rating,
      rawAttributes: record,
    },
  };
}

