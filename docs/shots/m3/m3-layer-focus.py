"""M3-01 手测：图层行准星 → 视角锚定到这一层。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-layer-focus.py
前提：vite dev（5199）+ writer（5180）；twoquad 已分两层（layer1: board/part1，layer2: part2）。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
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
        page.click('[data-testid="paint-rail"] button:has-text("图层管理器")')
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
