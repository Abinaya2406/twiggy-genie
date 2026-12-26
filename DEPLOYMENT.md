# Twiggy Genie — Deployment Guide

> **Deployment Status:** Not yet deployed to a public cloud host. This guide documents exact steps to run locally and deploy all three services (`backend/`, `mcp-server/`, `frontend/`) cleanly.

---

## Architecture & Runtime Requirements

- **Node.js:** `>= 22.5` recommended (verified locally on **`v24.21.0`**) so built-in `node:sqlite` (`DatabaseSync`) is available with zero native compilation.
- **Persistent Disk:** Required for the SQLite database file (`SQLITE_DB_PATH`, e.g., `/data/twiggy_genie.sqlite`) on the backend host.
- **External API Key:** Valid Gemini API key (or another adapter registered in `backend/src/services/llm/provider-factory.ts`) set as `LLM_API_KEY` **on the backend only**. Never expose `LLM_API_KEY` or JWT secrets to the frontend.

---

## 1. Local Production Build & Start

```powershell
# 1. Install dependencies (from repo root)
npm install

# 2. Configure environment variables (never commit .env)
Copy-Item .env.example .env
# Edit .env with strong random JWT_ACCESS_SECRET & JWT_REFRESH_SECRET (>= 32 chars)
# and your real LLM_API_KEY (Gemini).

# 3. Build all workspaces (shared must build first)
npm run build:shared
npm run build:backend
npm run build:mcp
npm run build:frontend

# 4. Import the official competition dataset into SQLite
node backend/dist/scripts/import-twiggy-v1.js

# 5. Start services (3 separate terminals)
npm run start --workspace=backend     # http://localhost:4000
npm run start --workspace=mcp-server  # http://localhost:4100/mcp
npm run preview --workspace=frontend  # http://localhost:4173
```

---

## 2. Production Environment Variables

### Backend (`backend/`)

| Variable | Required | Example / Notes |
| --- | :---: | --- |
| `NODE_ENV` | Yes | `production` (enforces strong JWT secrets ≥ 32 chars) |
| `BACKEND_HOST` | Yes | `0.0.0.0` |
| `BACKEND_PORT` | Yes | `4000` (or host-assigned `$PORT`) |
| `SQLITE_DB_PATH` | Yes | Persistent volume path, e.g., `/var/data/twiggy_genie.sqlite` |
| `FRONTEND_ORIGIN` | Yes | Exact HTTPS origin of deployed frontend (e.g., `https://twiggy-genie.example.com`) |
| `MCP_ALLOWED_ORIGIN` | Yes | Exact HTTPS origin of deployed MCP server |
| `MCP_SERVER_URL` | Yes | Full Streamable HTTP endpoint (`https://mcp.example.com/mcp`) |
| `JWT_ACCESS_SECRET` | Yes | Strong random string (≥ 32 chars) |
| `JWT_REFRESH_SECRET` | Yes | Separate strong random string (≥ 32 chars) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Yes | Must match MCP server settings |
| `LLM_PROVIDER` | Yes | `gemini` (replaceable via `provider-factory.ts`) |
| `LLM_API_KEY` | Yes | Real Gemini API key (backend secret only) |
| `LLM_MODEL` | No | Default: `gemini-2.5-flash` |

### MCP Server (`mcp-server/`)

| Variable | Required | Example / Notes |
| --- | :---: | --- |
| `NODE_ENV` | Yes | `production` |
| `MCP_HOST` | Yes | `0.0.0.0` |
| `MCP_PORT` | Yes | `4100` (or host-assigned `$PORT`) |
| `MCP_ENDPOINT_PATH` | Yes | `/mcp` |
| `TWIGGY_BACKEND_URL` | Yes | Public or private HTTPS URL of deployed backend |
| `MCP_ALLOWED_HOSTS` | Yes | Comma-separated allowed hostnames (e.g., `mcp.example.com,localhost`) |
| `FRONTEND_ORIGIN` | Yes | Exact HTTPS frontend origin for CORS |
| `JWT_ACCESS_SECRET` | Yes | **Must match backend** |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Yes | **Must match backend** |
| `MCP_SESSION_TTL_MS` | No | Default `1800000` (30 min) |

### Frontend (`frontend/`)

Only public build-time variables prefixed with `VITE_`:

| Variable | Example |
| --- | --- |
| `VITE_API_BASE_URL` | `https://api.twiggy-genie.example.com/api/v1` |
| `VITE_MCP_SERVER_PUBLIC_URL` | `https://mcp.twiggy-genie.example.com/mcp` |
| `VITE_APP_NAME` | `Twiggy Genie` |

---

## 3. Recommended Cloud Topology

- **Backend (`backend/`):** Deploy as a single Node.js 22+/24 web service (e.g., Render, Railway, Fly.io, or VM) with a **persistent disk** mounted for `twiggy_genie.sqlite` (`SQLITE_DB_PATH`). Run `node backend/dist/scripts/import-twiggy-v1.js` once on deploy (idempotent). Note: SQLite is single-writer; keep one backend replica per DB file.
- **MCP Server (`mcp-server/`):** Deploy as a stateless-DB Node.js 22+/24 web service pointing `TWIGGY_BACKEND_URL` to the backend. Use sticky sessions or a single replica because stateful `StreamableHTTPServerTransport` sessions live in memory.
- **Frontend (`frontend/`):** Build static files (`npm run build:frontend`) and host `frontend/dist/` on Vercel, Netlify, or Cloudflare Pages with SPA fallback routing (`/* → /index.html`).

---

## 4. Pre-Submission Security Checklist

- [ ] `.env` is ignored by Git (`git check-ignore -v .env`) and never committed.
- [ ] `.env.example` contains placeholders only — no real keys or passwords.
- [ ] Raw datasets (`data/*`) and SQLite files (`storage/`, `*.sqlite*`) are excluded from Git.
- [ ] `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are freshly generated (≥ 32 random bytes) in production.
- [ ] Frontend bundle contains zero secrets or LLM keys.
- [ ] HTTPS enabled on all three public endpoints in production.
- [ ] Backend `/health` returns `{"status":"ok","database":{"engine":"sqlite","state":"connected"}}`.
- [ ] MCP `/health` returns `{"status":"ok","transport":"streamable-http"}`.
