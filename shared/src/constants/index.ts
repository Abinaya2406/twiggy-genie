/**
 * Dataset-independent shared constants for Twiggy Genie.
 * Note: Restaurant/menu/dietary/allergen taxonomy values derived from the
 * competition dataset will be added ONLY after inspecting files in `data/`.
 */

export const USER_ROLES = ["user", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = [
  "PENDING_CONFIRMATION",
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Valid forward transitions for the order lifecycle state machine.
 */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_CONFIRMATION: ["PLACED", "CANCELLED"],
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/**
 * Deterministic allergy guardrail outcomes.
 * UNKNOWN_WARNING ensures missing allergen metadata is never treated as safe.
 */
export const ALLERGY_SAFETY_STATUSES = [
  "SAFE",
  "UNKNOWN_WARNING",
  "BLOCKED",
] as const;
export type AllergySafetyStatus = (typeof ALLERGY_SAFETY_STATUSES)[number];

export const BUDGET_GUARDRAIL_STATUSES = [
  "WITHIN_BUDGET",
  "APPROACHING_LIMIT",
  "EXCEEDED",
  "NO_LIMIT_SET",
] as const;
export type BudgetGuardrailStatus = (typeof BUDGET_GUARDRAIL_STATUSES)[number];

export const LLM_PROVIDERS = [
  "gemini",
  "openai",
  "anthropic",
  "ollama",
  "compatible",
] as const;
export type LlmProviderName = (typeof LLM_PROVIDERS)[number];

export const ERROR_CODES = {
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  CONFLICT: "CONFLICT",
  INVALID_ORDER_TRANSITION: "INVALID_ORDER_TRANSITION",
  ALLERGY_BLOCKED: "ALLERGY_BLOCKED",
  ALLERGY_METADATA_UNKNOWN: "ALLERGY_METADATA_UNKNOWN",
  BUDGET_EXCEEDED: "BUDGET_EXCEEDED",
  CONFIRMATION_REQUIRED: "CONFIRMATION_REQUIRED",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

