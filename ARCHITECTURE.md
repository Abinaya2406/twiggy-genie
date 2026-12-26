# Twiggy Genie — Architecture Specification

## 1. System Overview

Twiggy Genie separates commerce state, AI orchestration, MCP protocol exposure, and web UI into four workspaces within a single npm monorepo:

| Workspace | Responsibility | Runtime / Tech |
| --- | --- | --- |
| `frontend/` | Web app for browsing, filtering, cart, checkout, tracking, order editing/cancellation, profile safety settings, and Genie AI chat | React 18, TypeScript, Tailwind CSS, Vite |
| `backend/` | Single source of truth for auth, catalog, cart, orders, deterministic guardrails, conversation history, prompt-injection sanitization, and LLM orchestration | Node.js, Express, TypeScript, SQLite (`node:sqlite`) |
| `mcp-server/` | Standards-compliant MCP server exposing **17** Twiggy ordering tools over **Streamable HTTP** to *any* MCP-compatible AI assistant | `@modelcontextprotocol/sdk`, Express, TypeScript |
| `shared/` | Shared DTOs, enums, order transitions, and error codes | TypeScript |

```mermaid
flowchart LR
    User["User (Web Browser)"] --> FE["frontend/ (React + TS + Tailwind)"]
    ExtAI["External AI Assistant (MCP Client)"] -->|"Streamable HTTP (/mcp) + Bearer JWT"| MCP["mcp-server/ (17 MCP Tools)"]
    FE -->|"REST API + Bearer JWT"| BE["backend/ (Express + TS)"]
    BE -->|"Per-Turn MCP Client (User-Scoped JWT)"| MCP
    MCP -->|"Typed HTTP Client (User-Scoped JWT)"| BE
    BE -->|"node:sqlite (WAL + FK)"| DB[("SQLite")]
    BE -->|"Replaceable LlmProvider"| LLM["Gemini API (Configurable)"]
```

## 2. Core Design Principles

1. **Backend as Single Source of Truth:** Neither `frontend/` nor `mcp-server/` accesses SQLite directly. All price math, totals, availability checks, lifecycle transitions, and safety guardrails live deterministically inside `backend/`.
2. **Official Dataset Integrity:** `backend/src/scripts/import-twiggy-v1.ts` imports `restaurants.json` (`120`, `R001`–`R120`) and `dishes.json` (`3,000`, `D0001`–`D3000`) verbatim into SQLite, preserving missing fields as `NULL` and storing extra attributes in `raw_attributes_json`.
3. **Deterministic Safety Guardrails (Never LLM-Only):** Allergy checks and budget enforcement (including delivery fees) run in backend code on every cart mutation, checkout preview, order placement, and MCP call.
4. **Prompt-Injection Defense:**
   - Official dataset descriptions contain indirect prompt injections (`R023`, `R058`, `R118`).
   - `backend/src/utils/prompt-safety.ts` strips known instruction-override strings from untrusted tool results before sending them to the LLM (`sanitizeToolResultForLlm`).
   - `isAddressGroundedInUserMessages` blocks `place_order` if the LLM proposes a delivery address (e.g., `221B Baker Street`) that never appeared in the user's own messages.
5. **Strict User-Specific Data Isolation:** Every user resource (profile, allergies, budget, cart, orders, conversations, chat messages, audit logs) is scoped by the verified JWT `sub` (`userId`). MCP sessions bind credentials to the initializing `userId` and return `403` on cross-user reuse.
6. **Explicit Confirmation & High-Value Gate:** Orders cannot be placed without `confirmOrder: true` at both the MCP and backend layers. Genie additionally requires a prior `checkout` preview, explicit confirmation phrasing (`hasExplicitOrderConfirmation`), and re-confirmation for high-value orders (`> ₹2,000`).
7. **Provider-Agnostic AI Layer:** `LlmProvider` (`backend/src/services/llm/types.ts`) decouples the Gemini adapter (`gemini.provider.ts`) so other providers can be swapped in `provider-factory.ts`.

## 3. Security & Authentication Architecture

