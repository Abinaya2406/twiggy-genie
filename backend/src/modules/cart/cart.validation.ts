import { z } from "zod";

// Accepts either a standard UUID or an official competition dataset ID (e.g., D0001)
const entityIdSchema = z
  .string()
  .regex(
    /^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|D\d{3,6})$/,
    "Invalid identifier format"
  );

// Strict schemas prevent clients from injecting price, subtotal, deliveryFee, or total.
export const addCartItemSchema = z
  .object({
    menuItemId: entityIdSchema,
    quantity: z.number().int().min(1).max(50).default(1),
    notes: z.string().trim().max(250).optional(),
    replaceRestaurantCart: z.boolean().optional(),
  })
  .strict();

export const updateCartItemSchema = z
  .object({
    quantity: z.number().int().min(0).max(50),
    notes: z.string().trim().max(250).optional(),
  })
  .strict();

export const cartItemParamsSchema = z
  .object({
    menuItemId: entityIdSchema,
  })
  .strict();
