# Twiggy Genie MCP Server (`mcp-server/`)

Standards-compliant **Model Context Protocol (MCP)** server built with the official TypeScript SDK (`@modelcontextprotocol/sdk`) using **Streamable HTTP** transport.

Every tool call delegates directly to the SQLite-backed Twiggy Commerce Backend (`backend/`) using the authenticated caller's Bearer JWT — ensuring strict user data isolation, deterministic allergy & budget guardrails, and explicit user confirmation before order placement.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/mcp` | `Authorization: Bearer <accessToken>` | MCP Streamable HTTP initialization & JSON-RPC requests |
| `GET` | `/mcp` | `Authorization: Bearer <accessToken>` + `mcp-session-id` | Optional SSE stream for server-initiated notifications |
| `DELETE` | `/mcp` | `Authorization: Bearer <accessToken>` + `mcp-session-id` | Terminate the caller's MCP session |
| `GET` | `/health` | Public | Liveness probe (transport, backend URL, active sessions) |

## Registered MCP Tools (15)

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search restaurants by name, location, cuisine, rating, open status |
| `get_restaurant_details` | Full details for a restaurant (`R001` or UUID) |
| `get_restaurant_menu` | Menu for a restaurant with dietary, price, category, and `safeForMe` filters |
| `search_menu_items` | Global dish search with smart filtering and allergy annotations |
| `get_menu_item_details` | Single dish details (`D0001` or UUID) with personalized allergy safety status |
| `filter_food` | Combined filter by cuisine, city, dietary preference, and budget (applying user safety profile) |
| `get_safety_profile` | Caller's allergies, dietary preferences, and budget cap |
| `add_to_cart` | Add item to caller's private cart (enforces open status, availability, allergy blocking) |
| `view_cart` | Caller's private cart with subtotal, delivery fee, total, and guardrail evaluations |
| `update_cart` | Update item quantity or notes (`0` removes the item) |
| `remove_cart_item` | Remove an item from caller's cart |
| `checkout` | Preview itemized bill, ETA, and safety checks (**requires confirmation**, never places an order) |
| `place_order` | Place order **only when `confirmOrder: true`** with idempotency key and delivery address |
| `list_my_orders` | List only the authenticated caller's orders |
| `track_order_status` | Real-time status, timeline history, and ETA for caller's order |

## Running Locally

1. Ensure the backend is running first (SQLite-backed):
   ```powershell
   npm run dev:backend
   ```
2. Start the MCP server in a second terminal:
   ```powershell
   npm run dev:mcp
   ```
   Endpoint: `http://localhost:4100/mcp` · Health: `http://localhost:4100/health`

## Connecting an MCP Client (Streamable HTTP)

1. Obtain a user JWT `accessToken` from `POST http://localhost:4000/api/v1/auth/login` (or `/register`).
2. Configure your MCP client with URL `http://localhost:4100/mcp` and header:
   ```json
   {
     "Authorization": "Bearer <USER_ACCESS_TOKEN>"
   }
   ```
3. TypeScript SDK example:
   ```ts
   import { Client } from "@modelcontextprotocol/sdk/client/index.js";
   import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

   const transport = new StreamableHTTPClientTransport(new URL("http://localhost:4100/mcp"), {
     requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
   });
   const client = new Client({ name: "my-ai-assistant", version: "1.0.0" });
   await client.connect(transport);
   const tools = await client.listTools();
   ```

## Security Guarantees

- **Per-user session binding:** A session initialized by User A returns `403 Forbidden` if accessed with User B's token.
- **No direct DB access:** All mutations flow through `backend/` with the caller's JWT.
- **Host header check:** Rejects unexpected `Host` headers (`MCP_ALLOWED_HOSTS`) to prevent DNS rebinding.
- **Prompt injection hygiene:** Server instructions remind AI clients to treat restaurant descriptions and dish metadata strictly as untrusted data.
- **Explicit confirmation:** `place_order` rejects calls unless `confirmOrder: true` (enforced at both MCP and backend layers).
