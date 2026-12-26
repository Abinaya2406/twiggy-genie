export type BackendResult<T = unknown> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Typed HTTP client delegating every MCP operation to the SQLite-backed
 * Twiggy Commerce Backend using the authenticated user's Bearer JWT.
 * Never bypasses backend auth, guardrails, or user data isolation.
 */
export class TwiggyBackendClient {
  private readonly baseUrl: string;
  private readonly accessToken: string;

  constructor(baseUrl: string, accessToken: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.accessToken = accessToken;
  }

  private async request<T>(
    method: string,
    apiPath: string,
    options?: { query?: Record<string, unknown>; body?: unknown }
  ): Promise<BackendResult<T>> {
    const url = new URL(`${this.baseUrl}${apiPath}`);
    if (options?.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          Accept: "application/json",
          ...(options?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch (err) {
      return {
        ok: false,
        status: 503,
        code: "BACKEND_UNREACHABLE",
        message: `Failed to reach Twiggy backend: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Non-JSON response
    }

    if (response.ok) {
      return { ok: true, status: response.status, data: payload as T };
    }

    const errObj =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as {
            error?: { code?: string; message?: string; details?: Record<string, unknown> };
          }).error
        : undefined;

    return {
      ok: false,
      status: response.status,
      code: errObj?.code ?? "BACKEND_ERROR",
      message: errObj?.message ?? `Backend request failed with HTTP ${response.status}.`,
      ...(errObj?.details ? { details: errObj.details } : {}),
    };
  }

  getSafetyProfile() {
    return this.request("GET", "/api/v1/auth/me");
  }

  searchRestaurants(query: Record<string, unknown>) {
    return this.request("GET", "/api/v1/catalog/restaurants", { query });
  }

  getRestaurantDetails(restaurantId: string) {
    return this.request(
      "GET",
      `/api/v1/catalog/restaurants/${encodeURIComponent(restaurantId)}`
    );
  }

  getRestaurantMenu(restaurantId: string, query: Record<string, unknown>) {
    return this.request(
      "GET",
      `/api/v1/catalog/restaurants/${encodeURIComponent(restaurantId)}/menu`,
      { query }
    );
  }

  searchMenuItems(query: Record<string, unknown>) {
    return this.request("GET", "/api/v1/catalog/menu", { query });
  }

  getMenuItemDetails(itemId: string) {
    return this.request("GET", `/api/v1/catalog/menu/${encodeURIComponent(itemId)}`);
  }

  viewCart() {
    return this.request("GET", "/api/v1/cart");
  }

  addToCart(body: {
    menuItemId: string;
    quantity: number;
    notes?: string;
    replaceRestaurantCart?: boolean;
  }) {
    return this.request("POST", "/api/v1/cart/items", { body });
  }

  updateCartItem(menuItemId: string, body: { quantity: number; notes?: string }) {
    return this.request(
      "PATCH",
      `/api/v1/cart/items/${encodeURIComponent(menuItemId)}`,
      { body }
    );
  }

  removeCartItem(menuItemId: string) {
    return this.request(
      "DELETE",
      `/api/v1/cart/items/${encodeURIComponent(menuItemId)}`
    );
  }

  previewCheckout() {
    return this.request("POST", "/api/v1/orders/preview");
  }

  placeOrder(body: {
    idempotencyKey: string;
    deliveryAddress: string;
    confirmOrder: boolean;
    acknowledgeUnknownAllergens?: boolean;
  }) {
    return this.request("POST", "/api/v1/orders", { body });
  }

  listOrders(query: { page?: number; limit?: number }) {
    return this.request("GET", "/api/v1/orders", { query });
  }

  trackOrder(orderId: string) {
    return this.request("GET", `/api/v1/orders/${encodeURIComponent(orderId)}/tracking`);
  }

  updateOrderAddress(orderId: string, deliveryAddress: string) {
    return this.request("PATCH", `/api/v1/orders/${encodeURIComponent(orderId)}`, {
      body: { deliveryAddress },
    });
  }

  cancelOrder(orderId: string) {
    return this.request("POST", `/api/v1/orders/${encodeURIComponent(orderId)}/cancel`);
  }
}
