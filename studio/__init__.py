"""Le studio : composer une appli en choisissant des blocs.

Il lit et écrit les mêmes fichiers YAML qu'on écrit à la main (apps/<appli>/…).
Il ne fait rien d'autre : le moteur (engine/) affiche ensuite les pages.

Sécurité — le studio écrit des fichiers, il ne doit jamais être public :
  - il n'est pas enregistré sur Vercel (variable VERCEL) ni si LOOM_STUDIO=0 ;
  - il refuse toute requête qui ne vient pas de la machine elle-même ;
  - il n'écrit que dans apps/, avec des noms filtrés (a-z 0-9 _ -) ;
  - il valide chaque page avec le moteur AVANT de l'écrire.

API (JSON), sous /studio/api :
  GET  catalogue                       les blocs : nom, catégorie, contrat, exemple
  GET  apps                            les applis, leurs pages et leurs sources
  POST apps                            créer une appli        {id, name, brand}
  POST apps/<a>/pages                  créer une page         {id, title, base?}
  GET  apps/<a>/pages/<p>              lire une page          {title, base, header, sidebar, main}
  PUT  apps/<a>/pages/<p>              valider puis enregistrer une page
  GET  apps/<a>/theme  · PUT           le style de l'appli (tenant.yaml, clé theme)
  POST yaml/parse · yaml/dump          édition « avancée » d'un bloc en YAML
  GET  apps/<a>/check                  étape Production : chaque page lue et rendue
  GET  /studio/thumb/<bloc>            vignette du catalogue (blocks/<bloc>/thumb.svg)
"""
import os
from pathlib import Path

import yaml
from flask import Blueprint, abort, jsonify, render_template, request, send_file

from engine import server as engine
from engine.server import COMPONENTS, TENANTS, ZONES, ConfigError, SAFE_NAME
from engine.actions import ACTIONS
from engine.theme import COLORS, DENSITY, FONTS, HEX_COLOR, RADIUS, ThemeError, check_theme

HERE = Path(__file__).parent
LOCAL = {"127.0.0.1", "::1", "localhost"}

bp = Blueprint("studio", __name__, url_prefix="/studio",
               template_folder=str(HERE / "templates"),
               static_folder=str(HERE / "static"), static_url_path="/static")


def register_studio(app, force: bool = False) -> None:
    """`force` : lancé à la main (python app.py), donc forcément en local."""
    if "studio" in app.blueprints:
        return
    if not force and (os.environ.get("VERCEL") or os.environ.get("LOOM_STUDIO") == "0"):
        return  # en ligne : pas de studio
    app.json.sort_keys = False  # garder l'ordre des contrats (component.yaml) dans l'API
    app.register_blueprint(bp)
    # En local, la racine ouvre le studio (en ligne, elle reste sur l'appli de démo).
    app.config["HOME_URL"] = "/studio/"


@bp.before_request
def only_local():
    if request.remote_addr not in LOCAL:
        abort(403)


def fail(message: str, status: int = 400):
    return jsonify(error=message), status


# ── Lecture ────────────────────────────────────────────────────────────

