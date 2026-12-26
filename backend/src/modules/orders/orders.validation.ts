import { z } from "zod";
import { ORDER_STATUSES } from "@twiggy-genie/shared";

const uuidSchema = z.string().uuid("Invalid identifier format");

// Strict schema rejects any client-supplied price, subtotal, deliveryFee, or total.
export const placeOrderSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(128),
    deliveryAddress: z.string().trim().min(5).max(500),
    confirmOrder: z.boolean().optional().default(false),
    acknowledgeUnknownAllergens: z.boolean().optional().default(false),
  })
  .strict();

export const orderParamsSchema = z
  .object({
    orderId: uuidSchema,
  })
  .strict();

export const updateOrderStatusSchema = z
  .object({
    status: z.enum(ORDER_STATUSES),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const updateOrderDetailsSchema = z
  .object({
    deliveryAddress: z.string().trim().min(5, "Delivery address must be at least 5 characters").max(500),
  })
  .strict();

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
