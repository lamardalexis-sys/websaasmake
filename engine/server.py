"""Moteur : lit les YAML d'une appli et rend ses pages.

URL /<appli>/<page>  ->  apps/<appli>/tenant.yaml
                         apps/<appli>/pages/<page>.yaml
Les blocs viennent de blocks/<bloc>/ (contrat, HTML, CSS, JS).
"""
import copy
import hashlib
import inspect
import json
import os
import re
from pathlib import Path

import yaml
from flask import Flask, Response, abort, jsonify, redirect, render_template, request, send_from_directory
from markupsafe import Markup

from .actions import ACTIONS, ActionError
from .providers import DataContext, DataError
from .theme import ThemeError, check_theme, css_vars, font_url

ENGINE = Path(__file__).parent       # engine/   le moteur
ROOT = ENGINE.parent                 # racine du projet
TENANTS = ROOT / "apps"              # apps/     une appli par client
COMPONENTS = ROOT / "blocks"         # blocks/   le catalogue de blocs

# Sécurité : ce qui vient de l'URL ou du YAML doit avoir une forme connue.
SAFE_NAME = re.compile(r"^[a-z0-9_-]+$")    # pas de "../" vers d'autres dossiers
SAFE_IMAGE = re.compile(r"^[a-z0-9_-]+\.(png|jpg|jpeg|webp)$")  # logo : pas de SVG (peut contenir du script)

# Les 3 zones d'une page, dans l'ordre :  ┌──────── header ────────┐
#                                         ├ sidebar ┬──── main ────┤
#                                         └─────────┴──────────────┘
ZONES = ("header", "sidebar", "main")

app = Flask(__name__, static_folder=str(ROOT / "public" / "static"), static_url_path="/static")


# ── Cache ─────────────────────────────────────────────────────────────
# Une page et ses fichiers CSS/JS doivent toujours venir de la même version.
# 1. La page HTML n'est jamais gardée en cache.
# 2. Chaque fichier est appelé avec l'empreinte de son contenu (?v=…) :
#    s'il change, son adresse change, l'ancien ne peut pas être réutilisé.

_versions = {}


# Sur Vercel, les fichiers de public/ partent sur le CDN et ne sont pas lisibles
# par le serveur : on prend alors l'identifiant du déploiement, qui change à
# chaque mise en ligne.
DEPLOY_VERSION = (os.environ.get("VERCEL_DEPLOYMENT_ID") or os.environ.get("VERCEL_GIT_COMMIT_SHA") or "dev")[-8:]


def asset_url(url: str, path: Path) -> str:
    """'/static/base.css' -> '/static/base.css?v=3f2a91c0' (empreinte du contenu)."""
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return f"{url}?v={DEPLOY_VERSION}"
    cached = _versions.get(path)
    if not cached or cached[0] != mtime:
        cached = (mtime, hashlib.sha256(path.read_bytes()).hexdigest()[:8])
        _versions[path] = cached
    return f"{url}?v={cached[1]}"


app.jinja_env.globals["static_url"] = lambda name: asset_url(f"/static/{name}", ROOT / "public" / "static" / name)
app.jinja_env.globals["component_url"] = lambda comp, name: asset_url(f"/blocks/{comp}/{name}", COMPONENTS / comp / name)


@app.after_request
def no_cache_for_pages(response):
    if response.mimetype == "text/html":
        response.headers["Cache-Control"] = "no-store"
    return response


class ConfigError(Exception):
    """Un YAML est faux : on l'affiche clairement au lieu de casser en silence."""


