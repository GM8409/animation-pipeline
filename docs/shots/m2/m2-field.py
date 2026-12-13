"""M2-04 手测：引力场（编辑 · 点，几何实例）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-field.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）。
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


def board_points():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == "board":
            return (part.get("paint") or {}).get("points")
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
        before = board_points()
        note("before", {"points": before})

        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-sub-point"]')
        page.wait_for_timeout(300)
        note("dock", {"field_btn": page.query_selector('[data-testid="paint-field"]') is not None})
        page.click('[data-testid="paint-field"]')
        page.wait_for_timeout(300)
        note("field-on", {"r": page.get_attribute('[data-testid="paint-field-r"]', "value"), "note": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "08-field-on.png"))

        box = page.query_selector("canvas").bounding_box()
        # 板子的一个角大致在画布左上偏内；从左往右拖，半径内点会跟着走
        page.mouse.move(box["x"] + 122, box["y"] + 279)
        page.mouse.down()
        page.mouse.move(box["x"] + 200, box["y"] + 340, steps=8)
        page.mouse.up()
        page.wait_for_timeout(300)
        note("dragged", {"status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "09-field-drag.png"))

        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        after = board_points()
        moved = before != after
        note("after", {"status": text(page, "paint-status"), "moved": moved, "points": after})
        page.screenshot(path=str(OUT / "10-field-done.png"))

        # 撤销一步：整段拖动应一步退回（按钮禁用就记录下来，不硬点）
        undo_btn = page.query_selector('[data-testid="paint-undo"]')
        undo_disabled = undo_btn is not None and undo_btn.is_disabled()
        if not undo_disabled:
            undo_btn.click()
            page.wait_for_timeout(900)
        note("undo", {"disabled": undo_disabled, "reverted": board_points() == before, "points": board_points()})

        # 手绘实例上没有引力场开关（没有点集）
        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(300)
        note("paint-part", {"field_btn": page.query_selector('[data-testid="paint-field"]') is not None})

        # 边态坞里也没有（只挂在点态）；重开一次页面，避免带着上一段编辑会话
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(500)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-sub-edge"]')
        page.wait_for_timeout(300)
        note("edge-sub", {"field_btn": page.query_selector('[data-testid="paint-field"]') is not None})
        page.click('[data-testid="paint-sub-point"]')
        page.wait_for_timeout(300)
        note("back-point", {"field_btn": page.query_selector('[data-testid="paint-field"]') is not None})

        (OUT / "report-field.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
