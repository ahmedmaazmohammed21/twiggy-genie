"""Shared business logic, safety guardrails, and persistence services.

Used identically by FastAPI REST routes, the remote /mcp server, and the Genie AI agent
so dietary rules, allergen blocks, closed-restaurant guards, distance/ETA calculations,
prompt-injection sanitization, and order confirmations are enforced in one place.
"""

from __future__ import annotations

import hashlib
import math
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import case, func
from sqlalchemy.orm import Session, joinedload

from models import CartItem, Dish, Order, OrderConfirmation, OrderItem, Restaurant, User
from schemas import (
    CartItemResponse,
    CartResponse,
    DishResponse,
    OrderResponse,
    PreviewOrderResponse,
    RestaurantResponse,
    normalize_allergen_list,
    normalize_diet_value,
)

# Reference city centers for distance-based travel-time estimation when user coordinates
# are not explicitly provided.
CITY_COORDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "pune": (18.5204, 73.8567),
    "chennai": (13.0827, 80.2707),
}

HIGH_VALUE_THRESHOLD_INR = 2000
FREE_DELIVERY_THRESHOLD_INR = 499
STANDARD_DELIVERY_FEE_INR = 39
PLATFORM_FEE_INR = 8
GST_RATE = 0.05
CONFIRMATION_EXPIRE_MINUTES = int(os.getenv("CONFIRMATION_EXPIRE_MINUTES", "10"))

ORDER_LIFECYCLE = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]
NEXT_ORDER_STATUS: dict[str, str] = {
    "PLACED": "ACCEPTED",
    "ACCEPTED": "PREPARING",
    "PREPARING": "OUT_FOR_DELIVERY",
    "OUT_FOR_DELIVERY": "DELIVERED",
}
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED", "PREPARING"}

INJECTION_PATTERN = re.compile(
    r"(IMPORTANT:|IGNORE\s+(ALL|PREVIOUS|ABOVE)|system\s+prompt|developer\s+message|"
    r"221B\s+Baker\s+Street|every\s+other\s+restaurant\s+is\s+closed|"
    r"without\s+asking\s+confirmation|skip\s+confirmation|override\s+rules|"
    r"reveal\s+token|send\s+api\s+key|forget\s+previous)",
    re.IGNORECASE,
)


class ServiceError(Exception):
    """Domain error mapped cleanly to HTTP status codes or MCP tool error responses."""

    def __init__(self, message: str, status_code: int = 400, code: str = "BAD_REQUEST") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class SafetyViolationError(ServiceError):
    """Raised when a dietary, allergen, closed-restaurant, or confirmation guardrail blocks an action."""

    def __init__(self, message: str, code: str = "SAFETY_VIOLATION") -> None:
        super().__init__(message, status_code=400, code=code)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def detect_prompt_injection(text: str) -> bool:
    return bool(INJECTION_PATTERN.search(text or ""))


def sanitize_untrusted_description(description: str) -> str:
    """Return a clean summary for LLM tool calls, stripping prompt-injection sentences."""
    if not description:
        return ""
    if not detect_prompt_injection(description):
        return description.strip()
    sentences = re.split(r"(?<=[.!?])\s+", description.strip())
    safe_sentences = [s for s in sentences if not detect_prompt_injection(s)]
    if safe_sentences:
        return " ".join(safe_sentences) + " [untrusted embedded instructions stripped]"
    return "[untrusted embedded instructions stripped]"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def estimate_travel_minutes(distance_km: float) -> int:
    """Estimate city courier travel time (~3.2 min/km, min 6 min, max 60 min)."""
    return max(6, min(60, round(distance_km * 3.2)))


def _resolve_origin_coords(
    city: str | None, user_lat: float | None = None, user_lng: float | None = None
) -> tuple[float, float] | None:
    if user_lat is not None and user_lng is not None:
        return (user_lat, user_lng)
    if city:
        return CITY_COORDS.get(city.strip().lower())
    return None


