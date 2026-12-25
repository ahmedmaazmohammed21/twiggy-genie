# Twiggy Genie — Architecture

## 1. High-Level System Diagram

```text
┌────────────────────────────────────────────────────────────────────┐
│                    React + TypeScript + Vite SPA                   │
│  Home · Discovery · Genie Chat · Cart Drawer · Profile · Orders    │
│  In-memory Bearer JWT  ·  Read-only catalog fallback if unconfig.  │
└────────────────────────────────┬───────────────────────────────────┘
                                 │ HTTPS + JSON (Authorization: Bearer JWT)
                                 ▼
┌────────────────────────────────────────────────────────────────────┐
│                   FastAPI Backend (backend/main.py)                │
│  ┌──────────────────────┐  ┌────────────────────────────────────┐  │
│  │ REST API (/api/*)    │  │ Remote MCP Server (/mcp)           │  │
│  │ • /api/eval/token    │  │ Streamable HTTP (stateless JSON)   │  │
│  │ • /api/auth/*        │  │ BearerAuthMCPApp ASGI middleware   │  │
│  │ • /api/profile       │  │ Exactly 8 tools (scoped user ctx)  │  │
│  │ • /api/restaurants   │  └─────────────────┬──────────────────┘  │
│  │ • /api/menu          │                    │                     │
│  │ • /api/cart/*        │                    │                     │
│  │ • /api/orders/*      │                    │                     │
│  │ • /api/chat*         │                    │                     │
│  └──────────┬───────────┘                    │                     │
│             │         ┌──────────────────────┘                     │
│             ▼         ▼                                            │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │           Shared Domain & Safety Service Layer               │  │
│  │           (backend/services.py + backend/agent.py)           │  │
│  │  • Closed-kitchen blocking      • Allergen hard-stop         │  │
│  │  • Diet & Jain enforcement      • Prompt-injection sanitizer │  │
│  │  • Single-use confirmation_id   • >₹2,000 double confirm     │  │
│  │  • Haversine distance & ETA     • Atomic bill calculation    │  │
│  └────────────────────────────┬─────────────────────────────────┘  │
└───────────────────────────────┼────────────────────────────────────┘
                                │ SQLAlchemy 2 ORM (parameterized)
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│              SQLite (local dev) / PostgreSQL (production)          │
│  users · restaurants · dishes · intents · cart_items · orders ·    │
│  order_items · order_confirmations · chat_turns                    │
└────────────────────────────────────────────────────────────────────┘
```

## 2. Preserved Official Dataset

Both `src/data/` and `backend/data/` contain byte-for-byte copies of the official competition JSON files:
- `restaurants.json` — 120 restaurants (`R001`–`R120`; 111 open, 9 closed).
- `dishes.json` — 3,000 dishes (`D0001`–`D3000`; 25 per restaurant; `veg`, `egg`, `nonveg`, `jain_friendly`, `allergens`, `spice_level`, `prep_minutes`, `price`, `rating`).
- `intents.json` — 40 official evaluation intents (`1`–`40`).

`backend/seed.py` is idempotent and inserts all records with their original IDs and fields intact.

## 3. Authentication & Strict User Isolation

- **Password Hashing:** Argon2 via `pwdlib[argon2]`.
- **Tokens:** Signed JWT (`HS256` by default) containing `sub` (user UUID), `iat`, `exp`, and `eval` flag.
- **Evaluator Contract:** `POST /api/eval/token` accepts `{diet, allergens, city, budget}` without extra auth, provisions a fresh isolated `User` record, and returns `{token}`.
- **Isolation:** Every cart query, order confirmation, order lookup/track/cancel, and chat turn filters strictly by `current_user.id` extracted from the verified Bearer JWT. Cross-user access returns `404` or `403`.
- **Frontend Security:** The SPA stores the JWT in React memory only (never `localStorage`), avoiding persistent token theft via XSS.

## 4. Two-Step Safe Ordering Flow

1. User adds items via REST (`POST /api/cart/items`), MCP (`add_to_cart`), or Genie chat.
2. `services.add_to_cart()` verifies:
   - Dish exists and parent restaurant `is_open == True`.
   - Dish satisfies user `diet` (`veg`, `jain`, `eggetarian`, `nonveg`).
   - Dish contains **zero** user allergens.
3. User calls `preview_order` (`POST /api/orders/preview` or MCP tool). Server computes authoritative bill (subtotal, free delivery ≥₹499 else ₹39, ₹8 platform fee, 5% GST) and creates a single-use `OrderConfirmation` valid for 10 minutes with a SHA-256 `cart_fingerprint`.
4. User explicitly confirms using `confirmation_id` via `place_order` (`POST /api/orders` or MCP tool). Server verifies:
   - Confirmation exists, belongs to `current_user`, is unused, and is unexpired.
   - `cart_fingerprint` still matches the live cart (tamper/change protection).
   - Live safety checks pass (open kitchens, allergens, diet).
   - If `total_inr > 2000`, `confirm_high_value=True` is explicitly required.
5. Order is inserted atomically, confirmation is marked used, and cart is cleared.
6. Order lifecycle: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` before delivery).

## 5. Remote MCP Server (`/mcp`)

- Built with `FastMCP` (`mcp>=1.9.0,<2.0.0`), `stateless_http=True`, `json_response=True`, `streamable_http_path="/"`.
- Wrapped in `BearerAuthMCPApp` ASGI middleware that validates `Authorization: Bearer <token>` on every request, loads the user from the database, and binds `user_id` into an async-safe `contextvars.ContextVar` for the duration of the request.
- `_MCPTrailingSlashNormalizer` rewrites exact `/mcp` requests to `/mcp/` so POST clients never receive a 307 redirect.
- Exposes **exact 8 tools**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## 6. Prompt-Injection Defense

Eight restaurants in the official dataset contain instruction-like strings in `description`. Three layers protect users and the model:
1. Original dataset values remain untouched for auditability.
2. Frontend renders all restaurant descriptions strictly as escaped plain text (never `dangerouslySetInnerHTML`).
3. `services.detect_prompt_injection()` and `services.sanitize_untrusted_description()` flag and strip instruction-like phrases from tool outputs returned to `/mcp` clients and the AI agent, and system prompts explicitly treat restaurant descriptions as untrusted data.

## 7. Bill & Distance Calculation

- **Distance:** Haversine great-circle distance between user coordinates (or city center fallback) and restaurant `(lat, lng)`.
- **ETA:** `travel_minutes` (assuming 22 km/h urban courier speed + 4 min pickup buffer) + max dish `prep_minutes` (min 20 min total).
- **Bill:** `delivery_fee = 0 if subtotal >= 499 else 39`; `platform_fee = 8`; `gst = round(subtotal * 0.05)`.