def read_yaml(path: Path) -> dict:
    if not path.exists():
        abort(404)
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def load_page(tenant: str, page: str, content: dict | None = None) -> dict:
    """Lit et valide une page. `content` : valider un contenu pas encore
    enregistré (le studio vérifie avant d'écrire le fichier)."""
    if not (SAFE_NAME.match(tenant) and SAFE_NAME.match(page)):
        abort(404)

    client = read_yaml(TENANTS / tenant / "tenant.yaml")
    if content is None:
        content = read_yaml(TENANTS / tenant / "pages" / f"{page}.yaml")
    else:
        content = copy.deepcopy(content)  # la validation complète les blocs : on garde l'original intact
    if not isinstance(content, dict):
        raise ConfigError(f"{page}.yaml : le fichier doit décrire une page (title, header, sidebar, main)")

    # Style : app (theme.yaml) puis client (tenant.yaml) ; le bloc surcharge ensuite.
    try:
        theme = {**check_theme(read_yaml(ENGINE / "theme.yaml"), "engine/theme.yaml"),
                 **check_theme(client.get("theme"), f"{tenant}/tenant.yaml")}
    except ThemeError as err:
        raise ConfigError(str(err)) from None

    logo = client.get("logo")
    if logo is not None and not (isinstance(logo, str) and SAFE_IMAGE.match(logo)
                                 and (TENANTS / tenant / "assets" / logo).exists()):
        raise ConfigError(f"{tenant}/tenant.yaml : logo '{logo}' introuvable dans assets/ (png, jpg ou webp)")

    unknown = set(content) - {"title", "base", *ZONES}
    if unknown:
        raise ConfigError(f"{page}.yaml : zone inconnue {sorted(unknown)}, zones possibles : {ZONES}")

    # `base: <page>` : les zones que cette page ne définit pas viennent de la
    # page de base (ex. header et sidebar communs à toutes les pages d'un dossier).
    inherited = {}
    base = content.get("base")
    if base is not None:
        if not (isinstance(base, str) and SAFE_NAME.match(base)) or base == page:
            raise ConfigError(f"{page}.yaml : base '{base}' invalide")
        base_content = read_yaml(TENANTS / tenant / "pages" / f"{base}.yaml")
        if "base" in base_content:
            raise ConfigError(f"{page}.yaml : la page de base '{base}' ne peut pas avoir elle-même de base")
        inherited = {z: copy.deepcopy(base_content[z]) for z in ZONES if z not in content and base_content.get(z)}

    # Toujours 3 niveaux : zone → sections (rangées) → blocs.
    data = DataContext(TENANTS / tenant, client.get("sources"))
    zones, seen = {}, set()
    for zone in ZONES:
        zones[zone] = content.get(zone) or inherited.get(zone) or []
        if not isinstance(zones[zone], list):
            raise ConfigError(f"Zone '{zone}' : doit être une liste de sections")
        for section in zones[zone]:
            check_section(section, zone, seen, data)

    blocks = [b for z in ZONES for s in zones[z] for b in s["blocks"]]
    own = [b for z in ZONES if z not in inherited for s in zones[z] for b in s["blocks"]]
    for b in own:  # `follow` doit viser un bloc de la même page (zones héritées : pas obligatoire)
        target = b["props"].get("follow")
        if target is not None and target not in seen:
            raise ConfigError(f"Bloc '{b['id']}' : follow vise '{target}', qui n'est pas sur la page")
    return {"tenant": tenant, "page": page, "name": client.get("name", tenant), "logo": logo,
            "theme_css": Markup(css_vars(theme)),  # valeurs filtrées par theme.py (liste fermée, #hex)
            "font_url": font_url(theme),
            "title": content.get("title", ""), "zones": zones, "blocks": blocks}


def check_section(section: dict, zone: str, seen: set, data: DataContext) -> None:
    """Une section = une rangée de blocs sur N colonnes (1 par défaut)."""
    if not isinstance(section, dict) or not section.get("section"):
        raise ConfigError(f"Zone '{zone}' : chaque élément doit commencer par 'section: <nom>'")
    where = f"Section '{section['section']}'"
    unknown = set(section) - {"section", "columns", "blocks"}
    if unknown:
        raise ConfigError(f"{where} : clé inconnue {sorted(unknown)} (possibles : section, columns, blocks)")

    columns = section.setdefault("columns", 1)
    if not isinstance(columns, int) or not 1 <= columns <= 4:
        raise ConfigError(f"{where} : 'columns' doit être un nombre de 1 à 4")
    if not isinstance(section.get("blocks"), list) or not section["blocks"]:
        raise ConfigError(f"{where} : 'blocks' doit être une liste non vide")

    for block in section["blocks"]:
        block_id = block.get("id")
        if not block_id or block_id in seen:
            raise ConfigError(f"{where} : chaque bloc doit avoir un id unique ('{block_id}')")
        seen.add(block_id)
        unknown = set(block) - {"id", "component", "props", "span", "data", "style"}
        if unknown:
            raise ConfigError(f"Bloc '{block_id}' : clé inconnue {sorted(unknown)}")
        try:  # style propre à ce bloc : mêmes jetons que le thème, sans la police
            block["style_css"] = css_vars(check_theme(block.get("style"), f"Bloc '{block_id}', style", allow_font=False))
        except ThemeError as err:
            raise ConfigError(str(err)) from None
        fill_from_data(block, data)
        span = block.setdefault("span", 1)  # nombre de colonnes occupées
        if not isinstance(span, int) or not 1 <= span <= columns:
            raise ConfigError(f"Bloc '{block_id}' : 'span' doit être un nombre de 1 à {columns}")
        name = block.get("component", "")
        if not SAFE_NAME.match(name) or not (COMPONENTS / name).is_dir():
            raise ConfigError(f"Bloc '{block_id}' : composant inconnu '{name}'")
        check_props(block, read_yaml(COMPONENTS / name / "component.yaml"))


