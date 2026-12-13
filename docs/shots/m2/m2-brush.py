"""M2-01 手测：画笔 → 画两笔 → 完成生成手绘实例；清空不落盘。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-brush.py
前提：vite dev（5199）+ writer（5180，project=projects/_m0check）+ prototypes/twoquad。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

PORT = 5199
ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:{port}/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(port=PORT, root=ROOT.replace("/", "%2F"))
OUT = pathlib.Path(__file__).parent
OUT.mkdir(parents=True, exist_ok=True)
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
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        note("brush-on", {"note": text(page, "paint-brush-note"), "rows": rows(page)})

        box = page.query_selector("canvas").bounding_box()
        draw(page, box, [(300, 300), (360, 340), (430, 320)])
        draw(page, box, [(320, 420), (400, 440), (470, 410)])
        note("strokes", {"note": text(page, "paint-brush-note")})
        page.screenshot(path=str(OUT / "01-brush-preview.png"))

        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        note("done", {"rows": rows(page), "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "02-brush-done.png"))

        # 清空不落盘：再画一笔后清空，部件数不变
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        if (page.get_attribute('[data-testid="paint-brush"]', "data-on") or "") != "1":
            page.click('[data-testid="paint-brush"]')
        draw(page, box, [(500, 350), (560, 390)])
        before = len(rows(page))
        page.click('[data-testid="paint-brush-clear"]')
        page.wait_for_timeout(300)
        note("clear", {"rows": rows(page), "same": len(rows(page)) == before, "note": text(page, "paint-brush-note")})

        (OUT / "report-brush.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
