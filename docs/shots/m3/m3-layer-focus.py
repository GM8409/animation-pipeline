"""M3-01 手测：图层行准星 → 视角锚定到这一层。

跑法：node tools/shots.mjs docs/shots/m3/m3-layer-focus.py --reset（runner 起 vite SHOTS_VITE / writer SHOTS_WRITER）。
前提：twoquad 已分两层（layer1: board/part1，layer2: part2）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import paint_url

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
OUT.mkdir(parents=True, exist_ok=True)
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        page.click('[data-testid="paint-layers"]')
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / "01-layers.png"))

        rows = page.query_selector_all('[data-testid^="paint-layer-focus-"]')
        note("rows", {"count": len(rows), "ids": [r.get_attribute("data-testid") for r in rows]})

        # 锚定 layer2（只有 part2 一块小方块）→ 画面应明显放大
        page.click('[data-testid="paint-layer-focus-layer2"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "02-focus-layer2.png"))

        page.click('[data-testid="paint-layer-focus-layer1"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / "03-focus-layer1.png"))

        # 新增空图层 → 它的准星应禁用
        page.click('[data-testid="paint-layer-add"]')
        page.wait_for_timeout(700)
        focus_btns = page.query_selector_all('[data-testid^="paint-layer-focus-"]')
        states = [(b.get_attribute("data-testid"), b.is_disabled()) for b in focus_btns]
        note("empty-layer", {"buttons": states})
        page.screenshot(path=str(OUT / "04-empty-layer.png"))

        (OUT / "report-layer-focus.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