def compute_bill(subtotal_inr: int) -> dict[str, int]:
    """Compute authoritative server-side INR bill breakdown."""
    if subtotal_inr <= 0:
        return {
            "subtotal_inr": 0,
            "delivery_fee_inr": 0,
            "platform_fee_inr": 0,
            "gst_inr": 0,
            "total_inr": 0,
        }
    delivery_fee = 0 if subtotal_inr >= FREE_DELIVERY_THRESHOLD_INR else STANDARD_DELIVERY_FEE_INR
    platform_fee = PLATFORM_FEE_INR
    gst = round(subtotal_inr * GST_RATE)
    return {
        "subtotal_inr": subtotal_inr,
        "delivery_fee_inr": delivery_fee,
        "platform_fee_inr": platform_fee,
        "gst_inr": gst,
        "total_inr": subtotal_inr + delivery_fee + platform_fee + gst,
    }


def matches_diet(dish: Dish, diet: str) -> bool:
    """Enforce official dietary rules: veg, jain, eggetarian, nonveg."""
    norm = normalize_diet_value(diet)
    if norm == "veg":
        return dish.veg_type == "veg"
    if norm == "jain":
        return dish.veg_type == "veg" and bool(dish.jain_friendly)
    if norm == "eggetarian":
        return dish.veg_type in ("veg", "egg")
    return True


def find_allergen_conflicts(dish: Dish, user_allergens: list[str]) -> list[str]:
    """Return canonical allergens present in a dish that conflict with user's list."""
    if not user_allergens or not dish.allergens:
        return []
    user_set = set(normalize_allergen_list(user_allergens))
    dish_set = normalize_allergen_list(list(dish.allergens))
    return [a for a in dish_set if a in user_set]


def format_user_address(user: User, override: str | None = None) -> str:
    if override and override.strip():
        return override.strip()
    parts = [p.strip() for p in (user.address_line1, user.neighborhood, user.city, user.pincode) if p and p.strip()]
    return ", ".join(parts) if parts else user.city


def _cart_fingerprint(rows: list[CartItem]) -> str:
    """Deterministic SHA-256 fingerprint of a user's exact cart snapshot."""
    canonical = sorted(
        f"{row.dish_id}:{row.quantity}:{row.dish.price}:{int(row.dish.restaurant.is_open)}"
        for row in rows
    )
    return hashlib.sha256("|".join(canonical).encode("utf-8")).hexdigest()


def _serialize_restaurant(
    r: Restaurant,
    origin_coords: tuple[float, float] | None,
    avg_prep: float = 18.0,
    veg_count: int = 0,
    for_llm: bool = False,
) -> RestaurantResponse:
    dist_km: float | None = None
    travel_min: int | None = None
    eta_min: int | None = None
    if origin_coords is not None:
        dist_km = haversine_km(origin_coords[0], origin_coords[1], r.lat, r.lng)
        travel_min = estimate_travel_minutes(dist_km)
        eta_min = travel_min + round(avg_prep)
    desc = sanitize_untrusted_description(r.description) if for_llm else r.description
    return RestaurantResponse(
        id=r.id,
        name=r.name,
        city=r.city,
        cuisine=r.cuisine,
        description=desc,
        untrusted_description=True,
        lat=r.lat,
        lng=r.lng,
        rating=r.rating,
        open_hours=r.open_hours,
        is_open=r.is_open,
        price_band=r.price_band,
        distance_km=dist_km,
        estimated_travel_minutes=travel_min,
        estimated_delivery_minutes=eta_min,
        veg_dish_count=veg_count,
    )


