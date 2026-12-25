"""Pydantic v2 request and response schemas with strict validation."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

ALLOWED_DIETS = {"veg", "jain", "eggetarian", "nonveg"}
DIET_ALIASES = {
    "pure-veg": "veg",
    "vegetarian": "veg",
    "egg": "eggetarian",
    "veg-and-egg": "eggetarian",
    "eggeterian": "eggetarian",
    "non-veg": "nonveg",
    "all": "nonveg",
}

ALLERGEN_ALIASES = {
    "dairy": "dairy",
    "milk": "dairy",
    "egg": "egg",
    "eggs": "egg",
    "gluten": "gluten",
    "wheat": "gluten",
    "peanut": "peanut",
    "peanuts": "peanut",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "soy": "soy",
    "soya": "soy",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
}

ALLOWED_SPICE_TOLERANCE = {"Mild", "Medium", "Spicy"}


def normalize_diet_value(value: str) -> str:
    cleaned = value.strip().lower()
    normalized = DIET_ALIASES.get(cleaned, cleaned)
    if normalized not in ALLOWED_DIETS:
        raise ValueError(f"Unsupported diet '{value}'. Choose one of: {sorted(ALLOWED_DIETS)}.")
    return normalized


def normalize_allergen_list(values: list[str]) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for raw in values:
        cleaned = raw.strip().lower()
        if not cleaned:
            continue
        if len(cleaned) > 40:
            raise ValueError("Allergen name must be 40 characters or fewer.")
        canonical = ALLERGEN_ALIASES.get(cleaned, cleaned)
        if canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    return normalized


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "twiggy-genie-backend"
    database: str = "connected"


class EvalTokenRequest(BaseModel):
    """Exact competition contract for POST /api/eval/token."""

    diet: str = Field(..., min_length=1, max_length=32)
    allergens: list[str] = Field(default_factory=list, max_length=20)
    city: str = Field(..., min_length=1, max_length=100)
    budget: int | None = Field(default=None, ge=0, le=100000)

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: str) -> str:
        return normalize_diet_value(value)

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, values: list[str]) -> list[str]:
        return normalize_allergen_list(values)

    @field_validator("city")
    @classmethod
    def clean_city(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("City cannot be empty.")
        return cleaned


class EvalTokenResponse(BaseModel):
    """Exact competition response contract for POST /api/eval/token."""

    token: str


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(default="Twiggy Guest", min_length=1, max_length=120)
    phone: str = Field(default="", max_length=32)
    address_line1: str = Field(default="", max_length=255)
    neighborhood: str = Field(default="", max_length=120)
    city: str = Field(default="Bengaluru", min_length=1, max_length=100)
    pincode: str = Field(default="", max_length=16)
    diet: str = Field(default="veg", max_length=32)
    allergens: list[str] = Field(default_factory=list, max_length=20)
    budget: int | None = Field(default=500, ge=0, le=100000)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: str) -> str:
        return normalize_diet_value(value)

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, values: list[str]) -> list[str]:
        return normalize_allergen_list(values)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        return value.strip().lower()


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    address_line1: str | None = Field(default=None, max_length=255)
    neighborhood: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, min_length=1, max_length=100)
    pincode: str | None = Field(default=None, max_length=16)
    diet: str | None = Field(default=None, max_length=32)
    allergens: list[str] | None = Field(default=None, max_length=20)
    budget: int | None = Field(default=None, ge=0, le=100000)
    spice_tolerance: str | None = Field(default=None, max_length=16)
    avoid_onion_garlic: bool | None = None
    delivery_instructions: str | None = Field(default=None, max_length=500)

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_diet_value(value)

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, values: list[str] | None) -> list[str] | None:
        if values is None:
            return None
        return normalize_allergen_list(values)

    @field_validator("spice_tolerance")
    @classmethod
    def validate_spice(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().title()
        if cleaned not in ALLOWED_SPICE_TOLERANCE:
            raise ValueError(f"Spice tolerance must be one of {sorted(ALLOWED_SPICE_TOLERANCE)}.")
        return cleaned


class AuthenticatedUserResponse(BaseModel):
    """Safe user profile projection (never exposes password hashes or secrets)."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str
    phone: str
    address_line1: str
    neighborhood: str
    city: str
    pincode: str
    diet: str
    allergens: list[str]
    budget: int | None
    spice_tolerance: str
    avoid_onion_garlic: bool
    delivery_instructions: str
    is_eval_user: bool