def fill_from_data(block: dict, data: DataContext) -> None:
    """`data:` remplit des props depuis une source (voir providers.py).
    Le résultat est ensuite validé comme une prop écrite à la main."""
    queries = block.get("data")
    if not queries:
        return
    if not isinstance(queries, dict):
        raise ConfigError(f"Bloc '{block['id']}' : 'data' doit être de la forme {{ prop: {{ from: … }} }}")
    props = block.setdefault("props", {})
    for prop, query in queries.items():
        if prop in props:
            raise ConfigError(f"Bloc '{block['id']}' : '{prop}' est à la fois dans props et dans data")
        try:
            props[prop] = data.resolve(query)
        except DataError as err:
            raise ConfigError(f"Bloc '{block['id']}', data '{prop}' : {err}") from None


def check_values(values: dict, rules: dict, where: str, rows_rules: dict) -> None:
    """Vérifie un dict de valeurs contre des règles du type
    `title: required`, `rows: required list`, `progress: optional number`."""
    if not isinstance(values, dict):
        raise ConfigError(f"{where} : doit être une liste de champs (clé: valeur)")

    for key, value in values.items():
        if key not in rules:
            raise ConfigError(f"{where} : champ inconnu '{key}'")
        kind = rules[key].split()[-1]  # "required list" -> "list"
        if kind == "list":
            if not isinstance(value, list):
                raise ConfigError(f"{where} : '{key}' doit être une liste")
            for i, item in enumerate(value, 1):
                check_values(item, rows_rules, f"{where}, {key} n°{i}", {})
        elif kind == "number":
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise ConfigError(f"{where} : '{key}' doit être un nombre")
        elif kind == "page":
            # Lien vers une page du même client : un nom simple, jamais une URL.
            if not isinstance(value, str) or not SAFE_NAME.match(value):
                raise ConfigError(f"{where} : '{key}' doit être un nom de page (a-z 0-9 _ -)")
        elif not isinstance(value, str):
            raise ConfigError(f"{where} : '{key}' doit être un texte")

    for key, rule in rules.items():
        if rule.startswith("required") and key not in values:
            raise ConfigError(f"{where} : champ obligatoire manquant '{key}'")


def check_props(block: dict, spec: dict) -> None:
    """Compare les props du bloc au contrat du composant (component.yaml).
    `fields` décrit les champs autorisés dans chaque ligne d'une prop `list`."""
    props = block.setdefault("props", {})
    check_values(props, spec.get("props", {}), f"Bloc '{block.get('id')}'", spec.get("fields", {}))


def render_block(block: dict, site: dict | None = None) -> Markup:
    source = (COMPONENTS / block["component"] / "template.html").read_text(encoding="utf-8")
    # from_string + autoescape : le texte des props est échappé, pas de HTML injecté.
    template = app.jinja_env.from_string(source)
    # `site` donne au bloc le nom du client (ex. pour la barre du haut).
    return Markup(template.render(block=block, props=block["props"], site=site or {}))


@app.errorhandler(ConfigError)
def config_error(err):
    return f"Erreur de configuration YAML : {err}", 500, {"Content-Type": "text/plain; charset=utf-8"}


