# Twiggy Genie Frontend (`frontend/`)

Planned React.js + TypeScript + Tailwind CSS web application (Vite).

> **Note:** No existing frontend files were found in the repository during Stage 1 inspection. This folder was created as the dedicated frontend workspace. If you have an existing frontend to migrate/analyze, place or share it here before Stage 2 begins so we can inspect it without overwriting anything.

## Planned Directory Layout

- `src/app/` — App shell, routing, auth context, theme/layout providers.
- `src/components/` — Reusable UI primitives and shared layout components.
- `src/features/auth/` — Login, register, session refresh, protected routes.
- `src/features/catalog/` — Restaurant & menu search, smart filter bar, item details with safety badges.
- `src/features/cart/` — Shopping cart drawer/page, quantity controls, budget guardrail meter.
- `src/features/orders/` — Checkout confirmation (with allergen/budget guardrail summary) and live order tracking.
- `src/features/genie/` — Multi-turn Genie AI chatbot UI with structured result cards and tool/action confirmations.
- `src/features/profile/` — User allergy list, dietary preferences, budget cap, and delivery info.
- `src/features/admin/` — Role-gated admin dashboard (catalog management, order status console, analytics, guardrail events).
- `src/services/` — Typed API client with JWT handling and error normalization.
- `tests/` — Vitest + React Testing Library specs.

