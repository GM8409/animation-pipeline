"""M2-03 手测：橡皮两档（整笔删 / 精细切口）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-eraser.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）。
口径：对象态橡皮改会话内存（完成才生成实例）；编辑态选中件橡皮一次拖动一步、进本轮草稿。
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


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def strokes_of(part_id):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            paint = part.get("paint") or {}
            return len(paint.get("strokes") or []) if paint.get("type") in ("paint", "shape") else 0
    return None


def draw(page, box, pts):
    page.mouse.move(box["x"] + pts[0][0], box["y"] + pts[0][1])
    page.mouse.down()
    for x, y in pts[1:]:
        page.mouse.move(box["x"] + x, box["y"] + y, steps=6)
    page.mouse.up()
    page.wait_for_timeout(250)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        fit = page.query_selector('[data-testid="paint-fit"]')
        if fit is not None:
            fit.click()
            page.wait_for_timeout(300)
        box = page.query_selector("canvas").bounding_box()

        # 对象态：画两笔 → 整笔橡皮擦掉一条 → 完成 → 只剩一笔
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        draw(page, box, [(250, 250), (330, 270)])
        draw(page, box, [(250, 400), (330, 420)])
        note("two", {"note": text(page, "paint-brush-note")})
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        note("eraser-on", {"note": text(page, "paint-eraser-note"), "brush_on": page.get_attribute('[data-testid="paint-brush"]', "data-on")})
        page.screenshot(path=str(OUT / "05-eraser-before.png"))
        draw(page, box, [(290, 255), (300, 262)])
        note("whole", {"note": text(page, "paint-brush-note")})

        # 精细档：切另一条的中段 → 完成生成实例，落盘应是两段
        page.click('[data-testid="paint-eraser-fine"]')
        page.wait_for_timeout(200)
        draw(page, box, [(285, 405), (300, 412)])
        note("fine", {"note": text(page, "paint-brush-note")})
        page.screenshot(path=str(OUT / "06-eraser-fine.png"))
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        parts = json.loads(PROTO.read_text(encoding="utf-8"))["parts"]
        ink = [part for part in parts if (part.get("paint") or {}).get("type") == "paint"]
        last = ink[-1] if ink else None
        note("done", {"status": text(page, "paint-status"), "ink_parts": len(ink), "last_strokes": len((last or {}).get("paint", {}).get("strokes", [])) if last else 0})

        # 编辑态：选 part1 → 整笔橡皮擦一条 → 草稿完成 → 盘上少一笔
        before = strokes_of("part1")
        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        draw(page, box, [(360, 500), (380, 505)])
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        note("edit-erase", {"before": before, "after": strokes_of("part1"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "07-eraser-edit.png"))

        (OUT / "report-eraser.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