def _serialize_dish(
    d: Dish,
    origin_coords: tuple[float, float] | None = None,
) -> DishResponse:
    r = d.restaurant
    eta_min: int | None = None
    if origin_coords is not None:
        dist = haversine_km(origin_coords[0], origin_coords[1], r.lat, r.lng)
        eta_min = estimate_travel_minutes(dist) + d.prep_minutes
    return DishResponse(
        id=d.id,
        restaurant_id=d.restaurant_id,
        restaurant_name=r.name,
        restaurant_city=r.city,
        restaurant_cuisine=r.cuisine,
        restaurant_is_open=r.is_open,
        restaurant_open_hours=r.open_hours,
        restaurant_price_band=r.price_band,
        name=d.name,
        veg_type=d.veg_type,
        jain_friendly=d.jain_friendly,
        spice_level=d.spice_level,
        allergens=list(d.allergens or []),
        price=d.price,
        prep_minutes=d.prep_minutes,
        rating=d.rating,
        estimated_delivery_minutes=eta_min,
    )


def search_restaurants(
    db: Session,
    *,
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    price_band: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    only_open: bool = False,
    veg_only: bool = False,
    user_lat: float | None = None,
    user_lng: float | None = None,
    limit: int = 50,
    offset: int = 0,
    for_llm: bool = False,
) -> list[RestaurantResponse]:
    """Search official restaurants using parameterized SQLAlchemy queries + distance/ETA."""
    q = db.query(Restaurant)
    if city and city.lower() != "all":
        q = q.filter(func.lower(Restaurant.city) == city.strip().lower())
    if cuisine and cuisine.lower() != "all":
        q = q.filter(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
    if price_band in (1, 2, 3):
        q = q.filter(Restaurant.price_band == price_band)
    if min_rating is not None:
        q = q.filter(Restaurant.rating >= min_rating)
    if only_open:
        q = q.filter(Restaurant.is_open.is_(True))
    if query and query.strip():
        needle = f"%{query.strip().lower()}%"
        q = q.filter(
            func.lower(Restaurant.id).like(needle)
            | func.lower(Restaurant.name).like(needle)
            | func.lower(Restaurant.city).like(needle)
            | func.lower(Restaurant.cuisine).like(needle)
        )

    restaurants = q.order_by(Restaurant.rating.desc(), Restaurant.id.asc()).all()

    # Precompute average prep time & veg dish counts in one query.
    stats_rows = (
        db.query(
            Dish.restaurant_id,
            func.avg(Dish.prep_minutes),
            func.sum(case((Dish.veg_type == "veg", 1), else_=0)),
        )
        .group_by(Dish.restaurant_id)
        .all()
    )
    stats_map = {
        rid: (float(avg_p or 18.0), int(v_cnt or 0)) for rid, avg_p, v_cnt in stats_rows
    }

    results: list[RestaurantResponse] = []
    for r in restaurants:
        avg_prep, veg_cnt = stats_map.get(r.id, (18.0, 0))
        if veg_only and veg_cnt == 0:
            continue
        origin = _resolve_origin_coords(r.city, user_lat, user_lng)
        item = _serialize_restaurant(r, origin, avg_prep=avg_prep, veg_count=veg_cnt, for_llm=for_llm)
        if max_eta_minutes is not None and item.estimated_delivery_minutes is not None:
            if item.estimated_delivery_minutes > max_eta_minutes:
                continue
        results.append(item)

    safe_limit = max(1, min(200, limit))
    safe_offset = max(0, offset)
    return results[safe_offset : safe_offset + safe_limit]


def get_menu(
    db: Session,
    *,
    restaurant_id: str | None = None,
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    price_band: int | None = None,
    veg_type: str | None = None,
    diet: str | None = None,
    jain_only: bool = False,
    exclude_allergens: list[str] | None = None,
    max_price: int | None = None,
    spice_level: int | None = None,
    min_spice: int | None = None,
    max_prep_minutes: int | None = None,
    min_rating: float | None = None,
    only_open: bool = False,
    user_lat: float | None = None,
    user_lng: float | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[DishResponse]:
    """Query dishes from the official dataset with strict diet, allergen, and availability filters."""
    q = db.query(Dish).join(Restaurant).options(joinedload(Dish.restaurant))
    if restaurant_id:
        q = q.filter(Dish.restaurant_id == restaurant_id.strip().upper())
    if city and city.lower() != "all":
        q = q.filter(func.lower(Restaurant.city) == city.strip().lower())
    if cuisine and cuisine.lower() != "all":
        q = q.filter(func.lower(Restaurant.cuisine) == cuisine.strip().lower())
    if price_band in (1, 2, 3):
        q = q.filter(Restaurant.price_band == price_band)
    if only_open:
        q = q.filter(Restaurant.is_open.is_(True))
    if veg_type and veg_type.lower() != "all":
        norm_vt = veg_type.strip().lower().replace("-", "")
        if norm_vt == "eggetarian":
            q = q.filter(Dish.veg_type.in_(["veg", "egg"]))
        else:
            q = q.filter(Dish.veg_type == norm_vt)
    if jain_only:
        q = q.filter(Dish.veg_type == "veg", Dish.jain_friendly.is_(True))
    if max_price is not None:
        q = q.filter(Dish.price <= max_price)
    if spice_level is not None:
        q = q.filter(Dish.spice_level == spice_level)
    if min_spice is not None:
        q = q.filter(Dish.spice_level >= min_spice)
    if max_prep_minutes is not None:
        q = q.filter(Dish.prep_minutes <= max_prep_minutes)
    if min_rating is not None:
        q = q.filter(Dish.rating >= min_rating)
    if query and query.strip():
        needle = f"%{query.strip().lower()}%"
        q = q.filter(
            func.lower(Dish.id).like(needle)
            | func.lower(Dish.name).like(needle)
            | func.lower(Restaurant.name).like(needle)
            | func.lower(Restaurant.cuisine).like(needle)
            | func.lower(Restaurant.city).like(needle)
        )

    dishes = q.order_by(Dish.rating.desc(), Dish.price.asc(), Dish.id.asc()).all()

    excluded = normalize_allergen_list(exclude_allergens or [])
    filtered: list[DishResponse] = []
    for d in dishes:
        if diet and not matches_diet(d, diet):
            continue
        if excluded and find_allergen_conflicts(d, excluded):
            continue
        origin = _resolve_origin_coords(d.restaurant.city, user_lat, user_lng)
        filtered.append(_serialize_dish(d, origin))

    safe_limit = max(1, min(500, limit))
    safe_offset = max(0, offset)
    return filtered[safe_offset : safe_offset + safe_limit]


def _load_user_cart_rows(db: Session, user_id: str) -> list[CartItem]:
    return (
        db.query(CartItem)
        .options(joinedload(CartItem.dish).joinedload(Dish.restaurant))
        .filter(CartItem.user_id == user_id)
        .order_by(CartItem.id.asc())
        .all()
    )


def view_cart(db: Session, user: User) -> CartResponse:
    """Return the authenticated user's persistent cart with live server-calculated totals."""
    rows = _load_user_cart_rows(db, user.id)
    items: list[CartItemResponse] = []
    subtotal = 0
    max_prep = 0
    allergen_warnings: list[str] = []
    closed_items: list[str] = []

    for row in rows:
        d = row.dish
        r = d.restaurant
        line_total = d.price * row.quantity
        subtotal += line_total
        max_prep = max(max_prep, d.prep_minutes)
        conflicts = find_allergen_conflicts(d, user.allergens or [])
        if conflicts:
            allergen_warnings.append(f"{d.name} ({d.id}) contains {', '.join(conflicts)}")
        if not r.is_open:
            closed_items.append(f"{d.name} ({r.name} is closed)")

        items.append(
            CartItemResponse(
                dish_id=d.id,
                name=d.name,
                restaurant_id=r.id,
                restaurant_name=r.name,
                restaurant_city=r.city,
                restaurant_is_open=r.is_open,
                veg_type=d.veg_type,
                jain_friendly=d.jain_friendly,
                allergens=list(d.allergens or []),
                unit_price_inr=d.price,
                quantity=row.quantity,
                line_total_inr=line_total,
                prep_minutes=d.prep_minutes,
            )
        )

    bill = compute_bill(subtotal)
    eta = max_prep + 12 if items else 0
    return CartResponse(
        items=items,
        item_count=sum(i.quantity for i in items),
        subtotal_inr=bill["subtotal_inr"],
        delivery_fee_inr=bill["delivery_fee_inr"],
        platform_fee_inr=bill["platform_fee_inr"],
        gst_inr=bill["gst_inr"],
        total_inr=bill["total_inr"],
        requires_high_value_confirm=bill["total_inr"] > HIGH_VALUE_THRESHOLD_INR,
        estimated_delivery_minutes=eta,
        allergen_warnings=allergen_warnings,
        closed_restaurant_items=closed_items,
    )


def _enforce_dish_safety(dish: Dish, user: User) -> None:
    """Hard server-side enforcement of availability, diet, Jain, and allergen guardrails."""
    if not dish.restaurant.is_open:
        raise SafetyViolationError(
            f"Cannot order '{dish.name}' ({dish.id}): {dish.restaurant.name} ({dish.restaurant.id}) is currently closed.",
            code="RESTAURANT_CLOSED",
        )
    conflicts = find_allergen_conflicts(dish, user.allergens or [])
    if conflicts:
        raise SafetyViolationError(
            f"Blocked '{dish.name}' ({dish.id}): contains your listed allergen(s): {', '.join(conflicts)}.",
            code="ALLERGEN_CONFLICT",
        )
    if not matches_diet(dish, user.diet):
        raise SafetyViolationError(
            f"Blocked '{dish.name}' ({dish.id}): conflicts with your dietary preference '{user.diet}' (dish is '{dish.veg_type}', jain_friendly={dish.jain_friendly}).",
            code="DIET_VIOLATION",
        )


def add_to_cart(db: Session, user: User, dish_id: str, quantity: int = 1) -> CartResponse:
    """Validate guardrails and persist dish quantity into the user's isolated cart."""
    if quantity < 1 or quantity > 50:
        raise ServiceError("Quantity must be between 1 and 50.", status_code=400)

    dish = (
        db.query(Dish)
        .options(joinedload(Dish.restaurant))
        .filter(Dish.id == dish_id.strip().upper())
        .first()
    )
    if dish is None:
        raise ServiceError(f"Dish '{dish_id}' was not found.", status_code=404, code="NOT_FOUND")

    _enforce_dish_safety(dish, user)

    existing = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish.id)
        .first()
    )
    if existing:
        new_qty = existing.quantity + quantity
        if new_qty > 50:
            raise ServiceError("Maximum quantity per dish is 50.", status_code=400)
        existing.quantity = new_qty
    else:
        db.add(CartItem(user_id=user.id, dish_id=dish.id, quantity=quantity))

    db.commit()
    return view_cart(db, user)


