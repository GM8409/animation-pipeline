"""M2-05 手绘实例旋转实测：抓单块顶部旋转柄转 90° 左右。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m2\\m2-stroke-rotate.py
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


def snapshot():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    part = next(p for p in proto["parts"] if p["id"] == "part1")
    return {"box": part["box"], "rot": part.get("rot"), "pivot": part.get("pivot")}


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        note("before", snapshot())

        page.click('[data-testid="dock-part-part1"]')
        page.wait_for_timeout(300)
        note("selected", {"data_part": page.get_attribute('[data-testid="paint-shell"]', "data-part")})

        box = page.query_selector('[data-testid="paint-shell"] canvas').bounding_box()
        # part1 盒 76×90.4 在原点：顶边中点在画布像素约 (228,279)，旋转柄再往上 24px
        page.screenshot(path=str(OUT / "15-rotate-before.png"))
        page.mouse.move(box["x"] + 228, box["y"] + 255)
        page.mouse.down()
        page.mouse.move(box["x"] + 330, box["y"] + 285, steps=12)
        page.screenshot(path=str(OUT / "16-rotate-preview.png"))
        page.mouse.up()
        page.wait_for_timeout(1200)
        note("after", {"snap": snapshot(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "17-rotate-done.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(1000)
        note("undo", {"snap": snapshot(), "status": page.inner_text('[data-testid="paint-status"]')})

        (OUT / "report-stroke-rotate.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
