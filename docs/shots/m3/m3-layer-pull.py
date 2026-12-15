"""M3-04 手测：迁入实例（对象态 + 当前层未锁 + 图层数 >1；点画布上一件搬进当前层）。

夹具：twoquad 的两层 —— 图层 1（board / 手绘 1）在上，图层 2（手绘 2）在下。
做法：当前层选「图层 2」，点「迁入」，再点 board（点哪算哪，取命中的那一件），把 board 从图层 1 迁进图层 2。

跑法：node tools/shots.mjs docs/shots/m3/m3-layer-pull.py --reset（runner 起 vite SHOTS_VITE / writer SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, paint_url

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = paint_url(ROOT)
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def part_layers():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    return {part["id"]: part.get("layer") for part in proto["parts"]}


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
        # 当前层 = 图层 2（目标层）
        page.click('[data-testid="paint-layer-layer2"] summary')
        page.wait_for_timeout(300)
        note("start", {"parts": part_layers(), "pull_disabled": page.is_disabled('[data-testid="paint-layer-pull"]')})

        page.click('[data-testid="paint-layer-pull"]')
        page.wait_for_timeout(300)
        note("pick-mode", {"status": page.inner_text('[data-testid="paint-status"]'), "on": page.get_attribute('[data-testid="paint-layer-pull"]', 'data-on')})

        # 点 board 右半面心（点哪算哪：命中的那一件搬进当前层；局部坐标，不写画布像素）
        click_scene(page, 162.81, 47.02)
        page.wait_for_timeout(1200)
        note("pulled", {"parts": part_layers(), "status": page.inner_text('[data-testid="paint-status"]'), "on": page.get_attribute('[data-testid="paint-layer-pull"]', 'data-on')})
        page.screenshot(path=str(OUT / "12-pulled.png"))

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(1000)
        note("undo", {"parts": part_layers()})

        # 锁定当前层：按钮禁用并给原因
        page.click('[data-testid="paint-layer-lock-layer2"]')
        page.wait_for_timeout(900)
        note("locked", {"pull_disabled": page.is_disabled('[data-testid="paint-layer-pull"]'), "title": page.get_attribute('[data-testid="paint-layer-pull"]', 'title')})
        page.click('[data-testid="paint-layer-lock-layer2"]')
        page.wait_for_timeout(900)

        (OUT / "report-layer-pull.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