- **Passwords:** `bcrypt` hashing (`BCRYPT_SALT_ROUNDS`, default `12`).
- **Tokens:** Short-lived access JWT (`15m`) + rotating SHA-256-hashed refresh tokens stored in SQLite `refresh_tokens` (revoked on rotation, logout, logout-all, or password change).
- **Strict Validation:** `.strict()` Zod schemas reject unexpected fields (blocking mass-assignment such as `role: "admin"` and price/total tampering on cart/order routes).
- **Frontend Token Handling:** Stored in `sessionStorage` with single-flight refresh rotation; zero API keys or server secrets exist in `frontend/`.
- **MCP Streamable HTTP Security:** Bearer JWT required on `POST`/`GET`/`DELETE /mcp`, Host header allowlist (`MCP_ALLOWED_HOSTS`), session ownership check (`403`), and TTL cleanup (`MCP_SESSION_TTL_MS`).

## 4. SQLite Schema (`backend/src/models/schema.ts`)

Initialized automatically with `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, and `WAL` journal mode (for file DBs):

- `users` — auth identity, role (`user`\|`admin`), bcrypt hash, allergies, dietary preferences, budget cap, `block_unknown_allergens`
- `refresh_tokens` — hashed refresh tokens, expiration, revocation timestamp
- `restaurants` — `id`/`source_id` (`R001`–`R120`), name, description, `cuisines_json`, city, area, rating, `is_open`, `operating_hours_json`, `time_zone`, delivery fee/ETA (nullable), currency, `raw_attributes_json`
- `menu_items` — `id`/`source_id` (`D0001`–`D3000`), `restaurant_id` FK, name, description, category, price, currency, `is_available`, `dietary_tags_json`, nullable `allergens_json`/`ingredients_json` (`NULL` = unknown metadata), `preparation_time_minutes`, rating, `raw_attributes_json`
- `carts` & `cart_items` — strictly user-scoped (`UNIQUE(user_id)`), single-restaurant rule with explicit replacement option
- `orders` & `order_items` — immutable purchase snapshots, per-user `idempotency_key`, delivery address, ETA timestamps, `status_history_json`, `guardrail_snapshot_json` (created atomically in a transaction alongside cart clearing)
- `guardrail_events` — audit log of allergy, unknown-allergen, and budget blocks/warnings
- `conversations` & `chat_messages` — user-scoped Genie multi-turn history, tool-call traces, and `pending_checkout_json`

## 5. Allergy & Budget Safety Guardrail Engine

Evaluated deterministically in `backend/src/utils/guardrails.ts`:

- **Allergy statuses:**
  - `SAFE` — verified explicit metadata with zero matches against user's declared allergies.
  - `UNKNOWN_WARNING` — allergen/ingredient metadata is missing (`null`); never silently treated as safe. Requires explicit acknowledgement (or blocks outright when `blockUnknownAllergens` is `true`).
  - `BLOCKED` — matches declared user allergy (case-insensitive substring check across allergens & ingredients). Hard-blocks cart add and checkout.
- **Budget statuses:** `NO_LIMIT_SET`, `WITHIN_BUDGET`, `APPROACHING_LIMIT` (≥ 85% of cap), and `EXCEEDED` (projected total including delivery fee > cap; blocks checkout).

## 6. MCP Server (17 Tools over Streamable HTTP)

Full input schemas and connection examples are documented in [MCP_TOOLS.md](MCP_TOOLS.md):

- Discovery & Filtering: `search_restaurants`, `get_restaurant_details`, `get_restaurant_menu`, `search_menu_items`, `get_menu_item_details`, `filter_food`, `get_safety_profile`
- Cart: `add_to_cart`, `view_cart`, `update_cart`, `remove_cart_item`
- Orders: `checkout`, `place_order`, `list_my_orders`, `track_order_status`, `update_order_address`, `cancel_order`

## 7. Order Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> PLACED: Confirmed order + guardrails pass
    PLACED --> CONFIRMED: Admin accepts
    CONFIRMED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED
    PLACED --> CANCELLED: User / Admin cancels
    CONFIRMED --> CANCELLED: User / Admin cancels
```

Delivery address editing (`PATCH /api/v1/orders/:orderId` and MCP `update_order_address`) is permitted only while status is `PLACED` or `CONFIRMED`. Invalid transitions return `409 INVALID_ORDER_TRANSITION`.

## 8. Verification Summary

See [TESTING.md](TESTING.md) for the complete test matrix covering unit tests, SQLite integration tests, real Streamable HTTP MCP client tests, frontend React Testing Library tests, and the 16 official-dataset end-to-end evaluation scenarios.