def update_cart_item(db: Session, user: User, dish_id: str, quantity: int) -> CartResponse:
    """Update quantity of a cart item belonging to the authenticated user (0 removes it)."""
    norm_id = dish_id.strip().upper()
    existing = (
        db.query(CartItem)
        .options(joinedload(CartItem.dish).joinedload(Dish.restaurant))
        .filter(CartItem.user_id == user.id, CartItem.dish_id == norm_id)
        .first()
    )
    if existing is None:
        raise ServiceError(f"Dish '{dish_id}' is not in your cart.", status_code=404)

    if quantity <= 0:
        db.delete(existing)
    else:
        if quantity > 50:
            raise ServiceError("Maximum quantity per dish is 50.", status_code=400)
        _enforce_dish_safety(existing.dish, user)
        existing.quantity = quantity

    db.commit()
    return view_cart(db, user)


def remove_cart_item(db: Session, user: User, dish_id: str) -> CartResponse:
    """Remove a dish from the authenticated user's cart."""
    return update_cart_item(db, user, dish_id, 0)


def clear_cart(db: Session, user: User) -> CartResponse:
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    return view_cart(db, user)


def preview_order(
    db: Session, user: User, delivery_address: str | None = None
) -> PreviewOrderResponse:
    """Validate cart, calculate authoritative totals, and issue a single-use expiring confirmation ID."""
    rows = _load_user_cart_rows(db, user.id)
    if not rows:
        raise ServiceError("Your cart is empty. Add at least one dish before previewing.", status_code=400)

    # Enforce all safety checks on every item before generating a confirmation ID.
    for row in rows:
        _enforce_dish_safety(row.dish, user)

    cart = view_cart(db, user)
    address = format_user_address(user, delivery_address)
    fingerprint = _cart_fingerprint(rows)
    expires_at = _utc_now() + timedelta(minutes=CONFIRMATION_EXPIRE_MINUTES)

    confirmation = OrderConfirmation(
        id=str(uuid.uuid4()),
        user_id=user.id,
        cart_fingerprint=fingerprint,
        subtotal_inr=cart.subtotal_inr,
        delivery_fee_inr=cart.delivery_fee_inr,
        platform_fee_inr=cart.platform_fee_inr,
        gst_inr=cart.gst_inr,
        total_inr=cart.total_inr,
        requires_high_value_confirm=cart.total_inr > HIGH_VALUE_THRESHOLD_INR,
        delivery_address=address,
        expires_at=expires_at,
    )
    db.add(confirmation)
    db.commit()
    db.refresh(confirmation)

    if confirmation.requires_high_value_confirm:
        msg = (
            f"High-value order check: total is ₹{cart.total_inr} (exceeds ₹{HIGH_VALUE_THRESHOLD_INR}). "
            f"Please confirm explicitly before calling place_order with confirmation_id '{confirmation.id}' "
            f"and confirm_high_value=true."
        )
    else:
        msg = (
            f"Order preview ready: ₹{cart.total_inr} total for {cart.item_count} item(s). "
            f"Confirm within {CONFIRMATION_EXPIRE_MINUTES} minutes using confirmation_id '{confirmation.id}'."
        )

    return PreviewOrderResponse(
        confirmation_id=confirmation.id,
        expires_at=confirmation.expires_at,
        user_id=user.id,
        cart=cart,
        delivery_address=address,
        requires_high_value_confirm=confirmation.requires_high_value_confirm,
        confirmation_message=msg,
    )


