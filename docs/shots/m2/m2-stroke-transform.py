"""M2-05 手绘实例整体变换的现状探测：外框手柄拖动后笔迹是否跟着缩放。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-stroke-transform.py
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def part_snapshot(pid):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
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
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    return {part["id"]: part["box"] for part in proto["parts"]}


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        before = part_snapshot("part1")
        note("before", before)

        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(300)
        note("selected", {"data_part": page.get_attribute('[data-testid="paint-shell"]', "data-part")})
        page.screenshot(path=str(OUT / "11-stroke-select.png"))

        box = page.query_selector('[data-testid="paint-shell"] canvas').bounding_box()
        # 图中 part1 的右下角手柄在画布像素 (333,530)
        page.mouse.move(box["x"] + 333, box["y"] + 530)
        page.mouse.down()
        page.mouse.move(box["x"] + 400, box["y"] + 590, steps=10)
        page.mouse.up()
        page.wait_for_timeout(1200)
        after = part_snapshot("part1")
        note("after-resize", {"after": after, "boards": all_boxes(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "12-stroke-resized.png"))

        # 拖动中的预览也要跟着缩（松手前后一致）
        page.mouse.move(box["x"] + 352, box["y"] + 588)
        page.mouse.down()
        page.mouse.move(box["x"] + 300, box["y"] + 520, steps=8)
        page.screenshot(path=str(OUT / "13-stroke-preview.png"))
        page.mouse.up()
        page.wait_for_timeout(900)
        note("shrink", {"after": part_snapshot("part1"), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "14-stroke-shrunk.png"))

        (OUT / "report-stroke-transform.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
