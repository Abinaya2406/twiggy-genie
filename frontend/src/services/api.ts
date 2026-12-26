import type {
  AuthResponse,
  CartView,
  CatalogFilters,
  ConversationSummary,
  GenieSendMessageResponse,
  MenuItem,
  OrderPreview,
  OrderRecord,
  OrderTracking,
  PaginatedResponse,
  RestaurantItem,
  RestaurantMenuResponse,
  StoredChatMessage,
  UserPublicProfile,
} from "./types";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1"
).replace(/\/+$/, "");

export const MCP_PUBLIC_URL =
  import.meta.env.VITE_MCP_SERVER_PUBLIC_URL || "http://localhost:4100/mcp";

const ACCESS_TOKEN_KEY = "twiggy_genie_access_token";
const REFRESH_TOKEN_KEY = "twiggy_genie_refresh_token";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAccessToken(): string | null {
  try {
    return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredRefreshToken(): string | null {
  try {
    return window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeTokens(accessToken: string, refreshToken: string): void {
  try {
    window.sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  } catch {
    // Ignore storage unavailability
  }
}

export function clearStoredTokens(): void {
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

let refreshInFlight: Promise<boolean> | null = null;
let onAuthExpired: (() => void) | null = null;

export function setOnAuthExpiredHandler(handler: (() => void) | null): void {
  onAuthExpired = handler;
}

async function tryRefreshTokens(): Promise<boolean> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return false;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          clearStoredTokens();
          onAuthExpired?.();
          return false;
        }
        const data = (await res.json()) as AuthResponse;
        storeTokens(data.accessToken, data.refreshToken);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  auth?: boolean;
  retryOn401?: boolean;
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, auth = false, retryOn401 = true } = options;

  const url = new URL(`${API_BASE_URL}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const token = getStoredAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (auth) {
    throw new ApiError(401, "UNAUTHORIZED", "Please sign in to continue.");
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the Twiggy backend server. Make sure it is running on port 4000."
    );
  }

  if (response.status === 401 && retryOn401 && getStoredRefreshToken()) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const errObj =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as {
            error?: { code?: string; message?: string; details?: Record<string, unknown> };
          }).error
        : undefined;
    throw new ApiError(
      response.status,
      errObj?.code ?? "REQUEST_FAILED",
      errObj?.message ?? `Request failed with status ${response.status}.`,
      errObj?.details
    );
  }

  return payload as T;
}

export const api = {
  // Auth & Profile
  register(input: {
    name: string;
    email: string;
    password: string;
    safetyProfile?: {
      allergies?: string[];
      dietaryPreferences?: string[];
      budgetCapAmount?: number | null;
      budgetCurrency?: string | null;
      blockUnknownAllergens?: boolean;
    };
  }) {
    return apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      body: input,
      retryOn401: false,
    });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: input,
      retryOn401: false,
    });
  },
  logout(refreshToken: string) {
    return apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      body: { refreshToken },
      auth: true,
      retryOn401: false,
    });
  },
  getMe() {
    return apiRequest<{ user: UserPublicProfile }>("/auth/me", { auth: true });
  },
  updateProfile(input: {
    name?: string;
    email?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    budgetCapAmount?: number | null;
    budgetCurrency?: string | null;
    blockUnknownAllergens?: boolean;
  }) {
    return apiRequest<{ user: UserPublicProfile }>("/auth/me", {
      method: "PATCH",
      body: input,
      auth: true,
    });
  },
  changePassword(input: { currentPassword: string; newPassword: string }) {
    return apiRequest<AuthResponse & { message: string }>("/auth/change-password", {
      method: "POST",
      body: input,
      auth: true,
    });
  },

  // Catalog
  getFilters() {
    return apiRequest<{ filters: CatalogFilters }>("/catalog/filters");
  },
  getRestaurants(query: {
    q?: string;
    name?: string;
    location?: string;
    cuisine?: string;
    city?: string;
    minRating?: number;
    openOnly?: boolean;
    sortBy?: "name_asc" | "rating_desc" | "delivery_time_asc" | "delivery_fee_asc";
    page?: number;
    limit?: number;
  }) {
    return apiRequest<PaginatedResponse<RestaurantItem>>("/catalog/restaurants", { query });
  },
  getRestaurant(restaurantId: string) {
    return apiRequest<{ restaurant: RestaurantItem }>(`/catalog/restaurants/${encodeURIComponent(restaurantId)}`);
  },
  getRestaurantMenu(
    restaurantId: string,
    query?: {
      q?: string;
      category?: string;
      dietary?: string;
      minPrice?: number;
      maxPrice?: number;
      availableOnly?: boolean;
      safeForMe?: boolean;
      sortBy?: "price_asc" | "price_desc" | "rating_desc" | "name_asc";
      page?: number;
      limit?: number;
    }
  ) {
    return apiRequest<RestaurantMenuResponse>(
      `/catalog/restaurants/${encodeURIComponent(restaurantId)}/menu`,
      { query }
    );
  },
  getMenuItems(query: {
    q?: string;
    restaurantId?: string;
    category?: string;
    dietary?: string;
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    availableOnly?: boolean;
    safeForMe?: boolean;
    sortBy?: "price_asc" | "price_desc" | "rating_desc" | "name_asc";
    page?: number;
    limit?: number;
  }) {
    return apiRequest<PaginatedResponse<MenuItem>>("/catalog/menu", { query });
  },

  // Cart
  getCart() {
    return apiRequest<{ cart: CartView }>("/cart", { auth: true });
  },
  addToCart(input: {
    menuItemId: string;
    quantity: number;
    notes?: string;
    replaceRestaurantCart?: boolean;
  }) {
    return apiRequest<{ cart: CartView }>("/cart/items", {
      method: "POST",
      body: input,
      auth: true,
    });
  },
  updateCartItem(menuItemId: string, input: { quantity: number; notes?: string }) {
    return apiRequest<{ cart: CartView }>(
      `/cart/items/${encodeURIComponent(menuItemId)}`,
      {
        method: "PATCH",
        body: input,
        auth: true,
      }
    );
  },
  removeCartItem(menuItemId: string) {
    return apiRequest<{ cart: CartView }>(
      `/cart/items/${encodeURIComponent(menuItemId)}`,
      {
        method: "DELETE",
        auth: true,
      }
    );
  },
  clearCart() {
    return apiRequest<{ cart: CartView }>("/cart", { method: "DELETE", auth: true });
  },

  // Orders
  previewOrder() {
    return apiRequest<{ preview: OrderPreview }>("/orders/preview", {
      method: "POST",
      auth: true,
    });
  },
  placeOrder(input: {
    idempotencyKey: string;
    deliveryAddress: string;
    confirmOrder: boolean;
    acknowledgeUnknownAllergens?: boolean;
  }) {
    return apiRequest<{ order: OrderRecord }>("/orders", {
      method: "POST",
      body: input,
      auth: true,
    });
  },
  getOrders(query: { page?: number; limit?: number } = {}) {
    return apiRequest<PaginatedResponse<OrderRecord>>("/orders", { query, auth: true });
  },
  getOrder(orderId: string) {
    return apiRequest<{ order: OrderRecord }>(`/orders/${encodeURIComponent(orderId)}`, {
      auth: true,
    });
  },
  getOrderTracking(orderId: string) {
    return apiRequest<{ tracking: OrderTracking }>(
      `/orders/${encodeURIComponent(orderId)}/tracking`,
      { auth: true }
    );
  },
  updateOrderAddress(orderId: string, deliveryAddress: string) {
    return apiRequest<{ order: OrderRecord }>(`/orders/${encodeURIComponent(orderId)}`, {
      method: "PATCH",
      body: { deliveryAddress },
      auth: true,
    });
  },
  cancelOrder(orderId: string) {
    return apiRequest<{ order: OrderRecord }>(
      `/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST", auth: true }
    );
  },

  // Genie AI Chat
  sendChatMessage(input: { conversationId?: string; message: string }) {
    return apiRequest<GenieSendMessageResponse>("/chat/messages", {
      method: "POST",
      body: input,
      auth: true,
    });
  },
  listConversations(query: { page?: number; limit?: number } = {}) {
    return apiRequest<PaginatedResponse<ConversationSummary>>("/chat/conversations", {
      query,
      auth: true,
    });
  },
  getConversation(conversationId: string) {
    return apiRequest<{
      conversation: ConversationSummary;
      messages: StoredChatMessage[];
    }>(`/chat/conversations/${encodeURIComponent(conversationId)}`, { auth: true });
  },
  deleteConversation(conversationId: string) {
    return apiRequest<{ message: string }>(
      `/chat/conversations/${encodeURIComponent(conversationId)}`,
      { method: "DELETE", auth: true }
    );
  },
};
