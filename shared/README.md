# Shared Package (`@twiggy-genie/shared`)

Holds cross-workspace TypeScript contracts shared by `frontend/`, `backend/`, and `mcp-server/`:

- `src/types/` — Domain interfaces (added **after** inspecting the real competition dataset; do not invent dataset fields).
- `src/contracts/` — API request/response DTOs and MCP tool input/output schemas.
- `src/constants/` — Shared enums, roles, order lifecycle states, and error codes.
- `src/validation/` — Runtime validation schemas (e.g., Zod) shared between API and MCP boundaries.
- `src/index.ts` — Barrel export once types are defined.