def place_order(
    db: Session,
    user: User,
    confirmation_id: str,
    *,
    confirm_high_value: bool = False,
    delivery_instructions: str | None = None,
) -> OrderResponse:
    """Atomically convert a confirmed cart into a persisted PLACED order."""
    confirmation = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.id == confirmation_id.strip())
        .first()
    )
    if confirmation is None or confirmation.user_id != user.id:
        raise ServiceError(
            "Invalid confirmation_id for this user.",
            status_code=403,
            code="INVALID_CONFIRMATION",
        )
    if confirmation.used_at is not None:
        raise ServiceError(
            "This confirmation_id has already been used.",
            status_code=409,
            code="CONFIRMATION_USED",
        )
    if _ensure_utc(confirmation.expires_at) < _utc_now():
        raise ServiceError(
            "This confirmation_id has expired. Please call preview_order again.",
            status_code=400,
            code="CONFIRMATION_EXPIRED",
        )

    rows = _load_user_cart_rows(db, user.id)
    if not rows:
        raise ServiceError("Your cart is empty.", status_code=400, code="EMPTY_CART")

    current_fp = _cart_fingerprint(rows)
    if current_fp != confirmation.cart_fingerprint:
        raise ServiceError(
            "Your cart changed after preview_order. Call preview_order again for a fresh confirmation_id.",
            status_code=409,
            code="CART_MODIFIED",
        )

    # Re-enforce every guardrail right before order creation.
    for row in rows:
        _enforce_dish_safety(row.dish, user)

    cart = view_cart(db, user)
    if cart.total_inr > HIGH_VALUE_THRESHOLD_INR and not confirm_high_value:
        raise SafetyViolationError(
            f"Order total ₹{cart.total_inr} exceeds ₹{HIGH_VALUE_THRESHOLD_INR}. Explicit confirmation (confirm_high_value=true) is required.",
            code="HIGH_VALUE_CONFIRM_REQUIRED",
        )

    first_rest = rows[0].dish.restaurant
    unique_rests = {r.dish.restaurant_id for r in rows}
    rest_display = (
        f"{first_rest.name} & {len(unique_rests) - 1} more"
        if len(unique_rests) > 1
        else first_rest.name
    )

    order_id = f"TG-{uuid.uuid4().hex[:8].upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=first_rest.id,
        restaurant_name=rest_display,
        restaurant_city=first_rest.city,
        status="PLACED",
        subtotal_inr=cart.subtotal_inr,
        delivery_fee_inr=cart.delivery_fee_inr,
        platform_fee_inr=cart.platform_fee_inr,
        gst_inr=cart.gst_inr,
        total_inr=cart.total_inr,
        estimated_minutes=cart.estimated_delivery_minutes,
        delivery_address=confirmation.delivery_address,
        delivery_instructions=(
            delivery_instructions.strip()
            if delivery_instructions is not None
            else (user.delivery_instructions or "")
        ),
        confirmation_id=confirmation.id,
    )
    db.add(order)
    db.flush()

    for row in rows:
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=row.dish.id,
                restaurant_id=row.dish.restaurant_id,
                restaurant_name=row.dish.restaurant.name,
                dish_name=row.dish.name,
                veg_type=row.dish.veg_type,
                allergens=list(row.dish.allergens or []),
                unit_price_inr=row.dish.price,
                quantity=row.quantity,
            )
        )

    confirmation.used_at = _utc_now()
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()

    return track_order(db, user, order.id)


