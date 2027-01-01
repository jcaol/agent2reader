"""Generate the README's hero banner and architecture diagram in docs/assets/.

Run from the repository root after editing the text below:

    python3 docs/assets/diagrams.py

The drawing helpers, type sizes and neutral colours are those of agent2kb's
docs/assets/diagrams.py, so that the two projects look related; the green comes from
public/icon.svg. The architecture diagram sits on the page background and is written twice,
``-light`` and ``-dark``; the README picks one with ``<picture>``. Text sizes are chosen for a
1200-unit-wide canvas shown at GitHub's ~880 px content width.
"""

from __future__ import annotations

import math
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent
FONT = (
    "font-family=\"-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, "
    "sans-serif\""
)
MONO = "font-family=\"ui-monospace, SFMono-Regular, Menlo, Consolas, monospace\""

THEMES = {
    "light": {
        "text": "#1f2328", "muted": "#59636e", "card": "#ffffff", "line": "#d1d9e0",
        "soft": "#f6f8fa", "accent": "#2f5d50", "accent2": "#0d9488", "accent3": "#c2410c",
        "chip": "#e3efea", "chip_text": "#24483e",
    },
    "dark": {
        "text": "#f0f6fc", "muted": "#9198a1", "card": "#151b23", "line": "#3d444d",
        "soft": "#0d1117", "accent": "#7cc4ad", "accent2": "#2dd4bf", "accent3": "#fb923c",
        "chip": "#1c3a32", "chip_text": "#bfe5d8",
    },
}


def t(x, y, s, size, fill, weight=400, anchor="start", mono=False):
    family = MONO if mono else FONT
    return (
        f'<text x="{x}" y="{y}" {family} font-size="{size}" font-weight="{weight}" '
        f'fill="{fill}" text-anchor="{anchor}">{escape(s)}</text>'
    )


def svg(w, h, body, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" '
        f'height="{h}" role="img" aria-label="{escape(label)}">\n'
        f"<title>{escape(label)}</title>\n{body}\n</svg>\n"
    )


# The mark of public/icon.svg, on its 512-unit tile.
LOGO_BODY = """<rect width="512" height="512" rx="120" fill="#2f5d50"/>
<path d="M148 132h150c37 0 66 29 66 66v182H214c-37 0-66-29-66-66z" fill="#f7f6f3"/>
<path d="M196 204h120M196 256h120M196 308h72" stroke="#2f5d50" stroke-width="26"
 stroke-linecap="round"/>"""


def cluster(cx, cy, r, n, color, turn):
    """A small group of linked dots, as the knowledge map draws them."""
    # A sunflower's spacing: even, without looking like a grid.
    dots = [(cx + r * math.sqrt((i + 0.5) / n) * math.cos(turn + i * 2.39996),
             cy + r * math.sqrt((i + 0.5) / n) * math.sin(turn + i * 2.39996)) for i in range(n)]
    links = "".join(
        f"M{ax:.1f} {ay:.1f}L{bx:.1f} {by:.1f}"
        for i, (ax, ay) in enumerate(dots)
        for bx, by in (dots[(i + 3) % n], dots[(i + 5) % n])
    )
    return (f'<path d="{links}" stroke="{color}" stroke-opacity="0.4" stroke-width="1.2" '
            'fill="none"/>'
            + "".join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{5.5 if i == 0 else 3.6}" '
                      f'fill="{color}"/>' for i, (x, y) in enumerate(dots)))


def hero():
    # One version for both themes: the banner carries its own background.
    b = [
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#16342c"/><stop offset="0.55" stop-color="#2f5d50"/>'
        '<stop offset="1" stop-color="#0d9488"/></linearGradient></defs>',
        '<rect width="1200" height="320" rx="24" fill="url(#bg)"/>',
        '<path d="M1010 84L1106 128M1010 84L1000 196M1106 128L1000 196M1106 128L1108 236'
        'M1000 196L1108 236" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.5"/>',
        cluster(1010, 84, 42, 13, "#fcd34d", 0.4),
        cluster(1106, 128, 38, 11, "#a7f3d0", 1.2),
        cluster(1000, 196, 40, 12, "#c7d2fe", 2.1),
        cluster(1108, 236, 42, 13, "#fdba74", 0.9),
        '<g transform="translate(70 64) scale(0.375)">'
        '<rect width="512" height="512" rx="120" fill="none" stroke="#ffffff" '
        f'stroke-opacity="0.45" stroke-width="16"/>{LOGO_BODY}</g>',
        t(310, 150, "agent2reader", 86, "#ffffff", 800),
        t(314, 205, "A web reader for your Markdown notes", 34, "#e3efea", 500),
        t(314, 256, "Feed · knowledge map · search · Ask · works offline", 24, "#bfe5d8"),
    ]
    return svg(1200, 320, "\n".join(b), "agent2reader: a web reader for your Markdown notes")


def box(x, y, w, h, c, stroke, rx=18, dash=False):
    d = ' stroke-dasharray="8 7"' if dash else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{c["card"]}" '
            f'stroke="{stroke}" stroke-width="2.5"{d}/>')


def heading(x, n, title, c):
    # Dark text on the dark theme's light green, white on the light theme's dark green.
    on = "#ffffff" if c is THEMES["light"] else "#0d1117"
    return "\n".join([
        f'<circle cx="{x + 22}" cy="34" r="20" fill="{c["accent"]}"/>',
        t(x + 22, 42, n, 22, on, 700, "middle"),
        t(x + 54, 43, title, 24, c["accent"], 800),
    ])


