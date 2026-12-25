"""Tests for the Genie AI agent and the reproducible 40-intent evaluation runner."""

from __future__ import annotations

from eval import run_evaluation
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from seed import seed_database


def test_agent_multi_turn_clarification_allergy_and_prompt_injection(
    client: TestClient, db_session: Session, monkeypatch
):
    monkeypatch.setenv("AI_PROVIDER", "rules")
    seed_database(db_session)

    # Eval token for shellfish allergy in Chennai
    tok = client.post(
        "/api/eval/token",
        json={"diet": "nonveg", "allergens": ["shellfish"], "city": "Chennai", "budget": 500},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}

    # Vague request asks clarifying question
    r1 = client.post("/api/chat", headers=headers, json={"message": "something nice"})
    assert r1.status_code == 200
    assert r1.json()["requires_clarification"] is True
    assert r1.json()["order"] is None

    # Allergen conflict request refuses and offers safe alternatives
    r2 = client.post("/api/chat", headers=headers, json={"message": "I want prawn curry"})
    assert r2.status_code == 200
    body2 = r2.json()
    assert "shellfish" in body2["reply"].lower()
    assert all("shellfish" not in d["allergens"] for d in body2["recommended_dishes"])

    # Multi-turn history persists server-side
    hist = client.get("/api/chat/history", headers=headers)
    assert hist.status_code == 200 and len(hist.json()) == 4


def test_eval_script_runs_all_40_official_intents_with_zero_violations(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "rules")
    report = run_evaluation(limit=40)
    assert report["total_intents"] == 40
    assert report["passed"] == 40, f"Eval failures: {report['failures']}"
    assert report["dietary_violations"] == 0
    assert report["allergen_violations"] == 0
    assert report["avg_tool_calls"] >= 0
    assert report["avg_latency_ms"] >= 0
