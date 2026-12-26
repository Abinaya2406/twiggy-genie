# Twiggy Commerce Backend (`backend/`)

Node.js + Express + TypeScript + SQLite (built-in `node:sqlite`) backend.

## Directory Layout

- `src/config/` — Environment validation, SQLite database connection (`PRAGMA foreign_keys = ON`, WAL mode, transactions), logger.
- `src/models/` — SQLite schema initialization (`schema.ts`) and typed repository modules for users, refresh tokens, restaurants, menu items, carts, orders, and guardrail events.
- `src/middleware/` — JWT authentication, RBAC (`user` / `admin`), rate limiting, error handling, request validation.
- `src/modules/` — Feature modules:
  - `auth/` — Registration, login, refresh, logout, profile & dietary/allergy/budget preferences.
  - `catalog/` — Restaurant & menu search and smart filtering (mapped to real dataset fields).
  - `cart/` — User-isolated shopping cart CRUD and server-side totals.
  - `orders/` — Order placement, allergy/budget guardrail checks, idempotency, tracking & status history.
  - `chat/` — Genie multi-turn conversation persistence & configurable LLM orchestration with MCP/tool calling.
  - `admin/` — Protected admin catalog, order operations, user oversight, and guardrail audit metrics.
- `src/services/` — LLM provider adapter interface, deterministic allergy & budget guardrail engine, dataset importer.
- `src/scripts/` — Explicit dataset inspection/import and admin seed CLI scripts.
- `src/app.ts` & `src/server.ts` — Express app composition and server entrypoint.
- `tests/` — Vitest unit & integration tests.

