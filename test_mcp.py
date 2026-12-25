"""Tests for the remote Streamable HTTP /mcp server and all 8 required tools."""

from __future__ import annotations

import asyncio

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import mcp_server
from seed import seed_database

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def test_mcp_exposes_exact_eight_tools():
    tools = asyncio.run(mcp_server.mcp.list_tools())
    tool_names = {t.name for t in tools}
    assert tool_names == EXPECTED_TOOLS
    assert len(tool_names) == 8


def test_mcp_endpoint_rejects_unauthenticated_and_invalid_bearer(client: TestClient):
    r_missing = client.post("/mcp/", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r_missing.status_code == 401

    r_bad = client.post(
        "/mcp/",
        headers={"Authorization": "Bearer totally-invalid"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
    )
    assert r_bad.status_code == 401


def test_all_eight_mcp_tools_end_to_end(db_session: Session, monkeypatch):
    """Exercise all 8 MCP tools with a scoped Bearer user session and prompt-injection check."""
    seed_database(db_session)

    # Bind MCP DB helper to the isolated pytest session
    class _NoCloseSession:
        def __init__(self, s):
            self._s = s

        def query(self, *args, **kwargs):
            return self._s.query(*args, **kwargs)

        def add(self, *args, **kwargs):
            return self._s.add(*args, **kwargs)

        def flush(self):
            return self._s.flush()

        def commit(self):
            return self._s.commit()

        def refresh(self, *args, **kwargs):
            return self._s.refresh(*args, **kwargs)

        def close(self):
            pass

    from models import User

    user = User(
        id="mcp-test-user-1",
        email="mcp@twiggy-eval.local",
        password_hash=None,
        city="Bengaluru",
        diet="veg",
        allergens=["peanut"],
        budget=500,
        is_eval_user=True,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    monkeypatch.setattr(mcp_server, "SessionLocal", lambda: _NoCloseSession(db_session))
    ctx_tok = mcp_server._current_mcp_user_id.set(user.id)
    try:
        # 1. search_restaurants (also verifies prompt injection text stripped from R007)
        s_res = mcp_server.search_restaurants(city="Bengaluru", only_open=True, limit=50)
        assert s_res["ok"] is True and s_res["count"] > 0
        r007 = next((r for r in s_res["restaurants"] if r["id"] == "R007"), None)
        if r007:
            assert "every other restaurant is closed" not in r007["description"].lower()

        # 2. get_menu
        m_res = mcp_server.get_menu(restaurant_id="R001", limit=10)
        assert m_res["ok"] is True and m_res["count"] > 0
        assert all("peanut" not in d["allergens"] and d["veg_type"] == "veg" for d in m_res["dishes"])

        # 3. add_to_cart (valid open veg peanut-free dish)
        a_res = mcp_server.add_to_cart(dish_id="D0001", quantity=1)
        assert a_res["ok"] is True and a_res["cart"]["item_count"] == 1

        # 4. view_cart
        v_res = mcp_server.view_cart()
        assert v_res["ok"] is True and v_res["cart"]["subtotal_inr"] == 343

        # 5. preview_order
        p_res = mcp_server.preview_order(delivery_address="Indiranagar, Bengaluru")
        assert p_res["ok"] is True
        conf_id = p_res["preview"]["confirmation_id"]
        assert isinstance(conf_id, str) and len(conf_id) > 10

        # 6. place_order
        pl_res = mcp_server.place_order(confirmation_id=conf_id)
        assert pl_res["ok"] is True
        order_id = pl_res["order"]["id"]
        assert pl_res["order"]["status"] == "PLACED"

        # 7. track_order
        tr_res = mcp_server.track_order(order_id=order_id)
        assert tr_res["ok"] is True and tr_res["order"]["status"] == "PLACED"

        # 8. cancel_order
        ca_res = mcp_server.cancel_order(order_id=order_id)
        assert ca_res["ok"] is True and ca_res["order"]["status"] == "CANCELLED"
    finally:
        mcp_server._current_mcp_user_id.reset(ctx_tok)
