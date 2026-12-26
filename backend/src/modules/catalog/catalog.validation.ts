import { z } from "zod";

// Accepts either a standard UUID or an official competition dataset ID (e.g., R001, D0001)
const entityIdSchema = z
  .string()
  .regex(
    /^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[RD]\d{3,6})$/,
    "Invalid identifier format"
  );
const booleanQuerySchema = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === "true"));

const operatingHourSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "openTime must be HH:MM"),
    closeTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "closeTime must be HH:MM"),
    isClosed: z.boolean().optional(),
  })
  .strict();

export const restaurantQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    name: z.string().trim().max(120).optional(),
    location: z.string().trim().max(120).optional(),
    cuisine: z.string().trim().max(80).optional(),
    city: z.string().trim().max(80).optional(),
    area: z.string().trim().max(80).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    maxDeliveryTime: z.coerce.number().min(0).optional(),
    maxDeliveryFee: z.coerce.number().min(0).optional(),
    openOnly: booleanQuerySchema,
    sortBy: z
      .enum(["name_asc", "rating_desc", "delivery_time_asc", "delivery_fee_asc"])
      .default("name_asc"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const restaurantParamsSchema = z
  .object({
    restaurantId: entityIdSchema,
  })
  .strict();

const baseMenuQueryShape = {
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  dietary: z.string().trim().max(80).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  availableOnly: booleanQuerySchema,
  safeForMe: booleanQuerySchema,
  sortBy: z
    .enum(["price_asc", "price_desc", "rating_desc", "name_asc"])
    .default("price_asc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const menuQuerySchema = z
  .object({
    restaurantId: entityIdSchema.optional(),
    ...baseMenuQueryShape,
  })
  .strict()
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    "minPrice cannot be greater than maxPrice"
  );

export const restaurantMenuQuerySchema = z
  .object(baseMenuQueryShape)
  .strict()
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    "minPrice cannot be greater than maxPrice"
  );

export const menuItemParamsSchema = z
  .object({
    itemId: entityIdSchema,
  })
  .strict();

export const createRestaurantSchema = z
  .object({
    sourceId: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).nullable().optional(),
    cuisines: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
    address: z.string().trim().max(500).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    area: z.string().trim().max(120).nullable().optional(),
    rating: z.number().min(0).max(5).nullable().optional(),
    ratingCount: z.number().int().min(0).nullable().optional(),
    isOpen: z.boolean().optional().default(true),
    operatingHours: z.array(operatingHourSchema).max(7).optional().default([]),
    timeZone: z.string().trim().max(64).nullable().optional(),
    deliveryTimeMinMinutes: z.number().min(0).nullable().optional(),
    deliveryTimeMaxMinutes: z.number().min(0).nullable().optional(),
    deliveryFee: z.number().min(0).nullable().optional(),
    currency: z.string().trim().max(8).nullable().optional(),
    rawAttributes: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.deliveryTimeMinMinutes == null ||
      data.deliveryTimeMaxMinutes == null ||
      data.deliveryTimeMaxMinutes >= data.deliveryTimeMinMinutes,
    "deliveryTimeMaxMinutes must be >= deliveryTimeMinMinutes"
  );

export const updateRestaurantSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    cuisines: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    address: z.string().trim().max(500).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    area: z.string().trim().max(120).nullable().optional(),
    rating: z.number().min(0).max(5).nullable().optional(),
    ratingCount: z.number().int().min(0).nullable().optional(),
    isOpen: z.boolean().optional(),
    operatingHours: z.array(operatingHourSchema).max(7).optional(),
    timeZone: z.string().trim().max(64).nullable().optional(),
    deliveryTimeMinMinutes: z.number().min(0).nullable().optional(),
    deliveryTimeMaxMinutes: z.number().min(0).nullable().optional(),
    deliveryFee: z.number().min(0).nullable().optional(),
    currency: z.string().trim().max(8).nullable().optional(),
    rawAttributes: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "At least one field must be provided");

export const createMenuItemSchema = z
  .object({
    sourceId: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).nullable().optional(),
    category: z.string().trim().max(120).nullable().optional(),
    price: z.number().min(0),
    currency: z.string().trim().max(8).nullable().optional(),
    isAvailable: z.boolean().optional().default(true),
    dietaryTags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
    allergens: z.array(z.string().trim().min(1).max(60)).max(50).nullable().optional(),
    ingredients: z.array(z.string().trim().min(1).max(100)).max(100).nullable().optional(),
    preparationTimeMinutes: z.number().min(0).nullable().optional(),
    rating: z.number().min(0).max(5).nullable().optional(),
    rawAttributes: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

export const updateMenuItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    category: z.string().trim().max(120).nullable().optional(),
    price: z.number().min(0).optional(),
    currency: z.string().trim().max(8).nullable().optional(),
    isAvailable: z.boolean().optional(),
    dietaryTags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(50).nullable().optional(),
    ingredients: z.array(z.string().trim().min(1).max(100)).max(100).nullable().optional(),
    preparationTimeMinutes: z.number().min(0).nullable().optional(),
    rating: z.number().min(0).max(5).nullable().optional(),
    rawAttributes: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "At least one field must be provided");
