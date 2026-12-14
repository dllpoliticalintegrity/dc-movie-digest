"""Profile picture and banners in the Da MoVies look: the cover's green, the
flag mark (the DC flag with film strips for bars) and the name in the cover's
outlined rounded type.

    python -m scripts.instagram.brand            # → out/brand/*.png

    avatar-1080.png         profile picture (Instagram, TikTok, X, Bluesky…); kept inside the circle they crop to
    banner-x-1500x500.png   X / Bluesky header
    banner-facebook-1640x624.png
    banner-linkedin-1584x396.png
"""
from __future__ import annotations
import argparse
import os
from pathlib import Path
from scripts.instagram.flag import flag_svg
from scripts.instagram.lineup import load_config
from scripts.instagram.render import FONTS
from scripts.instagram.story import DEFAULT_PALETTE, esc

SIZES = {"avatar-1080": (1080, 1080), "banner-x-1500x500": (1500, 500),
         "banner-facebook-1640x624": (1640, 624), "banner-linkedin-1584x396": (1584, 396)}


def page(name: str, w: int, h: int, config: dict) -> str:
    st = config.get("story") or {}
    bg = ((st.get("palette") or DEFAULT_PALETTE)[0])["bg"]
    accent, cream = st.get("accent") or "#E8742B", st.get("cream") or "#F1F2D2"
    link = (config.get("caption") or {}).get("link", "damovies.org")
    # the avatar is mostly seen small: the version with fewer, larger sprocket holes
    flag = flag_svg(small=name == "avatar-1080", red=st.get("flag_red") or "#D2102A", css_class="flag")
    u = h / 500 if name != "avatar-1080" else 1.0
    if name == "avatar-1080":
        body = (f'<div class="stack">{flag}<div class="name">Da MoVies</div></div>')
        css = (".stack{display:flex;flex-direction:column;align-items:center;gap:34px}"
               ".flag{width:720px;height:360px;box-shadow:0 14px 0 rgba(0,0,0,.22)}"
               ".name{font-size:164px;-webkit-text-stroke-width:14px}")
    else:
        body = (f'<div class="row">{flag}<div class="text"><div class="name">Da MoVies</div>'
                f'<div class="tag">Repertory · art house · museum</div><div class="pill">{esc(link)}</div></div></div>')
        css = (f".row{{display:flex;align-items:center;gap:{64 * u}px}}"
               f".flag{{width:{380 * u}px;height:{190 * u}px;box-shadow:0 {8 * u}px 0 rgba(0,0,0,.22)}}"
               f".name{{font-size:{150 * u}px}}"
               f".tag{{margin-top:{14 * u}px;font-family:Fraunces,serif;font-weight:500;font-size:{34 * u}px;color:#F6F1E4}}"
               f".pill{{margin-top:{16 * u}px;display:inline-block;background:{cream};color:#B5501F;border-radius:999px;"
               f"padding:{8 * u}px {28 * u}px {10 * u}px;font-family:Nunito,sans-serif;font-weight:900;font-size:{32 * u}px}}")
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: "Nunito"; src: url("{FONTS.as_uri()}/Nunito-Variable.ttf"); font-weight: 200 1000; }}
@font-face {{ font-family: "Fraunces"; src: url("{FONTS.as_uri()}/Fraunces-Variable.ttf"); font-weight: 100 900; }}
html,body{{margin:0;width:{w}px;height:{h}px;background:{bg}}}
body{{display:flex;align-items:center;justify-content:center}}
.flag{{display:block;flex:none}}
.name{{font-family:Nunito,sans-serif;font-weight:1000;line-height:.95;letter-spacing:-.02em;color:{accent};
       -webkit-text-stroke:{12 * u}px {cream};paint-order:stroke fill;white-space:nowrap}}
{css}</style></head><body>{body}
<script>document.fonts.ready.then(()=>document.documentElement.dataset.ready='1')</script></body></html>"""


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out", type=Path, default=Path("out/brand"))
    a = p.parse_args(argv)
    from playwright.sync_api import sync_playwright
    config = load_config()
    a.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("INSTAGRAM_CHROMIUM") or None)
        for name, (w, h) in SIZES.items():
            html = a.out / f"{name}.html"
            html.write_text(page(name, w, h, config))
            pg = browser.new_page(viewport={"width": w, "height": h})
            pg.goto(html.resolve().as_uri())
            pg.wait_for_function("document.documentElement.dataset.ready === '1'")
            pg.screenshot(path=str(a.out / f"{name}.png"))
            pg.close()
            print("wrote", a.out / f"{name}.png")
        browser.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
