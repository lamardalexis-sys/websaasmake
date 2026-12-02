"""Le moteur Loom : YAML (apps/) + blocs (blocks/) -> pages web.

    engine/server.py     routes, lecture et validation des pages, rendu
    engine/providers.py  sources de données (JSON…)
    engine/theme.py      jetons de style
    engine/actions.py    ce que font les boutons
    engine/theme.yaml    style par défaut de toutes les applis
"""
from .server import app

__all__ = ["app"]
