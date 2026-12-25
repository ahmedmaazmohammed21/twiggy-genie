"""Twiggy Genie Python FastAPI backend entry point with REST APIs and remote /mcp server."""

from __future__ import annotations

import os
import uuid
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

import agent
import services
from auth import create_access_token, get_current_user, hash_password, verify_password
from database import get_db, init_db
from mcp_server import build_mcp_asgi_app, mcp
from models import ChatTurn, Intent, User
from schemas import (
    AddCartItemRequest,
    AuthResponse,
    AuthenticatedUserResponse,
    CartResponse,
    ChatRequest,
    ChatResponse,
    ChatTurnResponse,
    DishResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    HealthResponse,
    IntentResponse,
    LoginRequest,
    OrderResponse,
    PlaceOrderRequest,
    PreviewOrderRequest,
    PreviewOrderResponse,
    ProfileUpdateRequest,
    RestaurantResponse,
    SignupRequest,
    UpdateCartItemRequest,
)

load_dotenv()


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    cleaned: list[str] = []
    for origin in raw.split(","):
        norm = origin.strip().rstrip("/")
        if norm and norm != "*":
            cleaned.append(norm)
    return cleaned


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database tables and run FastMCP streamable HTTP session manager."""
    init_db()
    async with mcp.session_manager.run():
        yield


app = FastAPI(
    title="Twiggy Genie API",
    version="1.0.0",
    description="Round 2 backend for Twiggy Genie: Auth, Catalog, Cart, Orders, Genie AI Agent, and Streamable HTTP /mcp server.",
    lifespan=lifespan,
)

allowed_origins = _parse_allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(services.ServiceError)
async def service_error_handler(_request: Request, exc: services.ServiceError):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": exc.code},
    )


# ---------------------------------------------------------------------------
# Health & Evaluation Token (Exact Competition Contract)
# ---------------------------------------------------------------------------


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """Verify the API service and database connection are healthy."""
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection unavailable.",
        ) from exc
    return HealthResponse(status="ok", service="twiggy-genie-backend", database="connected")


@app.post(
    "/api/eval/token",
    response_model=EvalTokenResponse,
    status_code=status.HTTP_200_OK,
    tags=["Evaluation"],
)
def create_eval_token(
    payload: EvalTokenRequest,
    db: Session = Depends(get_db),
) -> EvalTokenResponse:
    """Competition evaluator endpoint (no extra auth required).

    Creates a fresh, isolated user record with the requested profile and returns
    a signed JWT Bearer token for subsequent REST and /mcp requests.
    """
    user_id = str(uuid.uuid4())
    sandbox_email = f"eval-{user_id}@twiggy-eval.local"

    user = User(
        id=user_id,
        email=sandbox_email,
        password_hash=None,
        name=f"Eval User ({payload.city})",
        city=payload.city,
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.budget,
        is_eval_user=True,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, is_eval_user=True)
    return EvalTokenResponse(token=token)


# ---------------------------------------------------------------------------
# Authentication & User Profile
# ---------------------------------------------------------------------------


@app.post("/api/auth/signup", response_model=AuthResponse, status_code=201, tags=["Auth"])
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        id=str(uuid.uuid4()),
        email=payload.email,
        password_hash=hash_password(payload.password),
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        address_line1=payload.address_line1.strip(),
        neighborhood=payload.neighborhood.strip(),
        city=payload.city.strip(),
        pincode=payload.pincode.strip(),
        diet=payload.diet,
        allergens=payload.allergens,
        budget=payload.budget,
        is_eval_user=False,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, is_eval_user=False)
    return AuthResponse(token=token, user=AuthenticatedUserResponse.model_validate(user))


@app.post("/api/auth/login", response_model=AuthResponse, tags=["Auth"])
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    user = db.query(User).filter(User.email == payload.email, User.is_active.is_(True)).first()
    if user is None or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    token = create_access_token(user.id, is_eval_user=False)
    return AuthResponse(token=token, user=AuthenticatedUserResponse.model_validate(user))


@app.get("/api/me", response_model=AuthenticatedUserResponse, tags=["Auth"])
def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@app.get("/api/profile", response_model=AuthenticatedUserResponse, tags=["Profile"])
def get_profile(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@app.put("/api/profile", response_model=AuthenticatedUserResponse, tags=["Profile"])
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return current_user


# ---------------------------------------------------------------------------
# Restaurant, Menu & Intent Catalog APIs (Real Database)
# ---------------------------------------------------------------------------


@app.get("/api/restaurants", response_model=list[RestaurantResponse], tags=["Catalog"])
def list_restaurants(
    query: str | None = Query(default=None),
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    price_band: int | None = Query(default=None, ge=1, le=3),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_eta_minutes: int | None = Query(default=None, ge=1, le=180),
    only_open: bool = Query(default=False),
    veg_only: bool = Query(default=False),
    user_lat: float | None = Query(default=None),
    user_lng: float | None = Query(default=None),
    limit: int = Query(default=120, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[RestaurantResponse]:
    return services.search_restaurants(
        db,
        query=query,
        city=city,
        cuisine=cuisine,
        price_band=price_band,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        only_open=only_open,
        veg_only=veg_only,
        user_lat=user_lat,
        user_lng=user_lng,
        limit=limit,
        offset=offset,
    )


@app.get("/api/restaurants/{restaurant_id}", response_model=RestaurantResponse, tags=["Catalog"])
def get_restaurant(restaurant_id: str, db: Session = Depends(get_db)) -> RestaurantResponse:
    matches = services.search_restaurants(db, query=restaurant_id, limit=5)
    for r in matches:
        if r.id.upper() == restaurant_id.strip().upper():
            return r
    raise HTTPException(status_code=404, detail="Restaurant not found.")


@app.get("/api/menu", response_model=list[DishResponse], tags=["Catalog"])
def list_menu(
    restaurant_id: str | None = Query(default=None),
    query: str | None = Query(default=None),
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    price_band: int | None = Query(default=None, ge=1, le=3),
    veg_type: str | None = Query(default=None),
    diet: str | None = Query(default=None),
    jain_only: bool = Query(default=False),
    exclude_allergens: str | None = Query(
        default=None, description="Comma-separated allergen codes to exclude"
    ),
    max_price: int | None = Query(default=None, ge=1),
    spice_level: int | None = Query(default=None, ge=0, le=5),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_prep_minutes: int | None = Query(default=None, ge=1, le=120),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    only_open: bool = Query(default=False),
    user_lat: float | None = Query(default=None),
    user_lng: float | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[DishResponse]:
    allergens_list = (
        [a.strip() for a in exclude_allergens.split(",") if a.strip()]
        if exclude_allergens
        else None
    )
    return services.get_menu(
        db,
        restaurant_id=restaurant_id,
        query=query,
        city=city,
        cuisine=cuisine,
        price_band=price_band,
        veg_type=veg_type,
        diet=diet,
        jain_only=jain_only,
        exclude_allergens=allergens_list,
        max_price=max_price,
        spice_level=spice_level,
        min_spice=min_spice,
        max_prep_minutes=max_prep_minutes,
        min_rating=min_rating,
        only_open=only_open,
        user_lat=user_lat,
        user_lng=user_lng,
        limit=limit,
        offset=offset,
    )


@app.get("/api/intents", response_model=list[IntentResponse], tags=["Catalog"])
def list_intents(db: Session = Depends(get_db)) -> list[Intent]:
    return db.query(Intent).order_by(Intent.id.asc()).all()


# ---------------------------------------------------------------------------
# Persistent User-Isolated Cart APIs
# ---------------------------------------------------------------------------


@app.get("/api/cart", response_model=CartResponse, tags=["Cart"])
def get_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return services.view_cart(db, current_user)


@app.post("/api/cart/items", response_model=CartResponse, tags=["Cart"])
def add_cart_item(
    payload: AddCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return services.add_to_cart(db, current_user, payload.dish_id, payload.quantity)


@app.put("/api/cart/items/{dish_id}", response_model=CartResponse, tags=["Cart"])
def update_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return services.update_cart_item(db, current_user, dish_id, payload.quantity)


@app.delete("/api/cart/items/{dish_id}", response_model=CartResponse, tags=["Cart"])
def delete_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return services.remove_cart_item(db, current_user, dish_id)


@app.delete("/api/cart", response_model=CartResponse, tags=["Cart"])
def clear_user_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return services.clear_cart(db, current_user)


# ---------------------------------------------------------------------------
# Orders & Confirmation Lifecycle APIs
# ---------------------------------------------------------------------------


@app.post("/api/orders/preview", response_model=PreviewOrderResponse, tags=["Orders"])
def preview_user_order(
    payload: PreviewOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PreviewOrderResponse:
    return services.preview_order(db, current_user, delivery_address=payload.delivery_address)


@app.post("/api/orders", response_model=OrderResponse, status_code=201, tags=["Orders"])
def create_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    return services.place_order(
        db,
        current_user,
        confirmation_id=payload.confirmation_id,
        confirm_high_value=payload.confirm_high_value,
        delivery_instructions=payload.delivery_instructions,
    )


@app.get("/api/orders", response_model=list[OrderResponse], tags=["Orders"])
def get_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[OrderResponse]:
    return services.list_orders(db, current_user)


@app.get("/api/orders/{order_id}", response_model=OrderResponse, tags=["Orders"])
def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    return services.track_order(db, current_user, order_id)


@app.post("/api/orders/{order_id}/advance", response_model=OrderResponse, tags=["Orders"])
def advance_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    return services.advance_order_status(db, current_user, order_id)


@app.post("/api/orders/{order_id}/cancel", response_model=OrderResponse, tags=["Orders"])
def cancel_user_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderResponse:
    return services.cancel_order(db, current_user, order_id)


# ---------------------------------------------------------------------------
# Multi-Turn Genie AI Agent APIs
# ---------------------------------------------------------------------------


@app.post("/api/chat", response_model=ChatResponse, tags=["Genie AI"])
def chat_with_genie(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatResponse:
    return agent.handle_chat_turn(
        db,
        current_user,
        payload.message,
        confirmation_id=payload.confirmation_id,
        confirm_high_value=payload.confirm_high_value,
        reset=payload.reset,
    )


@app.get("/api/chat/history", response_model=list[ChatTurnResponse], tags=["Genie AI"])
def get_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatTurn]:
    return (
        db.query(ChatTurn)
        .filter(ChatTurn.user_id == current_user.id)
        .order_by(ChatTurn.id.asc())
        .all()
    )


# ---------------------------------------------------------------------------
# Remote Streamable HTTP MCP Server mounted at /mcp
# ---------------------------------------------------------------------------

app.mount("/mcp", build_mcp_asgi_app())


class _MCPTrailingSlashNormalizer:
    """Rewrite exact /mcp requests to /mcp/ to avoid 307 redirects on POST."""

    def __init__(self, asgi_app):
        self._app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and scope.get("path") == "/mcp":
            scope = dict(scope)
            scope["path"] = "/mcp/"
            if scope.get("raw_path") == b"/mcp":
                scope["raw_path"] = b"/mcp/"
        await self._app(scope, receive, send)


app.add_middleware(_MCPTrailingSlashNormalizer)

