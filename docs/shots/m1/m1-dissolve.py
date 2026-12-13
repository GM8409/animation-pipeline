"""M1-03 手测：线坞「融并边」——边界边按删边（draw 同口径），一次 Ctrl+Z 恢复。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-dissolve.py
前提：vite dev（localhost:5173）+ writer（127.0.0.1:5180，project=projects/_m0check）。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5173/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
OUT = pathlib.Path(__file__).parent

report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def dock(page):
    el = page.query_selector('[data-dock="edit-edge"]')
    return None if el is None else (el.inner_text() or "").strip().replace("\n", " ")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)

        page.query_selector('[data-testid^="dock-part-"]').click()
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-sub-edge"]')
        page.wait_for_timeout(200)

        box = page.query_selector("canvas").bounding_box()
        cx = box["x"] + box["width"] / 2
        y = box["y"] + 20
        while y < box["y"] + box["height"] - 20:
            page.mouse.click(cx, y)
            page.wait_for_timeout(40)
            if (text(page, "edit-selected-count") or "").startswith("已选 1 /"):
                break
            y += 6
        note("before", {"count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "08-dissolve-before.png"))

        page.click('[data-testid="paint-dissolve-edges"]')
        page.wait_for_timeout(700)
        note("after", {"status": text(page, "paint-status"), "count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "09-dissolve-after.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo", {"count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "10-dissolve-undo.png"))

        (OUT / "report-dissolve.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
