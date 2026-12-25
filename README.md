# Twiggy Genie — Full-Stack AI Food Ordering Platform

Twiggy Genie is a full-stack food delivery platform and multi-turn AI ordering agent built on the official competition dataset (**120 restaurants** `R001`–`R120`, **3,000 dishes** `D0001`–`D3000`, and **40 customer intents** `1`–`40`).

## Features Implemented

- **React + TypeScript + Vite Frontend (`src/`):** Home, Genie AI Assistant, Restaurants & Menu Discovery (city, cuisine, price band, max price ₹, spice level 0–5, prep time, diet type, Jain-friendly, independent allergen exclusions), Persistent Cart Drawer with **two-step server-confirmed checkout** (`preview_order` → `confirmation_id` → `place_order`), Profile & Account Auth (Sign Up / Sign In / Logout, dietary preference, allergens, default budget), and Order Tracking (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + `CANCELLED`).
- **Python FastAPI Backend (`backend/`):**
  - SQLAlchemy 2 ORM supporting **SQLite** locally and **PostgreSQL** via `DATABASE_URL` in production.
  - **Argon2** password hashing (`pwdlib`) and **HS256 JWT** Bearer authentication (`PyJWT`).
  - Strict user isolation across cart, confirmations, orders, and chat history.
  - Exact competition evaluator endpoint **`POST /api/eval/token`** (accepts `{"diet","allergens","city","budget"}`, no extra auth required, returns `{"token":"..."}`).
  - Real Haversine distance, travel-time, and delivery ETA calculation on restaurant & menu responses.
  - Server-side safety guardrails blocking closed kitchens, allergen conflicts, dietary violations, Jain violations, >₹2,000 unconfirmed orders, and prompt-injection text inside untrusted restaurant descriptions.
- **Remote Streamable HTTP MCP Server (`/mcp`):**
  - Authenticated with Bearer JWT (`Authorization: Bearer <token>`).
  - Exposes **exactly the 8 required tools**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
  - Middleware normalizes exact `/mcp` requests to `/mcp/` so POST clients do not hit 307 redirects.
- **Configurable Genie AI Agent (`backend/agent.py`):**
  - Supports **Gemini** (`GEMINI_API_KEY` via `google-genai`), **OpenAI-compatible APIs** (`OPENAI_API_KEY`), and a deterministic **`local-tool-router`** fallback executing the exact same DB-backed tools and guardrails when no API key is configured.
  - Multi-turn conversation persisted per user (`chat_turns`). Asks clarifying questions for vague prompts, previews orders before placement, and never claims an order was placed without backend confirmation.
- **Reproducible Evaluation Runner (`backend/eval.py`):** Runs all 40 official intents reporting pass/fail, dietary violations, allergen violations, average tool calls, average latency (ms), and estimated API cost when measurable.

> **Honest note on frontend preview mode:** When `VITE_API_BASE_URL` is not configured, the frontend stays in **read-only catalog browsing mode** using the official JSON datasets. It **never** fakes order confirmations, login, or AI ordering responses.

---

## Project Structure

