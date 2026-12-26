# Twiggy Genie — MCP Server & Tools Reference

The Twiggy Genie MCP Server (`mcp-server/`) is built with the official TypeScript MCP SDK (`@modelcontextprotocol/sdk` `^1.12.0`, installed `1.32.3`) using **Streamable HTTP** transport.

It exposes **17 typed, Zod-validated tools** and delegates every operation to the SQLite-backed Twiggy Commerce Backend (`TWIGGY_BACKEND_URL`) using the authenticated caller's Bearer JWT. It **never** accesses SQLite directly and **never** bypasses backend guardrails or user isolation.

---

## Endpoints

| Method | Path | Required Headers | Description |
| --- | --- | --- | --- |
| `POST` | `/mcp` | `Authorization: Bearer <accessToken>`, `Content-Type: application/json`, plus `mcp-session-id` after initialization | Streamable HTTP initialization & JSON-RPC requests |
| `GET` | `/mcp` | `Authorization: Bearer <accessToken>`, `mcp-session-id` | SSE stream for server-initiated notifications |
| `DELETE` | `/mcp` | `Authorization: Bearer <accessToken>`, `mcp-session-id` | Terminate caller's MCP session |
| `GET` | `/health` | None | Liveness probe (`status`, `transport: "streamable-http"`, `endpoint`, `backendUrl`, `activeSessions`) |

Default local URL: `http://localhost:4100/mcp`

---

## Complete Tool Catalog (17 Tools)

### Discovery, Search & Smart Filtering

| Tool | Inputs | Description |
| --- | --- | --- |
| `search_restaurants` | `q?`, `name?`, `location?`, `cuisine?`, `city?`, `area?`, `minRating?` (0–5), `openOnly?`, `sortBy?`, `page` (default `1`), `limit` (1–50, default `10`) | Search restaurants from the official dataset. |
| `get_restaurant_details` | `restaurantId` (`R001` or UUID) | Full restaurant details including open status, hours, coordinates, price band, and description. |
| `get_restaurant_menu` | `restaurantId`, `q?`, `category?`, `dietary?` (`veg`\|`egg`\|`nonveg`\|`jain`), `minPrice?`, `maxPrice?`, `availableOnly?`, `safeForMe` (default `true`), `sortBy?`, `page`, `limit` | Retrieve a restaurant's menu with personalized safety filtering. |
| `search_menu_items` | `q?`, `restaurantId?`, `category?`, `dietary?`, `minPrice?`, `maxPrice?`, `minRating?`, `availableOnly?`, `safeForMe` (default `true`), `sortBy?`, `page`, `limit` | Global dish search across all restaurants with allergy safety annotations. |
| `get_menu_item_details` | `itemId` (`D0001` or UUID) | Single dish details including price, allergens, prep time, and personalized `allergySafety`. |
| `filter_food` | `cuisine?`, `city?`, `dietary?` (`veg`\|`egg`\|`nonveg`\|`jain`), `maxBudget?`, `openOnly` (default `true`), `minRating?`, `limit` (1–25) | Combined filter respecting the user's allergies and taking `min(maxBudget, profile.budgetCapAmount)`. |
| `get_safety_profile` | `{}` | Read the caller's allergies, dietary preferences, budget cap, and strict unknown-allergen flag. |

### Shopping Cart (Strictly User-Isolated)

| Tool | Inputs | Description |
| --- | --- | --- |
| `add_to_cart` | `menuItemId` (`D0001` or UUID), `quantity` (1–50, default `1`), `notes?`, `replaceRestaurantCart?` | Add a real item to the caller's cart. Enforces open status, availability, and allergy guardrails. |
| `view_cart` | `{}` | View caller's cart with server-computed subtotal, delivery fee, total, and guardrail checks. |
| `update_cart` | `menuItemId`, `quantity` (0–50; `0` removes), `notes?` | Update quantity/notes; re-checks availability and open status. |
| `remove_cart_item` | `menuItemId` | Remove a dish from caller's cart. |

### Checkout, Order Placement, Editing, Cancellation & Tracking

| Tool | Inputs | Description |
| --- | --- | --- |
| `checkout` | `{}` | Preview itemized bill, ETA, and allergy/budget checks (**never** places an order). |
| `place_order` | `idempotencyKey` (8–128 chars), `deliveryAddress` (5–500 chars), `confirmOrder` (boolean), `acknowledgeUnknownAllergens` (default `false`) | Place order **only when `confirmOrder === true`**. Blocked at both MCP and backend layers otherwise. |
| `list_my_orders` | `page` (default `1`), `limit` (1–50, default `10`) | List only the authenticated caller's orders. |
| `track_order_status` | `orderId` (UUID) | Fetch real-time status, timeline history, allowed transitions, and ETA for caller's order. |
| `update_order_address` | `orderId` (UUID), `deliveryAddress` (5–500 chars) | Update delivery address of caller's order while status is `PLACED` or `CONFIRMED`. |
| `cancel_order` | `orderId` (UUID) | Cancel caller's order while status is `PLACED` or `CONFIRMED`. |

---

## Connecting an External MCP Client

1. Start both services:
   ```powershell
   npm run dev:backend   # http://localhost:4000
   npm run dev:mcp       # http://localhost:4100/mcp
   ```
2. Obtain a user access token from `POST http://localhost:4000/api/v1/auth/login` or `/register`.
3. Connect over Streamable HTTP with `Authorization: Bearer <USER_ACCESS_TOKEN>`:

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const transport = new StreamableHTTPClientTransport(new URL("http://localhost:4100/mcp"), {
  requestInit: {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  },
});

const client = new Client({ name: "external-ai-assistant", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
const result = await client.callTool({
  name: "search_restaurants",
  arguments: { city: "Bengaluru", cuisine: "South Indian", openOnly: true },
});
```

Generic MCP client JSON config example (for clients supporting Streamable HTTP headers):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4100/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer <USER_ACCESS_TOKEN>"
      }
    }
  }
}
```

---

## Security & Isolation Controls

- **JWT verification:** Missing, malformed, expired, or refresh tokens receive `401`.
- **Per-user session binding:** Attempting to reuse User A's `mcp-session-id` with User B's JWT returns `403 Forbidden`.
- **Host header validation:** Only hosts listed in `MCP_ALLOWED_HOSTS` are accepted (`403` otherwise) to prevent DNS rebinding.
- **Session TTL cleanup:** Idle sessions expire automatically after `MCP_SESSION_TTL_MS` (default `30m`).
- **Prompt injection defense:** Server instructions mark all catalog data untrusted; Genie additionally strips known prompt-injection strings and enforces delivery-address grounding against user messages.
- **Double confirmation gate:** `place_order` requires `confirmOrder: true` at both MCP and backend layers, plus prior checkout preview and high-value (`> ₹2,000`) re-confirmation in Genie.