def chips(rows, x, y, c):
    out = []
    for row in rows:
        at = x
        for label in row:
            w = round(24 + len(label) * 9.6)
            out.append(f'<rect x="{at}" y="{y}" width="{w}" height="36" rx="18" '
                       f'fill="{c["chip"]}"/>')
            out.append(t(at + w / 2, y + 25, label, 18, c["chip_text"], 600, "middle"))
            at += w + 8
        y += 46
    return "\n".join(out)


def architecture(theme):
    c = THEMES[theme]
    b = ["<defs>"]
    for name, color in (("s", c["muted"]), ("d", c["accent3"])):
        b.append(f'<marker id="ah-{name}" viewBox="0 0 10 10" refX="9" refY="5" '
                 'markerWidth="7" markerHeight="7" orient="auto">'
                 f'<path d="M0 0 L10 5 L0 10 z" fill="{color}"/></marker>')
    b.append("</defs>")
    b += [heading(40, "1", "YOUR NOTES", c), heading(434, "2", "THE GATEWAY", c),
          heading(828, "3", "THE APP", c)]

    # 1. Where the notes are.
    b.append(box(40, 74, 316, 316, c, c["line"]))
    b.append(t(64, 114, "A folder", 26, c["text"], 700))
    b.append(chips([["Obsidian vault", "LLM wiki"], ["agent2kb KB", "Markdown"]], 64, 134, c))
    b.append(f'<line x1="64" y1="246" x2="332" y2="246" stroke="{c["line"]}" '
             'stroke-width="2"/>')
    b.append(t(64, 288, "or an S3 bucket", 26, c["text"], 700))
    b.append(t(64, 322, "AWS, R2, MinIO, SeaweedFS", 19, c["muted"]))
    b.append(t(64, 362, "give it a read-only key", 19, c["accent2"], 600))

    # 2. What reads them.
    b.append(box(434, 74, 316, 316, c, c["accent"]))
    b.append(t(458, 114, "Node process", 26, c["text"], 700))
    b.append(t(458, 146, "your machine, or Docker", 19, c["muted"]))
    b.append(t(458, 192, "or a Cloudflare Worker", 22, c["text"], 700))
    b.append(t(458, 222, "with an index in D1", 19, c["muted"]))
    b.append(f'<line x1="458" y1="246" x2="726" y2="246" stroke="{c["line"]}" '
             'stroke-width="2"/>')
    b.append(t(458, 284, "pages · links · search", 19, c["muted"]))
    b.append(t(458, 316, "sign-in for several people", 19, c["muted"]))
    b.append(t(458, 362, "read-only by default", 19, c["accent2"], 600))

    # 3. Where they are read.
    b.append(box(828, 74, 332, 316, c, c["line"]))
    b.append(t(852, 114, "A browser tab, or", 26, c["text"], 700))
    b.append(t(852, 146, "installed as an app (PWA)", 19, c["muted"]))
    b.append(chips([["feed", "map", "search"], ["backlinks", "highlights"]], 852, 162, c))
    b.append(f'<path d="M852 276 v78 a142 14 0 0 0 284 0 v-78" fill="{c["soft"]}" '
             f'stroke="{c["accent2"]}" stroke-width="2.5"/>')
    b.append(f'<ellipse cx="994" cy="276" rx="142" ry="14" fill="{c["card"]}" '
             f'stroke="{c["accent2"]}" stroke-width="2.5"/>')
    b.append(t(994, 322, "a copy on the device", 21, c["text"], 700, "middle"))
    b.append(t(994, 349, "so it works offline", 18, c["muted"], 400, "middle"))

    b.append(f'<line x1="358" y1="232" x2="430" y2="232" stroke="{c["muted"]}" '
             'stroke-width="3" marker-end="url(#ah-s)"/>')
    b.append(f'<line x1="752" y1="232" x2="824" y2="232" stroke="{c["muted"]}" '
             'stroke-width="3" marker-end="url(#ah-s)"/>')
    b.append(t(788, 216, "sync", 18, c["muted"], 600, "middle"))
    b.append(t(788, 262, "search", 18, c["muted"], 600, "middle"))

    # Ask goes round the gateway, not through it.
    b.append(box(828, 456, 332, 88, c, c["accent3"], dash=True))
    b.append(t(852, 494, "Your LLM provider", 23, c["text"], 700))
    b.append(t(852, 524, "Ask only, with your own key", 19, c["muted"]))
    b.append(f'<line x1="994" y1="392" x2="994" y2="452" stroke="{c["accent3"]}" '
             'stroke-width="3" stroke-dasharray="9 8" marker-end="url(#ah-d)"/>')
    b.append(t(976, 430, "straight from the device", 18, c["accent3"], 600, "end"))
    b.append(f'<rect x="40" y="456" width="710" height="88" rx="14" fill="{c["soft"]}" '
             f'stroke="{c["line"]}" stroke-width="2"/>')
    b.append(t(64, 494, "Nothing changes your notes.", 21, c["text"], 700))
    b.append(t(64, 524, "Only if you switch it on for a KB can an answer be saved, as a new file.",
               19, c["muted"]))
    return svg(1200, 560, "\n".join(b),
               "How agent2reader works: a gateway (a Node process, or a Cloudflare Worker) reads "
               "your notes from a folder or an S3 bucket, read-only by default; the app in the "
               "browser keeps a copy on the device and can search through the gateway; Ask sends "
               "the question and the pages it needs from the device to your own LLM provider")


if __name__ == "__main__":
    (OUT / "hero.svg").write_text(hero(), encoding="utf-8")
    for theme in THEMES:
        (OUT / f"architecture-{theme}.svg").write_text(architecture(theme), encoding="utf-8")
