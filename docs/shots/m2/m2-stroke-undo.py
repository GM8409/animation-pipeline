"""M2-06 手绘撤销实测：一次完成 / 一次擦除各一步，会话内多笔不炸批。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-stroke-undo.py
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


def strokes_of(part_id):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            paint = part.get("paint") or {}
            return len(paint.get("strokes") or [])
    return None


def ids(proto=PROTO):
    data = json.loads(proto.read_text(encoding="utf-8"))
    return [part["id"] for part in data["parts"]]


def draw(page, box, pts):
    page.mouse.move(box["x"] + pts[0][0], box["y"] + pts[0][1])
    page.mouse.down()
    for x, y in pts[1:]:
        page.mouse.move(box["x"] + x, box["y"] + y, steps=6)
    page.mouse.up()
    page.wait_for_timeout(250)


def ensure_edit(page, part_id):
    page.click('[data-testid="dock-part-{}"]'.format(part_id))
    page.wait_for_timeout(200)
    if page.get_attribute('[data-testid="paint-shell"]', "data-mode") != "edit":
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
    elif page.get_attribute('[data-testid="paint-shell"]', "data-part") != part_id:
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(300)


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
        box = page.query_selector('[data-testid="paint-shell"] canvas').bounding_box()

        base = strokes_of("part1")
        note("start", {"strokes": base})

        # 编辑 part1 → 会话内连画两笔 → 完成：只落一次
        ensure_edit(page, "part1")
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        draw(page, box, [(300, 330), (360, 350)])
        draw(page, box, [(300, 380), (360, 400)])
        note("draft", {"disk": strokes_of("part1")})
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        after = strokes_of("part1")
        note("committed", {"strokes": after})

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-commit", {"strokes": strokes_of("part1"), "status": page.inner_text('[data-testid="paint-status"]')})

        # 擦一笔再撤销
        ensure_edit(page, "part1")
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        before_erase = strokes_of("part1")
        draw(page, box, [(250, 300), (270, 305)])
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        note("erased", {"before": before_erase, "after": strokes_of("part1")})
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-erase", {"strokes": strokes_of("part1")})

        # 对象态另起一块：完成一次 → 撤销整批不留残件
        page.click('[data-testid="asset-arm"]')
        page.wait_for_timeout(600)
        arm = PROTO.parent.parent / "arm" / "proto.json"
        before_ids = ids(arm)
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        draw(page, box, [(600, 300), (660, 320)])
        draw(page, box, [(600, 350), (660, 370)])
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        made = ids(arm)
        note("batch", {"before": len(before_ids), "after": len(made), "status": page.inner_text('[data-testid="paint-status"]')})
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-batch", {"ids": ids(arm), "status": page.inner_text('[data-testid="paint-status"]')})

        (OUT / "report-stroke-undo.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
