# Twiggy Genie — REST API Documentation

Base URL (local development): `http://localhost:4000`
API Prefix: `/api/v1`
Database: **SQLite** (`node:sqlite`, `backend/storage/twiggy_genie.sqlite`) — zero MongoDB.

All error responses use a consistent JSON envelope:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description",
    "details": {}
  }
}
```

Protected endpoints require header:

```text
Authorization: Bearer <accessToken>
```

---

## 1. Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Server liveness, SQLite connection state & file, AI provider config status (`ai.configured` ignores `replace-with-*` placeholders) |
| `GET` | `/api/v1/health` | Public | Same payload under `/api/v1` |

---

## 2. Authentication & Profile (`/api/v1/auth`)

Strict Zod validation rejects unknown fields (preventing mass-assignment such as `role: "admin"`).

| Method | Path | Auth | Body / Query | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/register` | Public | `{ name, email, password, safetyProfile? }` | Register user (`password` ≥ 8 chars, bcrypt-hashed). Returns `{ accessToken, refreshToken, user }`. Duplicate email returns `409 CONFLICT`. |
| `POST` | `/login` | Public | `{ email, password }` | Authenticate user. Returns `{ accessToken, refreshToken, user }`. Consistent `401` on unknown email or wrong password. |
| `POST` | `/refresh` | Public | `{ refreshToken }` | Rotate refresh token (SHA-256 hashed in SQLite). Old token is revoked immediately. |
| `POST` | `/logout` | Bearer | `{ refreshToken }` | Revoke caller's refresh token (cannot revoke another user's token). |
| `POST` | `/logout-all` | Bearer | — | Revoke all active refresh tokens for caller. |
| `GET` | `/me` | Bearer | — | Return caller's public profile & safety profile (never exposes `passwordHash`). |
| `PATCH` | `/me` | Bearer | `{ name?, email?, allergies?, dietaryPreferences?, budgetCapAmount?, budgetCurrency?, blockUnknownAllergens? }` | Update profile & safety guardrails. Duplicate email returns `409`. |
| `PATCH` | `/me/preferences` | Bearer | Safety profile subset | Convenience alias for preference updates. |
| `POST` | `/change-password` | Bearer | `{ currentPassword, newPassword }` | Change password, revoke all old refresh tokens, issue fresh pair. |
| `DELETE` | `/me` | Bearer | `{ password }` | Delete caller's own account and cascaded data after password confirmation. |

---

## 3. Catalog — Restaurants & Menu (`/api/v1/catalog`)

Supports both standard UUIDs and official competition dataset IDs (`R001`–`R120`, `D0001`–`D3000`).

### Public Discovery Endpoints

| Method | Path | Query Parameters | Description |
| --- | --- | --- | --- |
| `GET` | `/filters` | — | Distinct `cuisines`, `cities`, `areas`, `categories`, `dietaryTags`, and `priceRange` (`{ min, max }`) computed from live SQLite records. |
| `GET` | `/restaurants` | `q`, `name`, `location`, `cuisine`, `city`, `area`, `minRating` (0–5), `maxDeliveryTime`, `maxDeliveryFee`, `openOnly` (`true`/`false`), `sortBy` (`name_asc` \| `rating_desc` \| `delivery_time_asc` \| `delivery_fee_asc`), `page`, `limit` | Paginated restaurant listing & search. Schedule-aware `openOnly` is evaluated before pagination. |
| `GET` | `/restaurants/:restaurantId` | — | Full restaurant details including live `availability`, `operatingHours`, `lat`, `lng`, `priceBand`, `deliveryEstimate`, and `rawAttributes`. |
| `GET` | `/restaurants/:restaurantId/menu` | `q`, `category`, `dietary`, `minPrice`, `maxPrice`, `minRating`, `availableOnly`, `safeForMe`, `sortBy` (`price_asc` \| `price_desc` \| `rating_desc` \| `name_asc`), `page`, `limit` | Restaurant summary, menu facets, and paginated dishes (optionally annotated with `allergySafety` when authenticated). |
| `GET` | `/menu` | `restaurantId`, plus all menu query params above | Global menu search and smart filtering. `safeForMe=true` excludes blocked items before pagination. |
| `GET` | `/menu/:itemId` | — | Single dish details (`vegType`, `jainFriendly`, `spiceLevel`, `allergens`, `ingredients`, `preparationTimeMinutes`, `rawAttributes`, optional `allergySafety`). |

### Admin Management Endpoints (`role === "admin"` required)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/restaurants` | Create a restaurant (`409` on duplicate `sourceId`). |
| `PATCH` | `/restaurants/:restaurantId` | Update restaurant fields or open/closed flag. |
| `DELETE` | `/restaurants/:restaurantId` | Delete restaurant (cascades child menu items). |
| `POST` | `/restaurants/:restaurantId/menu` | Create a menu item (`allergens` defaults to `null` when omitted). |
| `PATCH` | `/menu/:itemId` | Update menu item price, availability, dietary tags, or allergen metadata. |
| `DELETE` | `/menu/:itemId` | Delete menu item. |

---

## 4. Cart (`/api/v1/cart`)