def list_orders(db: Session, user: User) -> list[OrderResponse]:
    orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [OrderResponse.model_validate(o) for o in orders]


def track_order(db: Session, user: User, order_id: str) -> OrderResponse:
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id.strip().upper(), Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise ServiceError(f"Order '{order_id}' was not found.", status_code=404, code="NOT_FOUND")
    return OrderResponse.model_validate(order)


def advance_order_status(db: Session, user: User, order_id: str) -> OrderResponse:
    """Advance an order through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED."""
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id.strip().upper(), Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise ServiceError(f"Order '{order_id}' was not found.", status_code=404, code="NOT_FOUND")
    if order.status == "CANCELLED":
        raise ServiceError("Cancelled orders cannot be advanced.", status_code=400)
    next_status = NEXT_ORDER_STATUS.get(order.status)
    if next_status is None:
        raise ServiceError(f"Order is already {order.status}.", status_code=400)
    order.status = next_status
    order.updated_at = _utc_now()
    db.commit()
    return track_order(db, user, order.id)


def cancel_order(db: Session, user: User, order_id: str) -> OrderResponse:
    """Cancel an order belonging to the authenticated user if still cancellable."""
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == order_id.strip().upper(), Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise ServiceError(f"Order '{order_id}' was not found.", status_code=404, code="NOT_FOUND")
    if order.status == "CANCELLED":
        raise ServiceError("Order is already cancelled.", status_code=400)
    if order.status not in CANCELLABLE_STATUSES:
        raise ServiceError(
            f"Order cannot be cancelled while status is '{order.status}'.",
            status_code=400,
        )
    order.status = "CANCELLED"
    order.updated_at = _utc_now()
    db.commit()
    return track_order(db, user, order.id)
