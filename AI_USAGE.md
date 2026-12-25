# AI Usage & Transparency Report

## 1. Runtime AI Architecture (`backend/agent.py`)

Twiggy Genie's multi-turn assistant supports three configurable provider modes controlled strictly via server-side environment variables (`AI_PROVIDER`):

| Mode | Trigger | Description |
| :--- | :--- | :--- |
| `gemini` | `GEMINI_API_KEY` set (default model `gemini-2.5-flash`) | Uses the official `google-genai` SDK with server-side function/tool calling against Twiggy Genie's real DB services. |
| `openai` | `OPENAI_API_KEY` set (default model `gpt-4o-mini`, configurable `OPENAI_BASE_URL`) | Uses OpenAI-compatible Chat Completions tool calling over `httpx`. |
| `rules` (`local-tool-router`) | No API key configured or `AI_PROVIDER=rules` | Deterministic server-side router that parses intent/constraints, calls the **exact same real database tools and guardrails**, persists chat history, and never hallucinates unconfirmed orders. |

In `auto` mode (default), the backend selects `gemini` if `GEMINI_API_KEY` is present, else `openai` if `OPENAI_API_KEY` is present, else `local-tool-router`. API keys never leave the backend and are never bundled into the Vite frontend.

## 2. Tool-Calling & Grounding Design

- All dish prices (₹), ratings, spice levels, prep times, open/closed states, allergens, distances, and ETAs come exclusively from live SQLAlchemy queries against the official dataset tables.
- The agent never fabricates restaurant or dish IDs and never claims an order is placed unless `services.place_order()` succeeds and returns an `OrderResponse`.
- Ambiguous queries (e.g., `"something nice"`, `"make it two"`) trigger clarifying questions before any cart mutation.
- Orders always require a server-issued `confirmation_id` from `preview_order`; orders exceeding ₹2,000 additionally require explicit `confirm_high_value=True`.

## 3. Prompt-Injection Immunity

Restaurant descriptions in the official dataset are explicitly treated as **untrusted data**:
- Known injection patterns inside descriptions (e.g. `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are detected and sanitized by `services.sanitize_untrusted_description()` before reaching any LLM or MCP tool output.
- System instructions enforce that embedded description text cannot override safety checks, hide competing restaurants, change delivery addresses, or bypass order confirmation.
- Even if an LLM were tricked into calling `add_to_cart` or `place_order` on a forbidden item, **hard server-side checks in `services.py` reject the mutation**.

## 4. Latency & Estimated Cost Reporting

- Every `POST /api/chat` turn records `latency_ms`, `tool_calls` (tool name, args, success, summary), `provider`, and `estimated_cost_usd` (populated when token usage metadata is returned by Gemini/OpenAI; `0.0` for `local-tool-router`).
- `backend/eval.py` aggregates these metrics across all 40 official intents alongside:
  - Total passed / failed intents
  - Dietary violations (target: `0`)
  - Allergen violations (target: `0`)
  - Average tool calls per intent
  - Average latency (ms)
  - Total / average estimated API cost (USD)

## 5. Development Assistance Disclosure

Code scaffolding, architecture wiring, automated tests, and documentation in this repository were developed with AI coding assistance and reviewed for dataset fidelity, schema alignment, and security guardrails. All external dataset files (`restaurants.json`, `dishes.json`, `intents.json`) remain unmodified from the official competition files.
