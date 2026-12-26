# Twiggy Genie: Order Food from Any AI Assistant, Over MCP

**India AI Open Round 2 Project**

Twiggy Genie is a full-stack food commerce platform paired with a **Streamable HTTP MCP server** (`@modelcontextprotocol/sdk`) and **Genie**, a multi-turn AI ordering assistant—built on **SQLite** with strict user data isolation, deterministic allergy & budget guardrails, prompt-injection defense, and explicit order confirmation.

---

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, security model, SQLite schema, MCP design, and guardrails
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Complete REST API reference (`/api/v1/*`)
- [MCP_TOOLS.md](MCP_TOOLS.md) — All 17 Streamable HTTP MCP tools and external client connection guide
- [TESTING.md](TESTING.md) — Automated test suites, 16 official-dataset E2E evaluation scenarios, and commands
- [DEPLOYMENT.md](DEPLOYMENT.md) — Local production build, env vars, cloud topology, and pre-submission checklist

---

## Project Structure

```text
INDIA-AI-OPEN-PROJECT/
├── frontend/          # React 18 + TypeScript + Tailwind CSS (Vite) + Genie AI Chat
├── backend/           # Express + TypeScript + SQLite (node:sqlite) + JWT Auth + Gemini LLM Agent
├── mcp-server/        # Official TypeScript MCP SDK server using Streamable HTTP (17 tools)
├── shared/            # Shared TypeScript types, enums, constants, and error codes
├── data/              # Official competition dataset (twiggy_genie_v1; raw files gitignored)
├── .env.example       # Environment variable template (placeholders only)
├── .gitignore         # Excludes .env, raw datasets, SQLite files, builds, and logs
├── package.json       # Root npm workspaces configuration
└── tsconfig.base.json # Base TypeScript compiler options
```

---

## Official Competition Dataset (`twiggy_genie_v1`)

Imported cleanly into `backend/storage/twiggy_genie.sqlite` (**zero fake records**):
- **120 restaurants** (`R001`–`R120`; `111` open, `9` closed) across `Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`
- **3,000 dishes** (`D0001`–`D3000`; `25` per restaurant; `₹92`–`₹706`) with `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `prep_minutes`, and `rating`
- **40 evaluation intents** preserved in `data/twiggy_genie_v1/intents.json`
- Prompt-injection strings detected inside `R023`, `R058`, and `R118` descriptions are neutralized before reaching the LLM, and delivery addresses are strictly grounded against user messages.

---

## Prerequisites

- **Node.js:** `>= 22.5` recommended (verified on `v24.21.0`) — includes built-in `node:sqlite` (`DatabaseSync`)
- **npm:** `>= 10` (verified on `11.19.0`)
- **No external database server required** (SQLite only — zero MongoDB)
- **Gemini API Key:** Required only for live Genie AI LLM calls (`LLM_API_KEY` in `.env`)

---

## Quick Start (Exact Local Commands)

```powershell
# 1. Install workspace dependencies
npm install

# 2. Create local .env from template (never commit .env)
Copy-Item .env.example .env
# Edit .env and set strong JWT_ACCESS_SECRET, JWT_REFRESH_SECRET (>= 32 chars),
# and a valid LLM_API_KEY (Gemini) for live Genie chat.

# 3. Build shared types first, then backend, mcp-server, and frontend
npm run build:shared
npm run build:backend
npm run build:mcp
npm run build:frontend

# 4. Import the official competition dataset into SQLite (idempotent)
node backend/dist/scripts/import-twiggy-v1.js

# 5. Start all 3 services in separate terminals
npm run dev:backend    # http://localhost:4000
npm run dev:mcp        # http://localhost:4100/mcp
npm run dev:frontend   # http://localhost:5173
```

---

## Verification & Test Commands

```powershell
npm run typecheck
npm run test --workspace=backend
npm run test --workspace=mcp-server
npm run test --workspace=frontend
```

---

## Feature Checklist & Scope Notes

- [x] **Twiggy Commerce Backend** (`backend/`, SQLite `node:sqlite`, strict Zod validation, consistent JSON errors)
- [x] **Secure Authentication & Profile** (bcrypt, JWT access + rotating SHA-256 refresh tokens, logout/logout-all, password change, self-delete, RBAC)
- [x] **Official Dataset Import** (`120` restaurants, `3,000` dishes, exact IDs `R001`/`D0001` preserved, zero fabrication)
- [x] **Restaurant & Menu Search + Smart Filters** (name, food, city, cuisine, veg/egg/nonveg/jain, price/budget, rating, open-only, `safeForMe` pagination)
- [x] **Cart & Order Management** (user-isolated, server-computed totals, explicit `confirmOrder: true`, idempotency, order tracking, address editing & cancellation while `PLACED`/`CONFIRMED`, admin status updates)
- [x] **Streamable HTTP MCP Server** (`mcp-server/`, official `@modelcontextprotocol/sdk`, 17 tools, per-user session binding, Host check, TTL cleanup)
- [x] **Genie AI Chatbot** (replaceable `LlmProvider` with Gemini adapter, SQLite multi-turn history, real MCP bridge, prompt-injection stripping, address grounding, high-value `> ₹2,000` re-confirmation)
- [x] **Responsive React + Tailwind Frontend** (`frontend/`, Home, Login/Register, Restaurants/Dishes Discovery, Restaurant Detail, Cart, Checkout, Orders & Tracking + Edit/Cancel, Profile, Genie AI Chat)
- [ ] **Admin Dashboard UI:** Role-gated admin REST endpoints exist (`POST`/`PATCH`/`DELETE` catalog, `PATCH /orders/:orderId/status`), but a dedicated web Admin Dashboard page is not built in `frontend/`.
- [ ] **Live Gemini API Verification:** Adapter & schema sanitization are unit-tested; live Gemini API generation requires you to supply a real `LLM_API_KEY` in `.env`.
- [ ] **Public Cloud Deployment:** Not yet deployed; see [DEPLOYMENT.md](DEPLOYMENT.md).

## 🚀 Deployment

**Backend:** https://india-ai-open-project-jq96.onrender.com

**Health Check:** https://india-ai-open-project-jq96.onrender.com/health

**Hosting:** Render (Free Tier)

**Environment:** Production

**Database:** SQLite

**Status:** Backend successfully deployed and health check verified.

### Deployment Configuration
- Node.js
- Express.js
- SQLite
- JWT Authentication
