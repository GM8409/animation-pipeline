"""M2-05 手绘实例旋转实测：抓单块顶部旋转柄转 90° 左右。

跑法：node tools/shots.mjs docs/shots/m2/m2-stroke-rotate.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。

修法说明（2026-12-15）：旧脚本按画布像素抓柄；旋转柄在顶边中点外伸 24 屏幕像素，
按 fit 的 scale 折回世界量再点（柄的世界 y = 0 - 24/scale），不写像素。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import fit_of, open_proto, paint_url, to_screen

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def snapshot():
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    part = next(p for p in proto["parts"] if p["id"] == "part1")
    return {"box": part["box"], "rot": part.get("rot"), "pivot": part.get("pivot")}


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)
        note("before", snapshot())

        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(300)
        note("selected", {"data_part": page.get_attribute('[data-testid="paint-shell"]', "data-part")})

        # part1 盒 (0,0,72,88)：顶边中点 (36,0)，旋转柄外伸 24 屏幕像素 → 世界 y = -24/scale
        scale = fit_of(page)["scale"]
        knob = (36, -24 / scale)
        page.screenshot(path=str(OUT / "15-rotate-before.png"))
        page.mouse.move(*to_screen(page, *knob))
        page.mouse.down()
        page.mouse.move(*to_screen(page, 80, 44), steps=12)
        page.screenshot(path=str(OUT / "16-rotate-preview.png"))
        page.mouse.up()
        page.wait_for_timeout(1200)
        note("after", {"snap": snapshot(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "17-rotate-done.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(1000)
        note("undo", {"snap": snapshot(), "status": page.inner_text('[data-testid="paint-status"]')})

        (OUT / "report-stroke-rotate.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
