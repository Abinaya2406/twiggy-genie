import { z } from "zod";

const uuidSchema = z.string().uuid("Invalid conversation identifier");

export const sendMessageSchema = z
  .object({
    conversationId: uuidSchema.optional(),
    message: z
      .string()
      .trim()
      .min(1, "Message cannot be empty")
      .max(2000, "Message cannot exceed 2000 characters"),
  })
  .strict();

export const conversationParamsSchema = z
  .object({
    conversationId: uuidSchema,
  })
  .strict();

export const listConversationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
