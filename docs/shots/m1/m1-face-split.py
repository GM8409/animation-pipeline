"""M1-09 手测：拆出选中面 → 新部件，源部件消融这几面。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-face-split.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）+ prototypes/twoquad。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

PORT = 5199
ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:{port}/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(port=PORT, root=ROOT.replace("/", "%2F"))
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def dock(page, kind="edit-face"):
    el = page.query_selector('[data-dock="{}"]'.format(kind))
    return None if el is None else (el.inner_text() or "").strip().replace("\n", " ")


def part_rows(page):
    els = page.query_selector_all('[data-testid^="dock-part-"]')
    return [(e.get_attribute("data-testid"), (e.inner_text() or "").strip().replace("\n", " ")) for e in els]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)

        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-sub-face"]')
        page.wait_for_timeout(200)
        fit = page.query_selector('[data-testid="paint-fit"]')
        if fit is not None:
            fit.click()
            page.wait_for_timeout(300)

        box = page.query_selector("canvas").bounding_box()
        mid = box["y"] + box["height"] / 2
        picked = None
        for i in range(25, 46):
            frac = i / 100
            page.mouse.click(box["x"] + box["width"] * frac, mid)
            page.wait_for_timeout(200)
            if (text(page, "edit-selected-count") or "").startswith("已选 1"):
                picked = frac
                break
        note("pick", {"frac": picked, "dock": dock(page)[:130], "parts": part_rows(page)})
        if picked is None:
            raise SystemExit("没点中面")
        page.screenshot(path=str(OUT / "28-split-before.png"))

        page.click('[data-testid="paint-face-split"]')
        page.wait_for_timeout(900)
        note("split", {"dock": dock(page)[:140], "parts": part_rows(page), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "29-face-split.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(700)
        note("undo", {"dock": dock(page)[:140], "parts": part_rows(page), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "30-face-split-undo.png"))

        (OUT / "report-face-split.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