def read(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def app_dir(app_id: str) -> Path:
    if not SAFE_NAME.match(app_id) or not (TENANTS / app_id / "tenant.yaml").exists():
        abort(404)
    return TENANTS / app_id


@bp.get("/")
def home():
    return render_template("studio.html")


@bp.get("/api/catalogue")
def catalogue():
    blocks = []
    for f in sorted(COMPONENTS.glob("*/component.yaml")):
        spec = read(f)
        blocks.append({
            "name": f.parent.name,
            "label": spec.get("label", f.parent.name),
            "category": spec.get("category", "Autres"),
            "description": spec.get("description", ""),
            "props": spec.get("props") or {},
            "fields": spec.get("fields") or {},
            "example": spec.get("example") or {},
            "has_script": (f.parent / "script.js").exists(),
            "thumb": (f.parent / "thumb.svg").exists(),
        })
    return jsonify(blocks=blocks, zones=list(ZONES), actions=sorted(ACTIONS),
                   theme={"colors": list(COLORS), "radius": list(RADIUS),
                          "density": list(DENSITY), "fonts": list(FONTS)})


@bp.get("/api/apps")
def apps():
    out = []
    for d in sorted(p for p in TENANTS.iterdir() if (p / "tenant.yaml").exists()):
        tenant = read(d / "tenant.yaml")
        pages = sorted(p.stem for p in (d / "pages").glob("*.yaml"))
        pages.sort(key=lambda p: p != "home")  # l'accueil en premier
        info = []
        for p in pages:
            content = read(d / "pages" / f"{p}.yaml")
            count = sum(len(s.get("blocks") or []) for z in ZONES for s in (content.get(z) or []) if isinstance(s, dict))
            info.append({"id": p, "title": content.get("title") or p, "base": content.get("base"), "blocks": count})
        out.append({"id": d.name, "name": tenant.get("name", d.name),
                    "brand": (tenant.get("theme") or {}).get("brand"),
                    "pages": pages, "pages_info": info,
                    "sources": sorted((tenant.get("sources") or {}).keys())})
    return jsonify(apps=out)


@bp.get("/api/apps/<app_id>/pages/<page>")
def get_page(app_id, page):
    path = app_dir(app_id) / "pages" / f"{page}.yaml"
    if not SAFE_NAME.match(page) or not path.exists():
        abort(404)
    content = read(path)
    return jsonify(page={"title": content.get("title", ""), "base": content.get("base"),
                         **{z: content.get(z) or [] for z in ZONES}})


# ── Écriture ───────────────────────────────────────────────────────────

def clean_page(body: dict) -> dict:
    """Ne garde que ce qu'une page peut contenir, dans l'ordre de lecture."""
    if not isinstance(body, dict):
        raise ConfigError("Page invalide.")
    page = {"title": str(body.get("title") or "").strip()}
    if body.get("base"):
        page["base"] = body["base"]
    for zone in ZONES:
        sections = body.get(zone) or []
        if not isinstance(sections, list):
            raise ConfigError(f"Zone '{zone}' : doit être une liste de sections.")
        kept = []
        for s in sections:
            if not isinstance(s, dict):
                raise ConfigError(f"Zone '{zone}' : section invalide.")
            section = {"section": s.get("section")}
            if s.get("columns", 1) != 1:
                section["columns"] = s.get("columns")
            section["blocks"] = []
            for b in s.get("blocks") or []:
                if not isinstance(b, dict):
                    raise ConfigError("Bloc invalide.")
                block = {"id": b.get("id"), "component": b.get("component")}
                if b.get("span", 1) != 1:
                    block["span"] = b["span"]
                for key in ("style", "props", "data"):
                    if b.get(key):
                        block[key] = b[key]
                section["blocks"].append(block)
            if section["blocks"]:  # une section vide n'est pas écrite
                kept.append(section)
        if kept:
            page[zone] = kept
    return page


ZONE_TITLES = {"header": "HEADER — barre du haut", "sidebar": "SIDEBAR — colonne de gauche",
               "main": "MAIN — contenu principal"}


def to_yaml(app_id: str, page_id: str, page: dict) -> str:
    """Écrit la page dans le même style que les fichiers faits à la main."""
    dump = lambda data: yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=100)
    lines = [
        "# ═══════════════════════════════════════════════════════════════════",
        f"#  PAGE : {page.get('title') or page_id}   (/{app_id}/{page_id})",
        "#  Écrite par le studio. Elle reste modifiable à la main ; le studio",
        "#  réécrit le fichier à chaque enregistrement (commentaires compris).",
        "# ═══════════════════════════════════════════════════════════════════",
        "",
        dump({"title": page.get("title", "")}).rstrip(),
    ]
    if page.get("base"):
        lines.append(dump({"base": page["base"]}).rstrip())
    for zone in ZONES:
        if not page.get(zone):
            continue
        lines += ["", "", "# " + "─" * 65, f"#  ZONE · {ZONE_TITLES[zone]}", "# " + "─" * 65, f"{zone}:"]
        for i, section in enumerate(page[zone], 1):
            cols = section.get("columns", 1)
            label = f"Section {i} · {section['section']}" + (f" ({cols} colonnes)" if cols > 1 else "")
            lines += ["", f"  # ── {label} " + "─" * max(4, 58 - len(label))]
            lines += ["  " + l if l else l for l in dump([section]).rstrip().splitlines()]
    return "\n".join(lines) + "\n"


@bp.put("/api/apps/<app_id>/pages/<page>")
def save_page(app_id, page):
    d = app_dir(app_id)
    if not SAFE_NAME.match(page) or not (d / "pages" / f"{page}.yaml").exists():
        abort(404)
    try:
        content = clean_page(request.get_json(silent=True))
        engine.load_page(app_id, page, content)          # même validation que l'affichage
    except ConfigError as err:
        return fail(str(err))
    (d / "pages" / f"{page}.yaml").write_text(to_yaml(app_id, page, content), encoding="utf-8")
    return jsonify(ok=True)


@bp.post("/api/apps/<app_id>/pages")
def create_page(app_id):
    d = app_dir(app_id)
    body = request.get_json(silent=True) or {}
    page_id, title, base = body.get("id", ""), str(body.get("title") or "").strip(), body.get("base") or None
    if not SAFE_NAME.match(page_id):
        return fail("Nom de page : lettres minuscules, chiffres, - et _ seulement.")
    if (d / "pages" / f"{page_id}.yaml").exists():
        return fail(f"La page « {page_id} » existe déjà.")
    if base and not (SAFE_NAME.match(base) and (d / "pages" / f"{base}.yaml").exists()):
        return fail("Page de base introuvable.")
    content = {"title": title or page_id}
    if base:
        content["base"] = base  # header et sidebar repris de la base
    else:
        content["header"] = [{"section": "barre", "blocks": [
            {"id": "topbar", "component": "topbar", "props": {"subtitle": "Espace client"}}]}]
    content["main"] = [{"section": "titre", "blocks": [
        {"id": "titre", "component": "page_title", "props": {"title": title or page_id}}]}]
    try:
        engine.load_page(app_id, page_id, content)
    except ConfigError as err:
        return fail(str(err))
    (d / "pages" / f"{page_id}.yaml").write_text(to_yaml(app_id, page_id, content), encoding="utf-8")
    return jsonify(ok=True, id=page_id), 201