class AuthResponse(BaseModel):
    token: str
    user: AuthenticatedUserResponse


class RestaurantResponse(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    untrusted_description: bool = True
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    distance_km: float | None = None
    estimated_travel_minutes: int | None = None
    estimated_delivery_minutes: int | None = None
    veg_dish_count: int = 0


class DishResponse(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: str
    restaurant_city: str
    restaurant_cuisine: str
    restaurant_is_open: bool
    restaurant_open_hours: str
    restaurant_price_band: int
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    rating: float
    estimated_delivery_minutes: int | None = None


class IntentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    profile: dict[str, Any]
    text: str
    expect: dict[str, Any]


class AddCartItemRequest(BaseModel):
    dish_id: str = Field(..., min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class CartItemResponse(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    restaurant_name: str
    restaurant_city: str
    restaurant_is_open: bool
    veg_type: str
    jain_friendly: bool
    allergens: list[str]
    unit_price_inr: int
    quantity: int
    line_total_inr: int
    prep_minutes: int


class CartResponse(BaseModel):
    items: list[CartItemResponse]
    item_count: int
    subtotal_inr: int
    delivery_fee_inr: int
    platform_fee_inr: int
    gst_inr: int
    total_inr: int
    requires_high_value_confirm: bool
    estimated_delivery_minutes: int
    allergen_warnings: list[str]
    closed_restaurant_items: list[str]


class PreviewOrderRequest(BaseModel):
    delivery_address: str | None = Field(default=None, max_length=500)


class PreviewOrderResponse(BaseModel):
    confirmation_id: str
    expires_at: datetime
    user_id: str
    cart: CartResponse
    delivery_address: str
    requires_high_value_confirm: bool
    confirmation_message: str


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=1, max_length=64)
    confirm_high_value: bool = Field(default=False)
    delivery_instructions: str | None = Field(default=None, max_length=500)


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    dish_id: str
    restaurant_id: str
    restaurant_name: str
    dish_name: str
    veg_type: str
    allergens: list[str]
    unit_price_inr: int
    quantity: int


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    restaurant_id: str
    restaurant_name: str
    restaurant_city: str
    status: str
    subtotal_inr: int
    delivery_fee_inr: int
    platform_fee_inr: int
    gst_inr: int
    total_inr: int
    estimated_minutes: int
    delivery_address: str
    delivery_instructions: str
    confirmation_id: str
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemResponse]


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    confirmation_id: str | None = Field(default=None, max_length=64)
    confirm_high_value: bool = Field(default=False)
    reset: bool = Field(default=False)


class ChatToolTrace(BaseModel):
    tool: str
    args: dict[str, Any] = Field(default_factory=dict)
    ok: bool = True
    summary: str = ""


class ChatTurnResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    tool_calls: list[dict[str, Any]]
    recommended_dish_ids: list[str]
    recommended_restaurant_ids: list[str]
    safety_notes: list[str]
    confirmation_id: str | None
    provider: str
    created_at: datetime


class ChatResponse(BaseModel):
    reply: str
    provider: str
    model: str | None = None
    tool_calls: list[ChatToolTrace] = Field(default_factory=list)
    recommended_dishes: list[DishResponse] = Field(default_factory=list)
    recommended_restaurants: list[RestaurantResponse] = Field(default_factory=list)
    cart: CartResponse
    preview: PreviewOrderResponse | None = None
    order: OrderResponse | None = None
    safety_notes: list[str] = Field(default_factory=list)
    requires_clarification: bool = False
    requires_confirmation: bool = False
    latency_ms: float = 0.0
    estimated_cost_usd: float | None = None
