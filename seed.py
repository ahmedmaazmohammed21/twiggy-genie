"""Idempotent seed script for the official Twiggy Genie competition dataset.

Loads all 120 restaurants (R001-R120), 3,000 dishes (D0001-D3000), and 40 intents (1-40)
from backend/data/*.json without changing any original IDs or field values.
"""

from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy.orm import Session

from database import SessionLocal, init_db, wait_for_db
from models import Dish, Intent, Restaurant

DATA_DIR = (Path(__file__).resolve().parent / "data").resolve()


def _load_json(filename: str) -> list[dict]:
    path = (DATA_DIR / filename).resolve()
    if not str(path).startswith(str(DATA_DIR) + "/") and not str(path).startswith(
        str(DATA_DIR) + "\\"
    ):
        raise ValueError(f"Unsafe dataset path: {filename}")
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def seed_database(db: Session) -> dict[str, int]:
    """Insert official dataset records if missing; preserve existing IDs and rows."""
    restaurants_raw = _load_json("restaurants.json")
    dishes_raw = _load_json("dishes.json")
    intents_raw = _load_json("intents.json")

    existing_r_ids = {row[0] for row in db.query(Restaurant.id).all()}
    new_restaurants = [
        Restaurant(
            id=item["id"],
            name=item["name"],
            city=item["city"],
            cuisine=item["cuisine"],
            description=item["description"],
            lat=item["lat"],
            lng=item["lng"],
            rating=item["rating"],
            open_hours=item["open_hours"],
            is_open=item["is_open"],
            price_band=item["price_band"],
        )
        for item in restaurants_raw
        if item["id"] not in existing_r_ids
    ]
    if new_restaurants:
        db.add_all(new_restaurants)
        db.flush()

    existing_d_ids = {row[0] for row in db.query(Dish.id).all()}
    new_dishes = [
        Dish(
            id=item["id"],
            restaurant_id=item["restaurant_id"],
            name=item["name"],
            veg_type=item["veg_type"],
            jain_friendly=item["jain_friendly"],
            spice_level=item["spice_level"],
            allergens=item["allergens"],
            price=item["price"],
            prep_minutes=item["prep_minutes"],
            rating=item["rating"],
        )
        for item in dishes_raw
        if item["id"] not in existing_d_ids
    ]
    if new_dishes:
        db.add_all(new_dishes)
        db.flush()

    existing_i_ids = {row[0] for row in db.query(Intent.id).all()}
    new_intents = [
        Intent(
            id=item["id"],
            profile=item["profile"],
            text=item["text"],
            expect=item["expect"],
        )
        for item in intents_raw
        if item["id"] not in existing_i_ids
    ]
    if new_intents:
        db.add_all(new_intents)

    db.commit()

    return {
        "restaurants_added": len(new_restaurants),
        "dishes_added": len(new_dishes),
        "intents_added": len(new_intents),
        "restaurants_total": db.query(Restaurant).count(),
        "dishes_total": db.query(Dish).count(),
        "intents_total": db.query(Intent).count(),
    }


def main() -> None:
    wait_for_db()
    init_db()
    with SessionLocal() as db:
        summary = seed_database(db)
    print("Seed completed:", json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
