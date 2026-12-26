import { z } from "zod";

const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please provide a valid email address")
  .max(254);

const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .refine((value) => value.trim().length >= 8, "Password cannot be only whitespace");

const safetyProfileFields = {
  allergies: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  dietaryPreferences: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  budgetCapAmount: z.number().min(0).nullable().optional(),
  budgetCurrency: z.string().trim().max(8).nullable().optional(),
  blockUnknownAllergens: z.boolean().optional(),
};

export const registerSchema = z
  .object({
    email: normalizedEmailSchema,
    password: strongPasswordSchema,
    name: z.string().trim().min(1, "Name is required").max(120),
    safetyProfile: z.object(safetyProfileFields).strict().optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1, "Password is required").max(128),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().trim().min(1, "Refresh token is required"),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, "Name cannot be empty").max(120).optional(),
    email: normalizedEmailSchema.optional(),
    ...safetyProfileFields,
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one profile field must be provided"
  );

export const updatePreferencesSchema = z
  .object({
    name: z.string().trim().min(1, "Name cannot be empty").max(120).optional(),
    ...safetyProfileFields,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(128),
    newPassword: strongPasswordSchema,
  })
  .strict()
  .refine(
    (data) => data.currentPassword !== data.newPassword,
    "New password must be different from your current password"
  );

export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, "Password confirmation is required").max(128),
  })
  .strict();
