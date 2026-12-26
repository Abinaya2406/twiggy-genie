# Twiggy Genie — Testing & Evaluation Guide

All automated tests run against real **SQLite** (`:memory:` instances isolated per test suite), real Express routes, real `@modelcontextprotocol/sdk` **Streamable HTTP** clients, and the official India AI Open Round 2 dataset (`data/twiggy_genie_v1/`). **Zero MongoDB. Zero mocked database layers.**

---

## Commands

Run from the repository root:

```powershell
# TypeScript builds across all workspaces
npm run build:shared
npm run build:backend
npm run build:mcp
npm run build:frontend

# Test suites
npm run test --workspace=backend
npm run test --workspace=mcp-server
npm run test --workspace=frontend

# Run everything
npm run test
```

> **Note:** Build `shared/` before `backend/`, `mcp-server/`, and `frontend/`. Build `backend/` and `mcp-server/` before running `mcp-server` or `backend` Genie/E2E integration tests because those tests import compiled server apps directly.

---

## Test Suites Overview

### Backend (`backend/tests/` — 12 files)

| File | Scope |
| --- | --- |
| `guardrails.test.ts` | Deterministic allergy (`SAFE` / `UNKNOWN_WARNING` / `BLOCKED`) and budget (`NO_LIMIT_SET` / `WITHIN_BUDGET` / `APPROACHING_LIMIT` / `EXCEEDED`) engine |
| `time.test.ts` | Restaurant open/closed schedules (including overnight `18:00-02:00`), timezones, delivery ETA math |
| `order-state.test.ts` | Order lifecycle state machine transitions & terminal-state protection |
| `jwt.test.ts` | Access/refresh token signing, verification, token-type enforcement, SHA-256 hashing |
| `dataset-mapper.test.ts` | Explicit dataset mapper validation and `null` preservation for unknown allergen data |
| `app.health.test.ts` | `GET /health` (connected & degraded), `404` envelope, `503` when DB disconnected |
| `auth.test.ts` | Register/login normalization, bcrypt verification, case-insensitive duplicate rejection, mass-assignment block, refresh rotation, logout/logout-all, password change revocation, self-delete isolation |
| `catalog.test.ts` | Empty DB responses, restaurant search/location/cuisine/rating/openOnly/sort/pagination, menu retrieval + category/dietary/price/`safeForMe` pagination, strict validation, admin RBAC & cascade delete |
| `cart-order.test.ts` | Official dataset cart CRUD (`R001`, `D0001`, `D0002`, `D0026`), total math, cross-restaurant guard, price/total tamper rejection, explicit confirmation gate, live DB price & availability checks, atomic SQLite order persistence, cross-user isolation, full status tracking |
| `sqlite.integration.test.ts` | End-to-end SQLite auth, guardrail audit logging (`guardrail_events`), idempotency, and admin RBAC |
| `genie-chat.test.ts` | Gemini schema sanitization & response parsing, confirmation phrase guard, 7-turn Genie → real Streamable HTTP MCP → SQLite flow, cross-user conversation isolation, graceful LLM error handling |
| `e2e-scenarios.test.ts` | **16 end-to-end evaluation scenarios** loaded with the **full official dataset (120 restaurants, 3,000 dishes)** covering `intents.json` constraints, all allergen blocks (`peanut`, `shellfish`, `egg`, `soy`, `tree_nut`, `dairy`, `gluten`), ambiguous clarifying prompts, high-value (`> ₹2,000`) re-confirmation, prompt-injection stripping (`R023`, `R058`, `R118`) + `221B Baker Street` address-hijack blocking, closed restaurants, budget with delivery fee, order editing & cancellation via MCP, and cross-user isolation |

### MCP Server (`mcp-server/tests/` — 1 file)

| File | Scope |
| --- | --- |
| `mcp-server.test.ts` | Real `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` verifying `/health`, `401` unauth rejection, `403` cross-user session hijack rejection, all **17** registered tools, allergy/budget/confirmation enforcement, Alice vs Bob isolation, Zod validation error handling, and `DELETE /mcp` cleanup |

### Frontend (`frontend/tests/` — 3 files)

| File | Scope |
| --- | --- |
| `safety-ui.test.tsx` | `AllergySafetyBadge` (`Allergen info unknown`, `BLOCKED`, `SAFE`), `VegBadge`, and `GuardrailPanel` budget bar |
| `checkout.test.tsx` | Login validation and explicit confirmation checkbox gating **Confirm & Place Order** (`confirmOrder: true`) |
| `genie-chat.test.tsx` | Unauthenticated sign-in prompt, sending messages, safety profile display, and MCP tool action badges |

---

## Dataset Inspection & Verification Commands

```powershell
# Inspect raw dataset schema inside data/
npm run inspect:dataset --workspace=backend

# Dry-run & import official twiggy_genie_v1 JSON files into SQLite
node backend/dist/scripts/import-twiggy-v1.js --dry-run
npm run import:twiggy-v1 --workspace=backend
```

## Live LLM Verification Note

Automated tests use a deterministic `ScriptedLlmProvider` plugged into the replaceable `LlmProvider` interface so tests run offline without external API charges or flaky network calls. To test live Gemini generation end-to-end, set a real `LLM_API_KEY` in `.env`, start all 3 servers, and send prompts in the **Genie AI** page (`/genie`).
