"""M2-02 手测：编辑态选手绘 / 几何实例后继续画 → 追加进同一件（不新建部件）。

跑法：node tools/shots.mjs docs/shots/m2/m2-brush-append.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）；先跑过 m2-brush.py 生成 part1。

口径：编辑态的画笔写进「这一轮编辑草稿」，点工具条「完成」才落盘（与其它编辑一致）；
所以每一步都：画 → 画笔「完成」（进草稿）→ 工具条「完成」（写盘）→ 读盘核对。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import open_proto, paint_url, scene_center, stroke_scene

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def rows(page):
    els = page.query_selector_all('[data-testid^="dock-part-"]')
    return [(e.get_attribute("data-testid"), (e.inner_text() or "").strip().replace("\n", " ")) for e in els]


def strokes_of(part_id):
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            paint = part.get("paint") or {}
            return len(paint.get("strokes") or []) if paint.get("type") in ("paint", "shape") else 0
    return None


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)

        before = strokes_of("part1")
        note("start", {"part1_strokes": before, "rows": rows(page)})

        # 1) 编辑态选手绘实例 → 画笔 → 追加一笔 → 草稿完成 → 写盘
        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        note("hand-append-on", {"note": text(page, "paint-brush-note"), "mode": page.get_attribute('[data-testid="paint-shell"]', "data-mode"), "point_disabled": page.get_attribute('[data-testid="paint-sub-point"]', "disabled")})
        # 落笔要落在画布上：取画布中心的世界坐标再小幅摆动，不写屏幕像素
        cx, cy = scene_center(page)
        stroke_scene(page, [(cx - 30, cy - 20), (cx, cy + 10), (cx + 30, cy - 10)])
        note("hand-drawn", {"note": text(page, "paint-brush-note")})
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        after = strokes_of("part1")
        note("hand-append", {"before": before, "after": after, "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "03-append-hand.png"))

        # 2) 退出编辑 → 选几何实例 board → 再进编辑 → 追加（挂 shape.strokes）
        page.wait_for_timeout(400)
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        note("geo-append-on", {"note": text(page, "paint-brush-note")})
        cx, cy = scene_center(page)
        stroke_scene(page, [(cx - 30, cy - 20), (cx, cy + 10), (cx + 30, cy - 10)])
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        note("geo-append", {"board_strokes": strokes_of("board"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "04-append-geo.png"))

        (OUT / "report-brush-append.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
