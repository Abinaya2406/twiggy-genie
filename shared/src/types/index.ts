import type {
  AllergySafetyStatus,
  BudgetGuardrailStatus,
  ErrorCode,
  OrderStatus,
  UserRole,
} from "../constants/index.js";

/**
 * Standard API error envelope returned by the backend.
 */
export interface ApiErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

/**
 * Standard paginated response envelope.
 */
export interface PaginatedResponse<TItem> {
  items: TItem[];
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

/**
 * Authenticated user safety & preference profile (dataset-independent).
 */
export interface UserSafetyProfile {
  allergies: string[];
  dietaryPreferences: string[];
  budgetCapAmount: number | null;
  budgetCurrency: string | null;
  blockUnknownAllergens: boolean;
}

/**
 * Public user representation (never includes password hash or refresh tokens).
 */
export interface UserPublicProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  safetyProfile: UserSafetyProfile;
  createdAt: string;
  updatedAt: string;
}

/**
 * Deterministic guardrail check output attached to cart/order previews.
 */
export interface AllergyGuardrailEvaluation {
  status: AllergySafetyStatus;
  matchedAllergens: string[];
  message: string;
}

export interface BudgetGuardrailEvaluation {
  status: BudgetGuardrailStatus;
  projectedTotal: number | null;
  budgetCapAmount: number | null;
  currency: string | null;
  message: string;
}

export interface GuardrailSummary {
  allergy: AllergyGuardrailEvaluation;
  budget: BudgetGuardrailEvaluation;
  canProceedWithoutConfirmation: boolean;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

/**
 * Multi-turn Genie conversation message metadata (dataset-independent).
 */
export type ChatMessageRole = "user" | "assistant" | "tool";

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  role: ChatMessageRole;
  content: string;
  toolName?: string;
  createdAt: string;
}