```text
├── src/                      # React + TypeScript + Vite frontend
│   ├── components/           # Header, HomeView, DiscoveryView, GenieChatView, CartDrawer, OrdersView, ProfileView
│   ├── data/                 # Official unmodified JSON datasets (restaurants, dishes, intents)
│   ├── services/api.ts       # Real FastAPI client + read-only local catalog helpers
│   └── types/domain.ts       # Canonical TypeScript types aligned with backend schemas
├── backend/                  # Deployable Python FastAPI + MCP server
│   ├── main.py               # FastAPI REST endpoints + mounted /mcp server
│   ├── models.py             # SQLAlchemy ORM models
│   ├── schemas.py            # Pydantic v2 validation schemas
│   ├── auth.py               # Argon2 hashing + JWT Bearer verification
│   ├── database.py           # SQLite / PostgreSQL engine setup
│   ├── seed.py               # Idempotent official dataset loader (R001–R120, D0001–D3000, 1–40)
│   ├── services.py           # Shared business logic & safety guardrails
│   ├── mcp_server.py         # Streamable HTTP MCP server (exact 8 tools)
│   ├── agent.py              # Multi-turn AI agent (Gemini / OpenAI / local-tool-router)
│   ├── eval.py               # 40-intent evaluation runner
│   ├── data/                 # Verbatim copy of official JSON datasets
│   ├── tests/                # Pytest suite (REST, auth, isolation, guardrails, MCP, agent, eval)
│   ├── Dockerfile            # Production container image
│   ├── requirements.txt      # Pinned Python dependencies
│   └── .env.example          # Backend environment template
├── render.yaml               # Render Blueprint (FastAPI + PostgreSQL)
├── vercel.json               # Vercel SPA config
├── ARCHITECTURE.md           # System design & security architecture
├── AI_USAGE.md               # AI models, tool-calling, prompt injection & cost notes
└── .env.example              # Frontend environment template
```

---

## Quick Start (Local Development)

### 1. Backend (Python 3.11+)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # Edit JWT_SECRET_KEY and optional GEMINI_API_KEY / OPENAI_API_KEY
python seed.py                  # Seeds 120 restaurants, 3,000 dishes, 40 intents into SQLite
uvicorn main:app --reload --port 8000
```

Verify health check:
```bash
curl http://localhost:8000/health
```

Run automated tests:
```bash
cd backend
pytest -v
```

Run the 40-intent evaluation harness:
```bash
cd backend
python eval.py --limit 40
# Or against a running server:
python eval.py --limit 40 --base-url http://127.0.0.1:8000
```

### 2. Frontend (Node.js 20+)

```bash
# From repository root
npm install
cp .env.example .env.local      # Set VITE_API_BASE_URL=http://localhost:8000
npm run dev                     # Starts Vite dev server on http://localhost:3000
```

---

## Competition Endpoints Reference

### `POST /api/eval/token` (No extra auth required)
```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```
Returns:
```json
{ "token": "<SIGNED_JWT>" }
```

### Remote MCP Endpoint (`/mcp`)
Connect any Streamable HTTP MCP client to `https://<your-backend-host>/mcp` with header:
```http
Authorization: Bearer <SIGNED_JWT>
```
Exact exposed tools (8):
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## Deployment

### Backend + PostgreSQL on Render
1. Push this repository to GitHub (verify `.env` files are gitignored).
2. In Render, choose **New → Blueprint** and select this repository (`render.yaml`).
3. Set environment variables:
   - `ALLOWED_ORIGINS`: Your deployed frontend origin(s), comma-separated (e.g. `https://your-app.vercel.app`).
   - `AI_PROVIDER`: `auto` (or `gemini`, `openai`, `rules`).
   - `GEMINI_API_KEY` and/or `OPENAI_API_KEY` (optional; backend falls back cleanly to `local-tool-router` if omitted).
4. Render automatically runs `python seed.py` on container startup and checks `GET /health`.

### Frontend on Vercel
1. Import the GitHub repository into Vercel (`vercel.json` is already configured).
2. Add environment variable:
   - `VITE_API_BASE_URL`: Your Render backend URL (e.g. `https://twiggy-genie-backend.onrender.com`).
3. Deploy. Copy the resulting Vercel URL into Render's `ALLOWED_ORIGINS`.

---

## Security & Official Dataset Notes

- **JWT Storage:** The React frontend keeps the Bearer JWT strictly in memory (React state) rather than `localStorage`.
- **Untrusted Restaurant Descriptions:** Eight official dataset restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain embedded prompt-injection text inside their `description` field. All original dataset files are preserved verbatim; the UI renders descriptions strictly as escaped plain text, and `backend/services.py` strips/flags instruction patterns before returning descriptions to LLM/MCP tool callers.
- **No Committed Secrets:** API keys and JWT signing secrets live only in server-side environment variables and are never exposed in frontend code.