@bp.post("/api/apps")
def create_app():
    body = request.get_json(silent=True) or {}
    app_id, name = body.get("id", ""), str(body.get("name") or "").strip()
    brand = body.get("brand") or "#0f5c45"
    if not SAFE_NAME.match(app_id):
        return fail("Identifiant : lettres minuscules, chiffres, - et _ seulement (il devient l'adresse /<id>/).")
    if app_id in {"studio", "static", "blocks", "assets", "api"}:
        return fail(f"« {app_id} » est réservé.")
    if (TENANTS / app_id).exists():
        return fail(f"L'appli « {app_id} » existe déjà.")
    if not name:
        return fail("Donnez un nom à l'appli.")
    if not HEX_COLOR.match(brand):
        return fail("Couleur principale : format #rrggbb.")
    d = TENANTS / app_id
    (d / "pages").mkdir(parents=True)
    (d / "data").mkdir()
    tenant = {"name": name, "theme": {"brand": brand, "on_brand": "#ffffff"}}
    (d / "tenant.yaml").write_text(
        "# Appli créée par le studio. Nom, style et sources de données du client.\n"
        + yaml.safe_dump(tenant, allow_unicode=True, sort_keys=False), encoding="utf-8")
    home = {"title": name,
            "header": [{"section": "barre", "blocks": [
                {"id": "topbar", "component": "topbar", "props": {"subtitle": "Espace client"}}]}],
            "main": [{"section": "titre", "blocks": [
                {"id": "titre", "component": "page_title", "props": {"title": f"Bienvenue sur {name}"}}]}]}
    (d / "pages" / "home.yaml").write_text(to_yaml(app_id, "home", home), encoding="utf-8")
    return jsonify(ok=True, id=app_id), 201


# ── Style de l'appli (tenant.yaml → theme) ─────────────────────────────

@bp.get("/api/apps/<app_id>/theme")
def get_theme(app_id):
    return jsonify(theme=read(app_dir(app_id) / "tenant.yaml").get("theme") or {})


@bp.put("/api/apps/<app_id>/theme")
def save_theme(app_id):
    path = app_dir(app_id) / "tenant.yaml"
    body = request.get_json(silent=True)
    theme = {k: v for k, v in (body or {}).items() if v not in (None, "")} if isinstance(body, dict) else None
    try:
        check_theme(theme, f"{app_id}/tenant.yaml")
    except ThemeError as err:
        return fail(str(err))
    tenant = read(path)
    tenant["theme"] = theme
    if not theme:
        tenant.pop("theme")
    path.write_text("# Nom, style et sources de données du client (réécrit par le studio).\n"
                    + yaml.safe_dump(tenant, allow_unicode=True, sort_keys=False, width=100), encoding="utf-8")
    return jsonify(ok=True)


# ── Édition avancée : un bloc en YAML ──────────────────────────────────

@bp.post("/api/yaml/dump")
def yaml_dump():
    return jsonify(text=yaml.safe_dump(request.get_json(silent=True), allow_unicode=True,
                                       sort_keys=False, width=100))


@bp.post("/api/yaml/parse")
def yaml_parse():
    text = (request.get_json(silent=True) or {}).get("text", "")
    try:
        value = yaml.safe_load(text)
    except yaml.YAMLError as err:
        return fail(f"YAML invalide : {err}".splitlines()[0])
    if not isinstance(value, dict):
        return fail("Le bloc doit être décrit par des clés (props:, data:, style:…).")
    return jsonify(value=value)


# ── Vignettes et production ────────────────────────────────────────────

@bp.get("/thumb/<name>")
def thumb(name):
    path = COMPONENTS / name / "thumb.svg"
    if not SAFE_NAME.match(name) or not path.exists():
        abort(404)
    return send_file(path, mimetype="image/svg+xml", max_age=0)


@bp.get("/api/apps/<app_id>/check")
def check_app(app_id):
    """Vérifie l'appli entière comme le visiteur la verra : chaque page est
    validée puis chaque bloc rendu. Rien n'est écrit."""
    d = app_dir(app_id)
    pages = sorted(p.stem for p in (d / "pages").glob("*.yaml"))
    pages.sort(key=lambda p: p != "home")
    results = []
    for page in pages:
        try:
            data = engine.load_page(app_id, page)
            site = {"name": data["name"], "tenant": app_id, "page": page, "logo": None, "back": None}
            for b in data["blocks"]:
                engine.render_block(b, site)
            results.append({"page": page, "title": data["title"], "ok": True, "blocks": len(data["blocks"]),
                            "components": sorted({b["component"] for b in data["blocks"]})})
        except Exception as err:  # noqa: BLE001 — tout problème de page doit remonter ici, pas en ligne
            results.append({"page": page, "ok": False, "error": str(err)})
    return jsonify(pages=results, ok=all(r["ok"] for r in results))
