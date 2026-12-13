"""M2-02 手测：编辑态选手绘 / 几何实例后继续画 → 追加进同一件（不新建部件）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-brush-append.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）；先跑过 m2-brush.py 生成 part1。

口径：编辑态的画笔写进「这一轮编辑草稿」，点工具条「完成」才落盘（与其它编辑一致）；
所以每一步都：画 → 画笔「完成」（进草稿）→ 工具条「完成」（写盘）→ 读盘核对。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

PORT = 5199
ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:{port}/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(port=PORT, root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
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


def draw(page, box, pts):
    page.mouse.move(box["x"] + pts[0][0], box["y"] + pts[0][1])
    page.mouse.down()
    for x, y in pts[1:]:
        page.mouse.move(box["x"] + x, box["y"] + y, steps=6)
    page.mouse.up()
    page.wait_for_timeout(250)


def strokes_of(part_id):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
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
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        fit = page.query_selector('[data-testid="paint-fit"]')
        if fit is not None:
            fit.click()
            page.wait_for_timeout(300)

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
        box = page.query_selector("canvas").bounding_box()
        draw(page, box, [(360, 500), (430, 540), (500, 500)])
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
        draw(page, box, [(600, 300), (660, 360), (720, 320)])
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
