"""Génère blocks/<nom>/thumb.svg : le schéma d'un bloc dans le catalogue du studio.

Les vignettes sont des fichiers comme les autres du bloc : un nouveau bloc peut
avoir sa vignette dessinée à la main. Ce script ne sert qu'à garder les 21
premières cohérentes (mêmes couleurs, même cadre). Relancer :
    python -m studio.make_thumbs
"""
from pathlib import Path

BLOCKS = Path(__file__).resolve().parent.parent / "blocks"

INK, INK2, LINE, SOFT, ACCENT, OK, BAD = "#26306b", "#9aa2bd", "#d7dce8", "#eef1f7", "#e0a82e", "#3e9b74", "#c8553d"


def r(x, y, w, h, fill=LINE, rx=2, stroke=None):
    s = f' stroke="{stroke}" stroke-width="1.2"' if stroke else ""
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{s}/>'


def c(x, y, rad, fill=INK, stroke=None, sw=2):
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<circle cx="{x}" cy="{y}" r="{rad}" fill="{fill}"{s}/>'


def line(x1, y1, x2, y2, color=INK2, w=1.5, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{w}" stroke-linecap="round"{d}/>'


def path(d, color=INK, w=1.8, fill="none"):
    return f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'


def text_lines(x, y, widths, gap=8, h=3.5, color=INK2):
    return "".join(r(x, y + i * gap, w, h, color, 1.75) for i, w in enumerate(widths))


def card(inner, x=10, y=10, w=140, h=80):
    return r(x, y, w, h, "#ffffff", 6, LINE) + inner


THUMBS = {
    "topbar": card(
        r(10, 10, 140, 24, "#ffffff", 6, LINE) + r(18, 16, 12, 12, INK, 3) + r(35, 17, 34, 4, INK, 2)
        + r(35, 24, 22, 3, INK2, 1.5) + r(92, 17, 26, 10, SOFT, 5, LINE) + c(136, 22, 6, SOFT, LINE, 1.2)
        + text_lines(20, 46, [70, 100, 84], 10, 4, SOFT), y=10, h=80),
    "page_title": card(r(20, 30, 88, 10, INK, 3) + text_lines(20, 48, [64, 50], 8) + r(112, 30, 28, 11, SOFT, 5, LINE)
                       + text_lines(20, 72, [110], 8, 3, SOFT)),
    "tab_nav": card("".join(r(18 + i * 32, 40, 24, 4, INK if i == 0 else INK2, 2) for i in range(4))
                    + line(16, 54, 144, 54, LINE, 1.2) + r(16, 52, 30, 3, ACCENT, 1.5)
                    + c(124, 38, 2.5, ACCENT) + text_lines(18, 66, [90, 70], 8, 3, SOFT)),
    "back_link": card(r(20, 36, 120, 28, SOFT, 6) + path("M36 44 L30 50 L36 56", INK, 2.2) + r(44, 48, 62, 4, INK, 2)),
    "callout": card(r(10, 10, 4, 80, ACCENT, 2) + c(32, 32, 8, "#fbf0d6") + path("M32 28 L32 33 M32 36.5 L32 36.6", ACCENT, 2.2)
                    + r(48, 26, 60, 5, INK, 2.5) + text_lines(48, 38, [86, 74, 56], 8)),
    "stat_tile": card(r(20, 26, 40, 14, INK, 3) + text_lines(20, 50, [84, 60], 8) + c(132, 28, 5, ACCENT)
                      + r(20, 72, 120, 4, SOFT, 2) + r(20, 72, 72, 4, OK, 2)),
    "kpi_card": card(r(20, 22, 54, 4, INK2, 2) + r(126, 18, 14, 14, SOFT, 4) + path("M130 29 V25 M133 29 V22 M136 29 V27", INK, 1.6)
                     + r(20, 34, 62, 12, INK, 3) + r(20, 52, 70, 4, OK, 2) + line(20, 62, 140, 62, LINE, 1)
                     + text_lines(20, 68, [80], 8) + r(20, 78, 58, 3.5, INK, 1.75)),
    "status_card": card(c(34, 50, 12, "#ffffff", LINE, 3) + path("M34 38 A12 12 0 0 1 46 50", OK, 3) + c(34, 50, 5, OK)
                        + r(56, 36, 40, 3.5, INK2, 1.75) + r(56, 45, 50, 7, INK, 2.5) + text_lines(56, 58, [72])),
    "info_list": card(r(20, 20, 50, 5, INK, 2.5) + "".join(
        r(20, 34 + i * 16, 36, 3, INK2, 1.5) + r(20, 40 + i * 16, 80 - i * 14, 4, INK, 2) for i in range(3))),
    "action_card": card(r(20, 24, 70, 6, INK, 3) + text_lines(20, 38, [104, 88]) + r(20, 62, 56, 16, INK, 5)
                        + r(30, 68, 36, 4, "#ffffff", 2)),
    "agent_flow": card(
        "".join(r(18, 24 + i * 18, 34, 12, SOFT, 4, LINE) + r(22, 28 + i * 18, 6, 4, [INK, INK, ACCENT][i], 1) + r(31, 29 + i * 18, 16, 2.5, INK2, 1.25)
                for i in range(3))
        + "".join(path(f"M54 {30 + i * 18} C 62 {30 + i * 18}, 62 50, 68 50", INK2, 1.3) for i in range(3))
        + r(68, 36, 30, 28, INK, 6) + c(83, 47, 4, ACCENT) + r(75, 55, 16, 2.5, "#ffffff", 1.25)
        + line(100, 50, 110, 50, INK2, 1.3) + path("M107 47 L110 50 L107 53", INK2, 1.3)
        + r(114, 30, 26, 40, "#ffffff", 3, INK2) + text_lines(118, 38, [18, 14, 18, 12], 6, 2.5)),
    "bar_chart": card(line(20, 78, 140, 78, LINE, 1.2) + "".join(
        r(24 + i * 19, 78 - hgt, 7, hgt, INK, 1.5) + r(32 + i * 19, 78 - hgt * 0.8, 7, hgt * 0.8, INK2, 1.5)
        for i, hgt in enumerate([26, 38, 30, 46, 40, 54]))),
    "hbar_chart": card("".join(r(20, 24 + i * 13, 22, 3, INK2, 1.5) + r(48, 22 + i * 13, w, 7, INK, 2)
                               for i, w in enumerate([84, 66, 50, 34, 20]))),
    "line_chart": card(line(20, 78, 140, 78, LINE, 1.2) + line(20, 26, 20, 78, LINE, 1.2)
                       + path("M24 66 L44 58 L64 62 L84 44 L104 48 L124 32 L138 30", INK, 2)
                       + path("M24 70 L44 66 L64 68 L84 58 L104 60 L124 50 L138 52", ACCENT, 1.8)
                       .replace('stroke-linejoin', 'stroke-dasharray="4 3" stroke-linejoin')
                       + c(138, 30, 3, INK)),
    "client_table": card(r(10, 10, 140, 14, SOFT, 6) + "".join(r(18 + x, 15, w, 3, INK2, 1.5) for x, w in ((0, 30), (54, 20), (100, 24)))
                         + "".join(r(18, 31 + i * 14, 38 - i * 4, 4, INK, 2) + r(72, 32 + i * 14, 34, 3, SOFT, 1.5)
                                   + r(72, 32 + i * 14, [28, 18, 34, 8][i], 3, [OK, ACCENT, OK, BAD][i], 1.5)
                                   + r(118, 30 + i * 14, 22, 7, [("#e2f1ea"), "#fbf0d6", "#e2f1ea", "#f7e1dc"][i], 3.5)
                                   + line(16, 40 + i * 14, 144, 40 + i * 14, SOFT, 1) for i in range(4))),
    "ledger_table": card(r(18, 18, 76, 11, "#ffffff", 5, LINE) + c(26, 23.5, 2.6, "none", INK2, 1.3) + r(32, 22, 30, 3, SOFT, 1.5)
                         + r(18, 36, 40, 4, ACCENT, 2) + "".join(
        r(18, 46 + i * 10, 14, 3.5, INK, 1) + r(38, 46 + i * 10, 54 - i * 6, 3.5, INK2, 1.75) + r(118, 46 + i * 10, 22, 3.5, INK, 1.75)
        for i in range(4))),
    "file_list": card("".join(
        path(f"M20 {22 + i * 22} h10 l5 5 v12 h-15 z", INK2, 1.3, "#ffffff") + r(18, 32 + i * 22, 12, 5, [INK, ACCENT, OK][i], 1)
        + r(42, 24 + i * 22, 60 - i * 8, 4, INK, 2) + r(42, 32 + i * 22, 40, 3, INK2, 1.5) + r(118, 26 + i * 22, 22, 7, SOFT, 3.5)
        for i in range(3))),
    "timeline": card(line(26, 22, 26, 80, LINE, 2) + "".join(
        c(26, 26 + i * 18, 4.5, [OK, OK, ACCENT, "#ffffff"][i], LINE if i == 3 else None, 1.5)
        + r(40, 23 + i * 18, 52 - i * 6, 4, INK, 2) + r(40, 30 + i * 18, 70, 3, INK2, 1.5) + r(118, 23 + i * 18, 22, 3, INK2, 1.5)
        for i in range(4))),
    "document_view": r(10, 10, 140, 80, SOFT, 6) + r(46, 14, 68, 76, "#ffffff", 2, LINE)
    + r(54, 22, 40, 5, INK, 2.5) + text_lines(54, 34, [52, 48, 52], 6, 2.5) + r(52, 52, 56, 6, "#fbf0d6", 1)
    + r(54, 53.5, 44, 2.5, INK, 1.25) + text_lines(54, 64, [50, 52, 36, 46], 6, 2.5),
    "record_form": card(r(20, 20, 34, 3, INK2, 1.5) + r(20, 26, 120, 10, "#ffffff", 3, LINE)
                        + r(20, 44, 30, 3, INK2, 1.5) + r(20, 50, 120, 10, "#ffffff", 3, LINE) + path("M130 53 l3 3 l3 -3", INK2, 1.3)
                        + r(20, 68, 46, 13, INK, 4) + r(28, 73, 30, 3.5, "#ffffff", 1.75)),
    "tabbed_panel": card("".join(r(18 + i * 30, 20, 22, 4, INK if i == 1 else INK2, 2) for i in range(4))
                         + line(14, 30, 146, 30, LINE, 1) + r(46, 28.5, 28, 3, INK, 1.5)
                         + r(20, 40, 46, 11, INK, 3) + r(112, 40, 28, 8, "#fbf0d6", 4) + text_lines(20, 60, [110, 96, 70], 7)),
}


def svg(name: str, inner: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" role="img" aria-label="{name}">'
            f'<rect width="160" height="100" fill="{SOFT}"/>{inner}</svg>\n')


def main():
    names = sorted(p.name for p in BLOCKS.iterdir() if (p / "component.yaml").exists())
    missing = [n for n in names if n not in THUMBS]
    for name, inner in THUMBS.items():
        if (BLOCKS / name).is_dir():
            (BLOCKS / name / "thumb.svg").write_text(svg(name, inner), encoding="utf-8")
    print(f"{len(THUMBS)} vignettes écrites" + (f" · sans vignette : {missing}" if missing else ""))


if __name__ == "__main__":
    main()
