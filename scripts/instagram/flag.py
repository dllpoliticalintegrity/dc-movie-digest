"""The Da MoVies mark: the flag of the District of Columbia (three red stars over
two red bars, on white, 1:2), with the bars drawn as film strips.

    python -m scripts.instagram.flag            # writes the SVGs into templates/

`flag_svg(small=True)` has fewer, larger sprocket holes, for the mark at slide size.
"""
from __future__ import annotations
import math
from pathlib import Path

W, H = 200, 100
RED = "#D2102A"
HERE = Path(__file__).resolve().parent / "templates"


def _star(cx: float, cy: float, r: float) -> str:
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.382
        pts.append(f"{cx + rr * math.cos(a):.2f},{cy + rr * math.sin(a):.2f}")
    return f'<polygon points="{" ".join(pts)}"/>'


def _strip(y: float, h: float, small: bool) -> str:
    hw, hh, gap = (9.0, 5.4, 19.0) if small else (5.2, 3.6, 10.0)
    inset = 2.6 if small else 2.2
    n = int((W - 4) // gap)
    x0 = (W - (n - 1) * gap - hw) / 2
    holes = []
    for i in range(n):
        x = x0 + i * gap
        for yy in (y + inset, y + h - inset - hh):
            holes.append(f'<rect x="{x:.2f}" y="{yy:.2f}" width="{hw}" height="{hh}" rx="{1.6 if small else 1}" fill="#FFFFFF"/>')
    return f'<rect x="0" y="{y}" width="{W}" height="{h}" fill="currentColor"/>' + "".join(holes)


def flag_svg(small: bool = False, red: str = RED, css_class: str = "") -> str:
    cls = f' class="{css_class}"' if css_class else ""
    stars = "".join(_star(x, 21, 11) for x in (62, 100, 138))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W * 4}" height="{H * 4}" color="{red}"{cls} '
            f'role="img" aria-label="Da MoVies">'
            f'<rect width="{W}" height="{H}" fill="#FFFFFF"/><g fill="currentColor">{stars}</g>'
            f'{_strip(38, 22, small)}{_strip(70, 22, small)}</svg>')


if __name__ == "__main__":
    (HERE / "flag.svg").write_text("<!-- Da MoVies mark: the DC flag, its bars drawn as film strips. -->\n" + flag_svg() + "\n")
    (HERE / "flag-small.svg").write_text("<!-- The same mark, with fewer and larger sprocket holes, for small sizes. -->\n" + flag_svg(small=True) + "\n")
    print("wrote", HERE / "flag.svg", "and", HERE / "flag-small.svg")
