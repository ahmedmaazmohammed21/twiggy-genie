"""Comprehensive tests for auth, profiles, catalog, safety guardrails, cart, confirmations, and order lifecycle."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import auth
from models import Dish, Intent, OrderConfirmation, Restaurant, User
from seed import seed_database


def _signup(client: TestClient, email: str, password: str = "StrongPass!2026", **extra) -> tuple[str, dict]:
    body = {
        "email": email,
        "password": password,
        "name": extra.pop("name", "Test User"),
        "city": extra.pop("city", "Bengaluru"),
        "diet": extra.pop("diet", "veg"),
        "allergens": extra.pop("allergens", ["peanut"]),
        "budget": extra.pop("budget", 500),
        **extra,
    }
    resp = client.post("/api/auth/signup", json=body)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return data["token"], data["user"]


def test_health_endpoint_ok(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "twiggy-genie-backend"
    assert body["database"] == "connected"


def test_eval_token_contract_and_isolation(client: TestClient, db_session: Session):
    r1 = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Hyderabad", "budget": 500},
    )
    r2 = client.post(
        "/api/eval/token",
        json={"diet": "jain", "allergens": ["dairy", "gluten"], "city": "Mumbai", "budget": 350},
    )
    assert r1.status_code == 200 and r2.status_code == 200
    assert list(r1.json().keys()) == ["token"]
    assert list(r2.json().keys()) == ["token"]
    assert r1.json()["token"] != r2.json()["token"]

    me1 = client.get("/api/me", headers={"Authorization": f"Bearer {r1.json()['token']}"})
    me2 = client.get("/api/me", headers={"Authorization": f"Bearer {r2.json()['token']}"})
    assert me1.status_code == 200 and me2.status_code == 200
    assert me1.json()["id"] != me2.json()["id"]
    assert me1.json()["city"] == "Hyderabad" and me1.json()["allergens"] == ["peanut"]
    assert me2.json()["diet"] == "jain" and me2.json()["allergens"] == ["dairy", "gluten"]
    assert "password_hash" not in me1.json()
    assert db_session.query(User).count() == 2


def test_signup_login_and_profile_update(client: TestClient):
    token, user = _signup(
        client,
        "ananya@example.com",
        city="Bengaluru",
        diet="eggetarian",
        allergens=["shellfish"],
        address_line1="12th Main, Indiranagar",
    )
    assert user["diet"] == "eggetarian"
    assert user["allergens"] == ["shellfish"]

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/signup",
        json={"email": "ananya@example.com", "password": "AnotherPassword1!"},
    )
    assert dup.status_code == 409

    # Wrong password rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    # Valid login succeeds
    ok_login = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "StrongPass!2026"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["token"]

    # Profile update persists
    upd = client.put(
        "/api/profile",
        headers={"Authorization": f"Bearer {token}"},
        json={"diet": "jain", "allergens": ["dairy", "peanut"], "budget": 750, "city": "Pune"},
    )
    assert upd.status_code == 200
    assert upd.json()["diet"] == "jain"
    assert upd.json()["city"] == "Pune"
    assert upd.json()["budget"] == 750
    assert upd.json()["allergens"] == ["dairy", "peanut"]


def test_protected_endpoint_rejects_missing_tampered_and_expired_tokens(client: TestClient):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/cart").status_code == 401
    assert client.get("/api/orders").status_code == 401
    assert (
        client.get("/api/me", headers={"Authorization": "Bearer not-a-valid-jwt"}).status_code
        == 401
    )
    expired_payload = {
        "sub": "00000000-0000-0000-0000-000000000000",
        "type": "access",
        "iat": int((datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()),
        "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
    }
    expired = jwt.encode(expired_payload, auth.JWT_SECRET_KEY, algorithm=auth.JWT_ALGORITHM)
    assert client.get("/api/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_seed_catalog_filters_distance_and_eta(client: TestClient, db_session: Session):
    first = seed_database(db_session)
    assert first["restaurants_total"] == 120
    assert first["dishes_total"] == 3000
    assert first["intents_total"] == 40

    # Idempotent re-seed
    second = seed_database(db_session)
    assert second["restaurants_added"] == 0 and second["dishes_added"] == 0

    assert db_session.query(Restaurant).filter(Restaurant.id == "R001").first() is not None
    assert db_session.query(Dish).filter(Dish.id == "D0001").first() is not None
    assert db_session.query(Intent).filter(Intent.id == 40).first() is not None

    # Open-only excludes 9 closed kitchens
    open_rests = client.get("/api/restaurants?only_open=true&limit=200").json()
    assert len(open_rests) == 111
    assert all(r["is_open"] for r in open_rests)
    assert all(r["distance_km"] is not None and r["estimated_delivery_minutes"] is not None for r in open_rests)

    # Rating & city & cuisine & ETA filters
    blr = client.get("/api/restaurants?city=Bengaluru&min_rating=4.0&max_eta_minutes=60").json()
    assert all(r["city"] == "Bengaluru" and r["rating"] >= 4.0 and r["estimated_delivery_minutes"] <= 60 for r in blr)

    # Menu dish filters
    dishes = client.get("/api/menu?diet=jain&exclude_allergens=dairy,peanut&max_price=400&only_open=true&limit=200").json()
    assert len(dishes) > 0
    for d in dishes:
        assert d["veg_type"] == "veg" and d["jain_friendly"] is True
        assert d["price"] <= 400 and d["restaurant_is_open"] is True
        assert "dairy" not in d["allergens"] and "peanut" not in d["allergens"]


def test_safety_guardrails_block_closed_allergen_and_diet_violations(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token, _ = _signup(client, "safe@example.com", diet="jain", allergens=["peanut", "dairy"])
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Closed restaurant dish (R013 is closed in official dataset)
    closed_dish = db_session.query(Dish).filter(Dish.restaurant_id == "R013").first()
    assert closed_dish is not None
    r_closed = client.post(
        "/api/cart/items", headers=headers, json={"dish_id": closed_dish.id, "quantity": 1}
    )
    assert r_closed.status_code == 400 and r_closed.json()["code"] == "RESTAURANT_CLOSED"

    # 2. Allergen-containing dish from open restaurant
    open_peanut = (
        db_session.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Dish.veg_type == "veg")
        .all()
    )
    peanut_dish = next(d for d in open_peanut if "peanut" in (d.allergens or []))
    r_allergy = client.post(
        "/api/cart/items", headers=headers, json={"dish_id": peanut_dish.id, "quantity": 1}
    )
    assert r_allergy.status_code == 400 and r_allergy.json()["code"] == "ALLERGEN_CONFLICT"

    # 3. Non-veg dish blocked for jain user
    nonveg_dish = (
        db_session.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Dish.veg_type == "nonveg")
        .first()
    )
    assert nonveg_dish is not None
    assert all(a not in ("peanut", "dairy") for a in (nonveg_dish.allergens or []))
    r_diet = client.post(
        "/api/cart/items", headers=headers, json={"dish_id": nonveg_dish.id, "quantity": 1}
    )
    assert r_diet.status_code == 400 and r_diet.json()["code"] == "DIET_VIOLATION"


def test_cart_preview_confirmation_high_value_lifecycle_and_user_isolation(
    client: TestClient, db_session: Session
):
    seed_database(db_session)
    token_a, _ = _signup(client, "alice@example.com", diet="veg", allergens=[])
    token_b, _ = _signup(client, "bob@example.com", diet="veg", allergens=[])
    h_a = {"Authorization": f"Bearer {token_a}"}
    h_b = {"Authorization": f"Bearer {token_b}"}

    # Add D0001 (₹343, R001 open, veg, no allergens)
    add = client.post("/api/cart/items", headers=h_a, json={"dish_id": "D0001", "quantity": 1})
    assert add.status_code == 200 and add.json()["item_count"] == 1

    # Bob's cart stays empty (isolation)
    assert client.get("/api/cart", headers=h_b).json()["item_count"] == 0

    # Preview generates confirmation_id
    prev = client.post("/api/orders/preview", headers=h_a, json={"delivery_address": "MG Road"})
    assert prev.status_code == 200
    conf_id = prev.json()["confirmation_id"]

    # Bob cannot use Alice's confirmation_id
    steal = client.post("/api/orders", headers=h_b, json={"confirmation_id": conf_id})
    assert steal.status_code == 403

    # Modifying cart invalidates old confirmation_id
    upd = client.put("/api/cart/items/D0001", headers=h_a, json={"quantity": 7})
    assert upd.status_code == 200 and upd.json()["requires_high_value_confirm"] is True
    stale = client.post("/api/orders", headers=h_a, json={"confirmation_id": conf_id})
    assert stale.status_code == 409 and stale.json()["code"] == "CART_MODIFIED"

    # High value (> ₹2,000) requires confirm_high_value=true
    prev2 = client.post("/api/orders/preview", headers=h_a, json={})
    conf2 = prev2.json()["confirmation_id"]
    assert prev2.json()["requires_high_value_confirm"] is True
    blocked = client.post(
        "/api/orders", headers=h_a, json={"confirmation_id": conf2, "confirm_high_value": False}
    )
    assert blocked.status_code == 400 and blocked.json()["code"] == "HIGH_VALUE_CONFIRM_REQUIRED"

    # Confirmed high-value order succeeds and clears cart
    placed = client.post(
        "/api/orders", headers=h_a, json={"confirmation_id": conf2, "confirm_high_value": True}
    )
    assert placed.status_code == 201
    order_id = placed.json()["id"]
    assert placed.json()["status"] == "PLACED"
    assert client.get("/api/cart", headers=h_a).json()["item_count"] == 0

    # Reusing same confirmation_id rejected
    assert (
        client.post(
            "/api/orders", headers=h_a, json={"confirmation_id": conf2, "confirm_high_value": True}
        ).status_code
        == 409
    )

    # Bob cannot track or cancel Alice's order
    assert client.get(f"/api/orders/{order_id}", headers=h_b).status_code == 404
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h_b).status_code == 404

    # Full lifecycle: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    for expected in ("ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"):
        adv = client.post(f"/api/orders/{order_id}/advance", headers=h_a)
        assert adv.status_code == 200 and adv.json()["status"] == expected

    # Delivered order cannot be cancelled
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h_a).status_code == 400

    # Expired confirmation_id rejected
    client.post("/api/cart/items", headers=h_a, json={"dish_id": "D0001", "quantity": 1})
    prev3 = client.post("/api/orders/preview", headers=h_a, json={})
    conf3 = prev3.json()["confirmation_id"]
    row = db_session.query(OrderConfirmation).filter(OrderConfirmation.id == conf3).first()
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()
    exp = client.post("/api/orders", headers=h_a, json={"confirmation_id": conf3})
    assert exp.status_code == 400 and exp.json()["code"] == "CONFIRMATION_EXPIRED"

    # Cancellation works while PLACED
    prev4 = client.post("/api/orders/preview", headers=h_a, json={})
    o2 = client.post("/api/orders", headers=h_a, json={"confirmation_id": prev4.json()["confirmation_id"]})
    assert o2.status_code == 201
    canc = client.post(f"/api/orders/{o2.json()['id']}/cancel", headers=h_a)
    assert canc.status_code == 200 and canc.json()["status"] == "CANCELLED"
