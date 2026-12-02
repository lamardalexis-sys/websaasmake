"""Providers de données : ils vont chercher les données d'un client.

1. Les sources sont déclarées une fois, dans tenant.yaml :

       sources:
         dossiers:
           provider: json
           file: dossiers.json       # dans apps/<appli>/data/

2. Un bloc lit une source avec la clé `data:` (voir resolve) :

       data:
         rows:  { from: dossiers }                              # toutes les lignes
         value: { from: dossiers, count: { status: ready } }    # un nombre

Le résultat devient une prop comme une autre : il passe par la même
validation que le YAML (component.yaml), donc une donnée mal formée est
refusée de la même façon.

Ajouter un provider (Google Sheets, API, base…) = écrire une fonction
read(tenant_dir, config) -> list[dict], et si on veut pouvoir ajouter des
lignes depuis une page, append(tenant_dir, config, row). Puis l'ajouter à
PROVIDERS.
"""
import json
import re
from pathlib import Path


class DataError(Exception):
    pass


SAFE_FILE = re.compile(r"^[a-z0-9_-]+\.json$")
MAX_ROWS = 1000  # garde-fou : un formulaire public ne peut pas remplir le disque


# ── Providers ──────────────────────────────────────────────────────────

def json_file(tenant_dir: Path, config: dict) -> Path:
    name = config.get("file", "")
    if not SAFE_FILE.match(name):  # pas de "../", seulement un nom de fichier .json
        raise DataError(f"fichier '{name}' : nom invalide (a-z 0-9 _ - et .json)")
    return tenant_dir / "data" / name


def json_read(tenant_dir: Path, config: dict) -> list[dict]:
    """Lit un fichier JSON de apps/<appli>/data/ : une liste d'objets."""
    path = json_file(tenant_dir, config)
    if not path.exists():
        raise DataError(f"fichier '{path.name}' introuvable dans data/")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as err:
        raise DataError(f"fichier '{path.name}' : JSON invalide, ligne {err.lineno} ({err.msg})") from None
    if not isinstance(data, list):
        raise DataError(f"fichier '{path.name}' : doit contenir une liste [ {{…}}, {{…}} ]")
    return data


def json_append(tenant_dir: Path, config: dict, row: dict) -> None:
    """Ajoute une ligne à la fin du fichier JSON."""
    path = json_file(tenant_dir, config)
    rows = json_read(tenant_dir, config)
    if len(rows) >= MAX_ROWS:
        raise DataError(f"source pleine ({MAX_ROWS} lignes maximum)")
    rows.append(row)
    tmp = path.with_suffix(".tmp")
    try:
        # Écriture dans un fichier temporaire puis remplacement : jamais de JSON à moitié écrit.
        tmp.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        tmp.replace(path)
    except OSError:
        raise DataError("le serveur ne peut pas écrire de fichier (sur Vercel, le disque est en "
                        "lecture seule) : il faut brancher une base de données") from None


# Un provider = une fonction de lecture et, s'il le permet, une d'écriture.
PROVIDERS = {
    "json": {"read": json_read, "append": json_append},
}


# ── Lecture depuis un bloc ─────────────────────────────────────────────

class DataContext:
    """Sources d'un client pour une requête, chacune chargée une seule fois."""

    def __init__(self, tenant_dir: Path, sources: dict):
        self.tenant_dir = tenant_dir
        self.sources = sources or {}
        self.cache = {}

    def source(self, name: str) -> tuple[dict, dict]:
        """Renvoie (config de la source, provider)."""
        config = self.sources.get(name)
        if not isinstance(config, dict):
            raise DataError(f"source '{name}' non déclarée dans tenant.yaml (sources:)")
        provider = PROVIDERS.get(config.get("provider"))
        if provider is None:
            raise DataError(f"source '{name}' : provider inconnu '{config.get('provider')}', "
                            f"possibles : {sorted(PROVIDERS)}")
        return config, provider

    def fields(self, name: str) -> dict:
        """La forme d'une ligne (fields: dans tenant.yaml), pour valider un ajout."""
        fields = self.source(name)[0].get("fields")
        if not isinstance(fields, dict) or not fields:
            raise DataError(f"source '{name}' : déclarez ses 'fields' dans tenant.yaml pour pouvoir y ajouter des lignes")
        return fields

    def append(self, name: str, row: dict) -> None:
        config, provider = self.source(name)
        if "append" not in provider:
            raise DataError(f"source '{name}' : ce provider ne permet pas d'ajouter des lignes")
        provider["append"](self.tenant_dir, config, row)
        self.cache.pop(name, None)

    def rows(self, name: str) -> list[dict]:
        if name not in self.cache:
            config, provider = self.source(name)
            rows = provider["read"](self.tenant_dir, config)
            if not all(isinstance(r, dict) for r in rows):
                raise DataError(f"source '{name}' : chaque ligne doit être un ensemble champ: valeur")
            self.cache[name] = rows
        return self.cache[name]

    def resolve(self, query: dict):
        """Une requête de bloc. Mots-clés possibles :
        from   la source à lire (obligatoire)
        where  ne garder que les lignes où les champs ont ces valeurs
        count  renvoie le nombre de lignes qui correspondent (texte)
        pick   renomme les champs : { champ_du_bloc: colonne_de_la_source }
        """
        if not isinstance(query, dict) or "from" not in query:
            raise DataError("chaque entrée de data: doit avoir la forme { from: <source>, … }")
        unknown = set(query) - {"from", "where", "count", "pick"}
        if unknown:
            raise DataError(f"mot-clé inconnu {sorted(unknown)} (possibles : from, where, count, pick)")

        rows = [r for r in self.rows(query["from"]) if matches(r, query.get("where"))]

        if "count" in query:
            return str(sum(1 for r in rows if matches(r, query["count"])))

        pick = query.get("pick")
        if pick is not None:
            if not isinstance(pick, dict):
                raise DataError("'pick' doit être de la forme { champ: colonne }")
            rows = [{field: r[col] for field, col in pick.items() if col in r} for r in rows]
        return [dict(r) for r in rows]  # copies : la validation ne modifie pas le cache


def matches(row: dict, condition) -> bool:
    if condition in (None, {}):
        return True
    if not isinstance(condition, dict):
        raise DataError("'where' et 'count' doivent être de la forme { champ: valeur }")
    return all(str(row.get(k, "")) == str(v) for k, v in condition.items())
