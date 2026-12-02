"""Style : un seul vocabulaire de jetons, sur 3 étages.

  theme.yaml            style de l'app (toutes les valeurs)
  tenant.yaml theme:    style du client (surcharge)
  bloc style:           style d'un bloc (surcharge, sans la police)

Chaque jeton devient une variable CSS (--brand, --radius, --pad…). Les
composants n'utilisent que ces variables : un style change sans toucher
à leur CSS.

Sécurité : les valeurs finissent dans du CSS, donc on n'accepte que des
couleurs #rrggbb ou des mots d'une liste fermée. Rien d'autre.
"""
import re

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")

# jeton YAML -> variable CSS
COLORS = {
    "brand": "--brand", "on_brand": "--on-brand", "accent": "--accent", "success": "--success",
    "danger": "--danger", "background": "--background", "surface": "--surface",
    "text": "--text", "muted": "--muted", "border": "--border",
    # Couleurs de série : identité des pièces et des courbes (N, N-1…)
    "series1": "--series-1", "series2": "--series-2", "series3": "--series-3", "series4": "--series-4",
}

# Mots autorisés -> valeurs CSS
RADIUS = {          # (--radius des blocs, --radius-sm des boutons et champs)
    "none": ("0px", "0px"), "small": ("6px", "4px"),
    "medium": ("12px", "8px"), "large": ("20px", "12px"),
}
DENSITY = {         # (--pad intérieur des blocs, --gap entre les blocs)
    "compact": ("14px", "12px"), "normal": ("20px", "16px"), "comfortable": ("28px", "22px"),
}
FONTS = {           # (pile CSS, famille Google Fonts à charger ou None)
    "system": ('system-ui, -apple-system, "Segoe UI", sans-serif', None),
    "inter": ('"Inter", system-ui, sans-serif', "Inter:wght@400;500;600;700"),
    "source-sans": ('"Source Sans 3", system-ui, sans-serif', "Source+Sans+3:wght@400;500;600;700"),
    "dm-sans": ('"DM Sans", system-ui, sans-serif', "DM+Sans:wght@400;500;600;700"),
    "serif": ('Georgia, "Times New Roman", serif', None),
}
CHOICES = {"radius": RADIUS, "density": DENSITY, "font": FONTS}


class ThemeError(Exception):
    pass


def check_theme(theme, where: str, allow_font: bool = True) -> dict:
    """Vérifie un ensemble de jetons ; renvoie un dict propre."""
    if theme in (None, {}):
        return {}
    if not isinstance(theme, dict):
        raise ThemeError(f"{where} : le style doit être de la forme {{ jeton: valeur }}")
    allowed = set(COLORS) | set(CHOICES)
    if not allow_font:
        allowed.discard("font")
    for key, value in theme.items():
        if key not in allowed:
            raise ThemeError(f"{where} : jeton inconnu '{key}', possibles : {sorted(allowed)}")
        if key in COLORS:
            if not (isinstance(value, str) and HEX_COLOR.match(value)):
                raise ThemeError(f"{where} : '{key}' doit être une couleur #rrggbb")
        elif value not in CHOICES[key]:
            raise ThemeError(f"{where} : '{key}' doit valoir {' · '.join(CHOICES[key])}")
    return dict(theme)


def css_vars(theme: dict) -> str:
    """Jetons -> déclarations CSS, ex. '--brand: #0f5c45; --radius: 12px;'."""
    out = []
    for key, value in theme.items():
        if key in COLORS:
            out.append(f"{COLORS[key]}: {value};")
        elif key == "radius":
            out += [f"--radius: {RADIUS[value][0]};", f"--radius-sm: {RADIUS[value][1]};"]
        elif key == "density":
            out += [f"--pad: {DENSITY[value][0]};", f"--gap: {DENSITY[value][1]};"]
        elif key == "font":
            out.append(f"--font: {FONTS[value][0]};")
    return " ".join(out)


def font_url(theme: dict):
    family = FONTS.get(theme.get("font", "system"), FONTS["system"])[1]
    return f"https://fonts.googleapis.com/css2?family={family}&display=swap" if family else None
