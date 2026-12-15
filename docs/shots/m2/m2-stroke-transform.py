"""M2-05 手绘实例整体变换的现状探测：外框手柄拖动后笔迹是否跟着缩放。

跑法：node tools/shots.mjs docs/shots/m2/m2-stroke-transform.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。

修法说明（2026-12-15）：旧脚本按画布像素抓右下角柄；改成按 part1 盒的局部右下角
(72,88) 起手拖（drag_scene 局部单位），不写像素。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import drag_scene, open_proto, paint_url

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def part_snapshot(pid):
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == pid:
            paint = part.get("paint") or {}
            return {
                "box": part["box"],
                "strokes": len(paint.get("strokes") or []),
                "first": (paint.get("strokes") or [{}])[0].get("points", [])[:2],
                "width": (paint.get("strokes") or [{}])[0].get("width"),
            }
    return None


def all_boxes():
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    return {part["id"]: part["box"] for part in proto["parts"]}


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)
        before = part_snapshot("part1")
        note("before", before)

        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(300)
        note("selected", {"data_part": page.get_attribute('[data-testid="paint-shell"]', "data-part")})
        page.screenshot(path=str(OUT / "11-stroke-select.png"))

        # part1 盒 (0,0,72,88)：右下角柄 (72,88) 起手，拖到 (100,110)
        drag_scene(page, 72, 88, 28, 22, steps=10)
        page.wait_for_timeout(1200)
        after = part_snapshot("part1")
        note("after-resize", {"after": after, "boards": all_boxes(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "12-stroke-resized.png"))

        # 拖动中的预览也要跟着缩（松手前后一致）
        drag_scene(page, 72, 88, -20, -18, steps=8)
        page.screenshot(path=str(OUT / "13-stroke-preview.png"))
        page.wait_for_timeout(900)
        note("shrink", {"after": part_snapshot("part1"), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "14-stroke-shrunk.png"))

        (OUT / "report-stroke-transform.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
