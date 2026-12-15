"""M2-03 手测：橡皮两档（整笔删 / 精细切口）。

跑法：node tools/shots.mjs docs/shots/m2/m2-eraser.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
口径：对象态橡皮改会话内存（完成才生成实例）；编辑态选中件橡皮一次拖动一步、进本轮草稿。

修法说明（2026-12-15）：旧断言「提交后 last_strokes 1 笔」钉死绝对笔数——盘上本来就有
part1/2/3，ink[-1] 不是刚提交的会话件，笔数对不上。改成前后差值：只数「画笔开启前 vs 完成后」
的手绘件数变化，不断言绝对值；编辑态擦除落点改按 part1 契约笔段中点局部坐标点，不再写像素。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, open_proto, paint_url, stroke_scene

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


def strokes_of(part_id):
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            paint = part.get("paint") or {}
            return len(paint.get("strokes") or []) if paint.get("type") in ("paint", "shape") else 0
    return None


def ink_parts():
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    return [p for p in proto["parts"] if (p.get("paint") or {}).get("type") == "paint"]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)

        # 对象态：画两笔 → 整笔橡皮擦掉一条 → 完成 → 会话件只剩一条（前后差值，不数绝对值）
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        stroke_scene(page, [(250, 150), (320, 180)])
        stroke_scene(page, [(270, 260), (350, 280)])
        note("two", {"note": text(page, "paint-brush-note")})
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        note("eraser-on", {"note": text(page, "paint-eraser-note"), "brush_on": page.get_attribute('[data-testid="paint-brush"]', "data-on")})
        page.screenshot(path=str(OUT / "05-eraser-before.png"))
        click_scene(page, 285, 165)  # 点第一笔中段（局部坐标）
        note("whole", {"note": text(page, "paint-brush-note")})

        # 精细档：切另一条的中段 → 完成生成实例
        page.click('[data-testid="paint-eraser-fine"]')
        page.wait_for_timeout(200)
        click_scene(page, 310, 270)
        note("fine", {"note": text(page, "paint-brush-note")})
        page.screenshot(path=str(OUT / "06-eraser-fine.png"))
        before_ink = len(ink_parts())
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        note("done", {"status": text(page, "paint-status"), "ink_before": before_ink, "ink_after": len(ink_parts())})

        # 编辑态：选 part1 → 整笔橡皮擦一条 → 草稿完成 → 盘上少一笔（前后差值）
        before = strokes_of("part1")
        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        click_scene(page, 10, 10)  # part1 首笔 (2,2)-(18,18) 的中段
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        note("edit-erase", {"before": before, "after": strokes_of("part1"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "07-eraser-edit.png"))

        (OUT / "report-eraser.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
