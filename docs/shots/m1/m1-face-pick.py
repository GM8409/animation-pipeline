"""M1-09 · E11 手测：对象态「拆出面…」拾取 → 点一个面 → 拆成新部件。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-face-pick.py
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
        fit = page.query_selector('[data-testid="paint-fit"]')
        if fit is not None:
            fit.click()
            page.wait_for_timeout(300)
        box = page.query_selector("canvas").bounding_box()
        # 对象态：点实例本体选中 board
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.wait_for_timeout(400)
        note("select", {"part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "rows": part_rows(page)})
        page.screenshot(path=str(OUT / "31-pick-before.png"))

        btn = page.query_selector('[data-testid="part-face-split"]')
        print("button:", None if btn is None else (btn.inner_text() or "").strip())
        if btn is None:
            raise SystemExit("没有拆出面按钮")
        btn.click()
        page.wait_for_timeout(300)
        note("enter", {"label": (page.inner_text('[data-testid="part-face-split"]') or "").strip()})

        # 拾取中：在画布上点右下块（右半、稍下）命中第 2 个面
        picked = None
        for fx, fy in [(0.66, 0.62), (0.66, 0.55), (0.66, 0.45), (0.4, 0.55), (0.5, 0.62)]:
            page.mouse.click(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy)
            page.wait_for_timeout(700)
            rows = part_rows(page)
            if len(rows) >= 2:
                picked = [fx, fy]
                note("pick", {"at": picked, "rows": rows, "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
                break
        page.screenshot(path=str(OUT / "32-pick-split.png"))
        if picked is None:
            raise SystemExit("没拆出东西")

        note("label-after", {"label": (page.inner_text('[data-testid="part-face-split"]') or "").strip() if page.query_selector('[data-testid="part-face-split"]') else None})
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        page.keyboard.press("Control+z")
        page.wait_for_timeout(800)
        note("undo", {"rows": part_rows(page), "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "33-pick-undo.png"))

        (OUT / "report-face-pick.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
