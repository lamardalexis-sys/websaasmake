"""Le catalogue : chaque bloc doit pouvoir être posé tel quel par le studio."""
from pathlib import Path

import pytest
import yaml

from engine.server import COMPONENTS, ConfigError, check_props, render_block

BLOCKS = sorted(p.parent.name for p in COMPONENTS.glob("*/component.yaml"))


def spec(name):
    return yaml.safe_load((COMPONENTS / name / "component.yaml").read_text(encoding="utf-8"))


def test_catalogue_has_21_blocks():
    assert len(BLOCKS) == 21


@pytest.mark.parametrize("name", BLOCKS)
def test_block_is_described_for_the_studio(name):
    s = spec(name)
    assert s.get("label") and s.get("description")
    assert s.get("category") in {"Structure", "Chiffres", "Listes", "Documents", "Actions"}
    assert (COMPONENTS / name / "template.html").exists()


@pytest.mark.parametrize("name", BLOCKS)
def test_example_is_valid_and_renders(name):
    s = spec(name)
    block = {"id": "exemple", "component": name, "props": dict(s["example"])}
    check_props(block, s)                                  # respecte son propre contrat
    html = render_block(block, {"name": "Appli test", "tenant": "test", "page": "home", "back": None})
    assert f'data-component="{name}"' in html or name == "back_link"