@app.get("/")
def home():
    # HOME_URL : posé par le studio en local ; sinon l'appli par défaut.
    return redirect(app.config.get("HOME_URL") or f"/{os.environ.get('DEFAULT_TENANT', 'demo')}/")


@app.get("/<tenant>/")
@app.get("/<tenant>/<page>")
def show_page(tenant, page="home"):
    data = load_page(tenant, page)
    # Composants présents sur la page : on ne charge que leur CSS/JS, s'ils existent.
    used = [{"name": n, "css": (COMPONENTS / n / "style.css").exists(), "js": (COMPONENTS / n / "script.js").exists()}
            for n in dict.fromkeys(b["component"] for b in data["blocks"])]
    site = {"name": data["name"], "tenant": tenant, "page": page,
            "logo": f"/assets/{tenant}/{data['logo']}" if data["logo"] else None,
            "back": back_target(tenant, page)}
    for sections in data["zones"].values():
        for section in sections:
            for block in section["blocks"]:
                block["html"] = render_block(block, site)
    return render_template("page.html", **data, used=used)


def back_target(tenant: str, page: str):
    """Retour contextuel : d'où vient-on ? (?from=<page>&at=<bloc>)

    Un lien qui veut un retour ajoute ces deux paramètres (ex. « Voir ces comptes
    dans la balance » depuis un chiffre clé). On ne les garde que s'ils
    désignent une page existante de ce client : jamais une adresse externe.
    """
    origin, at = request.args.get("from", ""), request.args.get("at", "")
    if not SAFE_NAME.match(origin) or origin == page:
        return None
    if not (TENANTS / tenant / "pages" / f"{origin}.yaml").exists():
        return None
    url = f"/{tenant}/{origin}"
    if SAFE_NAME.match(at):
        url += f"#bloc-{at}"
    return {"page": origin, "url": url}


@app.get("/blocks/<name>/<file>")
def component_file(name, file):
    # Seuls ces deux fichiers sont publics (jamais component.yaml ni template.html).
    if file not in ("style.css", "script.js") or not SAFE_NAME.match(name):
        abort(404)
    return send_from_directory(COMPONENTS / name, file)


@app.get("/assets/<tenant>/<file>")
def tenant_asset(tenant, file):
    # Images du client (logo…) : nom simple, format image, jamais de SVG.
    if not (SAFE_NAME.match(tenant) and SAFE_IMAGE.match(file)):
        abort(404)
    return send_from_directory(TENANTS / tenant / "assets", file)


@app.post("/api/<tenant>/<page>/<block_id>")
def run_action(tenant, page, block_id):
    data = load_page(tenant, page)
    block = next((b for b in data["blocks"] if b.get("id") == block_id), None)
    if block is None:
        abort(404)
    # L'action vient du YAML, pas du navigateur : on ne peut lancer que ce qui est prévu.
    action = ACTIONS.get(block["props"].get("action"))
    if action is None:
        return jsonify(error="Action non déclarée"), 400

    def validate(values, rules, where):
        check_values(values, rules, where, {})

    ctx = {"client": data["name"], "block": block, "payload": request.get_json(silent=True) or {},
           "data": DataContext(TENANTS / tenant, read_yaml(TENANTS / tenant / "tenant.yaml").get("sources")),
           "validate": validate}
    try:
        result = action(ctx)
    except (ActionError, ConfigError, DataError) as err:
        # Message lisible pour l'utilisateur ; on retire le préfixe technique.
        return jsonify(error=str(err).replace("Nouvelle ligne : ", "")), 400

    if not inspect.isgenerator(result):
        return jsonify(result)  # action courte : une seule réponse

    # Action longue (elle utilise `yield`) : chaque étape part vers le navigateur
    # dès qu'elle est prête, une ligne JSON par événement. On reste sur la page.
    def stream():
        try:
            for event in result:
                yield json.dumps(event, ensure_ascii=False) + "\n"
        except (ActionError, ConfigError, DataError) as err:
            yield json.dumps({"type": "error", "message": str(err)}, ensure_ascii=False) + "\n"

    return Response(stream(), mimetype="application/x-ndjson",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
