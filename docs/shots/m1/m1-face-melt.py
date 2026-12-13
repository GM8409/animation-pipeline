"""M1-08 手测：消融面 / 融并面（Shift 加选面）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-face-melt.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）；工程里备了 prototypes/twoquad（两个共用边的方块）。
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

        def pick(x_frac):
            page.mouse.click(box["x"] + box["width"] * x_frac, mid)
            page.wait_for_timeout(250)
            return text(page, "edit-selected-count") or ""

        first = None
        for i in range(30, 71):
            frac = i / 100
            got = pick(frac)
            if got.startswith("已选 1"):
                first = frac
                break
        note("pick-first", {"frac": first, "count": text(page, "edit-selected-count"), "dock": dock(page)[:110]})
        if first is None:
            raise SystemExit("没点中左半面")

        second = None
        for i in range(int(first * 100) + 4, 90):
            frac = i / 100
            page.keyboard.down("Shift")
            got = pick(frac)
            page.keyboard.up("Shift")
            if got.startswith("已选 2"):
                second = frac
                break
        note("pick-second", {"frac": second, "count": text(page, "edit-selected-count"), "dock": dock(page)[:110]})
        if second is None:
            raise SystemExit("Shift 没加选到第二面")
        page.screenshot(path=str(OUT / "24-twofaces.png"))

        page.click('[data-testid="paint-face-dissolve"]')
        page.wait_for_timeout(700)
        note("dissolve", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:130], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "25-face-dissolve.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo-dissolve", {"dock": dock(page)[:130], "status": text(page, "paint-status")})

        pick(first)
        note("repick", {"count": text(page, "edit-selected-count")})
        page.click('[data-testid="paint-face-melt"]')
        page.wait_for_timeout(700)
        note("melt", {"dock": dock(page)[:140], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "26-face-melt.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo-melt", {"dock": dock(page)[:140], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "27-face-melt-undo.png"))

        (OUT / "report-face-melt.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
