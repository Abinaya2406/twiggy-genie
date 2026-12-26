import type {
  AllergyGuardrailEvaluation,
  GuardrailSummary,
  OrderStatus,
  OrderStatusEvent,
  PaginatedResponse,
  UserPublicProfile,
} from "@twiggy-genie/shared";

export type {
  AllergyGuardrailEvaluation,
  GuardrailSummary,
  OrderStatus,
  OrderStatusEvent,
  PaginatedResponse,
  UserPublicProfile,
};

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: UserPublicProfile;
}

export interface OperatingHourEntry {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed?: boolean;
}

export interface RestaurantAvailability {
  isOpenNow: boolean;
  reason: "OPEN" | "CLOSED_BY_FLAG" | "OUTSIDE_HOURS" | "SCHEDULE_UNAVAILABLE";
  nextOpeningHint?: string;
}

export interface DeliveryEstimate {
  minMinutes: number | null;
  maxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  displayText: string;
}

export interface RestaurantItem {
  id: string;
  sourceId: string;
  name: string;
  description: string | null;
  cuisines: string[];
  address: string | null;
  city: string | null;
  area: string | null;
  lat: number | null;
  lng: number | null;
  priceBand: number | null;
  rating: number | null;
  ratingCount: number | null;
  isOpen: boolean;
  availability: RestaurantAvailability;
  operatingHours: OperatingHourEntry[];
  deliveryFee: number | null;
  currency: string | null;
  deliveryEstimate: DeliveryEstimate;
}

export interface MenuItem {
  id: string;
  sourceId: string;
  restaurantId: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  currency: string | null;
  isAvailable: boolean;
  dietaryTags: string[];
  vegType: string | null;
  jainFriendly: boolean | null;
  spiceLevel: number | null;
  allergens: string[] | null;
  ingredients: string[] | null;
  preparationTimeMinutes: number | null;
  rating: number | null;
  allergySafety?: AllergyGuardrailEvaluation;
}

export interface CatalogFilters {
  cuisines: string[];
  cities: string[];
  areas: string[];
  categories: string[];
  dietaryTags: string[];
  priceRange: {
    min: number | null;
    max: number | null;
  };
}

export interface RestaurantMenuResponse extends PaginatedResponse<MenuItem> {
  restaurant: Pick<
    RestaurantItem,
    | "id"
    | "sourceId"
    | "name"
    | "cuisines"
    | "city"
    | "area"
    | "rating"
    | "isOpen"
    | "availability"
    | "deliveryEstimate"
    | "deliveryFee"
    | "currency"
  >;
  categories: string[];
  dietaryTags: string[];
  priceRange: { min: number | null; max: number | null };
}

export interface CartItemView {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  isAvailable: boolean;
  allergens: string[] | null;
  ingredients: string[] | null;
  notes?: string;
}

export interface CartView {
  userId: string;
  restaurant: {
    id: string;
    name: string;
    isOpen: boolean;
    availability: RestaurantAvailability;
    deliveryFee: number;
    currency: string | null;
    deliveryEstimate: DeliveryEstimate;
  } | null;
  items: CartItemView[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  guardrails: GuardrailSummary;
}

export interface OrderPreview {
  restaurant: NonNullable<CartView["restaurant"]>;
  items: CartItemView[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  guardrails: GuardrailSummary;
  unavailableItems: string[];
  requiresConfirmation: boolean;
  confirmationPrompt: string;
  canPlaceOrder: boolean;
}

export interface OrderItemSnapshot {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  idempotencyKey: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  estimatedDeliveryMinMinutes: number | null;
  estimatedDeliveryMaxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  deliveryAddress: string;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  guardrailSnapshot: GuardrailSummary;
  acknowledgedUnknownAllergens: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderTracking {
  orderId: string;
  orderNumber: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  allowedNextStatuses: OrderStatus[];
  estimatedDeliveryMinMinutes: number | null;
  estimatedDeliveryMaxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  userId: string;
  title: string;
  pendingCheckout: OrderPreview | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolName: string | null;
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> | null;
  toolResult: Record<string, unknown> | null;
  createdAt: string;
}

export interface GenieToolAction {
  toolName: string;
  args: Record<string, unknown>;
  isError: boolean;
  result: Record<string, unknown>;
}

export interface GenieSendMessageResponse {
  conversationId: string;
  userMessage: {
    id: string;
    role: "user";
    content: string;
    createdAt: string;
  };
  reply: string;
  toolActions: GenieToolAction[];
  pendingCheckout: OrderPreview | null;
  provider: string;
  model: string;
}