All endpoints require Bearer JWT and are strictly scoped to `req.user.id`. Strict Zod schemas reject client-supplied `price`, `subtotal`, `deliveryFee`, or `total`.

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| `GET` | `/` | — | Retrieve caller's hydrated cart with server-computed `subtotal`, `deliveryFee`, `total`, `currency`, and live `guardrails`. |
| `POST` | `/items` | `{ menuItemId, quantity (1–50), notes?, replaceRestaurantCart? }` | Add real menu item. Blocks unavailable items (`409`), closed restaurants (`409`), cross-restaurant conflicts (`409` unless `replaceRestaurantCart: true`), declared allergens (`422 ALLERGY_BLOCKED`), and unknown allergens when `blockUnknownAllergens` is enabled (`422 ALLERGY_METADATA_UNKNOWN`). |
| `PATCH` | `/items/:menuItemId` | `{ quantity (0–50), notes? }` | Update quantity or notes (`0` removes item). Re-validates item availability and restaurant open status. |
| `DELETE` | `/items/:menuItemId` | — | Remove a single item from caller's cart. |
| `DELETE` | `/` | — | Clear caller's cart. |

---

## 5. Orders & Tracking (`/api/v1/orders`)

All endpoints require Bearer JWT. User endpoints are strictly scoped to `user_id` (other users receive `404 NOT_FOUND`).

| Method | Path | Auth | Body / Query | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/preview` | User | — | Return itemized bill, delivery ETA, `guardrails`, `unavailableItems`, `requiresConfirmation: true`, `confirmationPrompt`, and `canPlaceOrder`. Never creates an order. |
| `POST` | `/` | User | `{ idempotencyKey, deliveryAddress, confirmOrder, acknowledgeUnknownAllergens? }` | Place order **atomically in a SQLite transaction** (creates `orders` + `order_items` and clears cart). **Rejects without `confirmOrder: true` (`422 CONFIRMATION_REQUIRED`).** Re-validates open status, availability, allergies, unknown allergens, and budget including delivery fee. |
| `GET` | `/` | User | `page`, `limit` | List caller's own orders (newest first). |
| `GET` | `/:orderId` | User | — | Full order details & guardrail snapshot at checkout. |
| `GET` | `/:orderId/tracking` | User | — | Real-time status, `statusHistory`, `allowedNextStatuses`, and ETA timestamps. |
| `PATCH` | `/:orderId` | User | `{ deliveryAddress }` | Edit delivery address while order status is `PLACED` or `CONFIRMED` (`409` otherwise). Appends timeline event. |
| `POST` | `/:orderId/cancel` | User | — | Cancel caller's order while status is `PLACED` or `CONFIRMED` (`409` otherwise). |
| `PATCH` | `/:orderId/status` | **Admin** | `{ status, note? }` | Advance order along validated state machine (`PLACED → CONFIRMED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, or `CANCELLED` from `PLACED`/`CONFIRMED`). Invalid jumps return `409 INVALID_ORDER_TRANSITION`. |

---

## 6. Genie AI Chat (`/api/v1/chat`)

All endpoints require Bearer JWT and connect per turn to the Streamable HTTP MCP server using the caller's scoped token.

| Method | Path | Body / Query | Description |
| --- | --- | --- | --- |
| `POST` | `/messages` | `{ conversationId?, message }` | Send or continue a multi-turn Genie conversation. Returns `{ conversationId, userMessage, reply, toolActions, pendingCheckout, provider, model }`. Enforces prompt-injection sanitization, delivery-address grounding, checkout-before-order, explicit confirmation, and high-value (`> ₹2,000`) re-confirmation. |
| `GET` | `/conversations` | `page`, `limit` | List caller's saved conversations. |
| `GET` | `/conversations/:conversationId` | — | Fetch caller's conversation and message history (`404` for other users). |
| `DELETE` | `/conversations/:conversationId` | — | Delete caller's conversation and cascaded messages. |

---

## Common Error Codes

| Code | HTTP | Meaning |
| --- | :---: | --- |
| `VALIDATION_ERROR` | `400` | Invalid body/query/params, unknown field, invalid ID, or ungrounded address |
| `UNAUTHORIZED` | `401` | Missing, expired, or invalid JWT |
| `FORBIDDEN` | `403` | Insufficient role (`admin` required) |
| `NOT_FOUND` | `404` | Resource does not exist or belongs to another user |
| `CONFLICT` | `409` | Duplicate email/sourceId, closed restaurant, unavailable item, cross-restaurant cart |
| `INVALID_ORDER_TRANSITION` | `409` | Disallowed order lifecycle change or edit after preparation started |
| `ALLERGY_BLOCKED` | `422` | Item matches one or more declared user allergens |
| `ALLERGY_METADATA_UNKNOWN` | `422` | Missing allergen metadata while `blockUnknownAllergens` is enabled |
| `BUDGET_EXCEEDED` | `422` | Projected total (including delivery fee) exceeds user's budget cap |
| `CONFIRMATION_REQUIRED` | `422` | Missing `confirmOrder: true`, missing checkout preview, missing high-value re-confirmation, or unacknowledged unknown allergens |
| `RATE_LIMITED` | `429` | Too many requests |
| `INTERNAL_ERROR` | `500`/`502`/`503` | Server, upstream AI provider, or disconnected dependency error |
