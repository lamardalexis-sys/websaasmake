"""Le studio : API qui lit et écrit les pages, toujours validées par le moteur."""
import shutil

import pytest
import yaml

import studio
from engine import server
from app import app  # moteur + studio, comme en local


@pytest.fixture
def apps_dir(tmp_path, monkeypatch):
    """Une copie de apps/ : les tests écrivent des fichiers."""
    shutil.copytree(server.TENANTS / "demo", tmp_path / "demo")
    monkeypatch.setattr(server, "TENANTS", tmp_path)
    monkeypatch.setattr(studio, "TENANTS", tmp_path)
    return tmp_path


@pytest.fixture
def client():
    return app.test_client()


def test_catalogue_lists_every_block_in_contract_order(client):
    data = client.get("/studio/api/catalogue").get_json()
    names = {b["name"] for b in data["blocks"]}
    assert len(names) == len(list(server.COMPONENTS.glob("*/component.yaml")))
    kpi = next(b for b in data["blocks"] if b["name"] == "kpi_card")
    assert list(kpi["props"])[:2] == ["label", "value"]  # ordre du component.yaml
    assert "prepare_note" in data["actions"]


def test_page_roundtrip_keeps_the_page_valid(client, apps_dir):
    page = client.get("/studio/api/apps/demo/pages/dossier-arvel").get_json()["page"]
    assert client.put("/studio/api/apps/demo/pages/dossier-arvel", json=page).status_code == 200
    assert client.get("/demo/dossier-arvel").status_code == 200
    text = (apps_dir / "demo" / "pages" / "dossier-arvel.yaml").read_text(encoding="utf-8")
    assert "ZONE · MAIN" in text and "Section 1 ·" in text


def test_invalid_page_is_refused_and_file_untouched(client, apps_dir):
    path = apps_dir / "demo" / "pages" / "home.yaml"
    before = path.read_text(encoding="utf-8")
    page = client.get("/studio/api/apps/demo/pages/home").get_json()["page"]
    page["main"].append({"section": "x", "blocks": [{"id": "k", "component": "kpi_card", "props": {}}]})
    res = client.put("/studio/api/apps/demo/pages/home", json=page)
    assert res.status_code == 400 and "label" in res.get_json()["error"]
    assert path.read_text(encoding="utf-8") == before


def test_unknown_keys_are_dropped(client, apps_dir):
    page = client.get("/studio/api/apps/demo/pages/home").get_json()["page"]
    page["evil"] = "x"
    page["main"][0]["blocks"][0]["html"] = "<script>"
    assert client.put("/studio/api/apps/demo/pages/home", json=page).status_code == 200
    saved = yaml.safe_load((apps_dir / "demo" / "pages" / "home.yaml").read_text(encoding="utf-8"))
    assert "evil" not in saved and "html" not in saved["main"][0]["blocks"][0]


def test_every_catalogue_example_can_be_added_to_a_page(client, apps_dir):
    blocks = client.get("/studio/api/catalogue").get_json()["blocks"]
    page = client.get("/studio/api/apps/demo/pages/home").get_json()["page"]
    for i, b in enumerate(blocks):
        page["main"].append({"section": f"s{i}", "blocks": [{"id": f"b{i}", "component": b["name"], "props": b["example"]}]})
    res = client.put("/studio/api/apps/demo/pages/home", json=page)
    assert res.status_code == 200, res.get_json()
    assert client.get("/demo/").status_code == 200


def test_create_app_then_page_with_base(client, apps_dir):
    res = client.post("/studio/api/apps", json={"id": "martin", "name": "Cabinet Martin", "brand": "#aa3300"})
    assert res.status_code == 201
    assert client.get("/martin/").status_code == 200
    res = client.post("/studio/api/apps/martin/pages", json={"id": "stats", "title": "Stats", "base": "home"})
    assert res.status_code == 201
    assert client.get("/martin/stats").status_code == 200
    apps = client.get("/studio/api/apps").get_json()["apps"]
    assert next(a for a in apps if a["id"] == "martin")["pages"] == ["home", "stats"]


@pytest.mark.parametrize("body", [
    {"id": "../x", "name": "X"}, {"id": "studio", "name": "X"}, {"id": "demo", "name": "X"},
    {"id": "ok", "name": ""}, {"id": "ok", "name": "X", "brand": "red; x"},
])
def test_create_app_rejects_bad_input(client, apps_dir, body):
    assert client.post("/studio/api/apps", json=body).status_code == 400


def test_theme_is_checked_before_writing(client, apps_dir):
    assert client.put("/studio/api/apps/demo/theme", json={"brand": "url(x)"}).status_code == 400
    assert client.put("/studio/api/apps/demo/theme", json={"brand": "#112233", "radius": "large"}).status_code == 200
    tenant = yaml.safe_load((apps_dir / "demo" / "tenant.yaml").read_text(encoding="utf-8"))
    assert tenant["theme"] == {"brand": "#112233", "radius": "large"} and tenant["sources"]


def test_studio_refuses_remote_requests(client):
    res = client.get("/studio/api/apps", environ_base={"REMOTE_ADDR": "203.0.113.7"})
    assert res.status_code == 403


def test_studio_is_not_registered_online(monkeypatch):
    from flask import Flask
    monkeypatch.setenv("VERCEL", "1")
    online = Flask("online")
    studio.register_studio(online)
    assert "studio" not in online.blueprints


def test_local_root_opens_the_studio(client):
    res = client.get("/")
    assert res.status_code == 302 and res.headers["Location"].endswith("/studio/")


def test_every_block_has_a_thumbnail(client):
    for f in server.COMPONENTS.glob("*/component.yaml"):
        res = client.get(f"/studio/thumb/{f.parent.name}")
        assert res.status_code == 200 and res.mimetype == "image/svg+xml", f.parent.name
        assert b"<script" not in res.data
    assert client.get("/studio/thumb/..%2Fengine").status_code == 404


def test_production_check_reads_every_page(client, apps_dir):
    data = client.get("/studio/api/apps/demo/check").get_json()
    assert data["ok"] and len(data["pages"]) == 5 and data["pages"][0]["page"] == "home"
    (apps_dir / "demo" / "pages" / "cassee.yaml").write_text("title: X\nmain: 3\n", encoding="utf-8")
    data = client.get("/studio/api/apps/demo/check").get_json()
    broken = next(p for p in data["pages"] if p["page"] == "cassee")
    assert not data["ok"] and not broken["ok"] and broken["error"]
