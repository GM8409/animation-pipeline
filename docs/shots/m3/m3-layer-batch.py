"""M3-02 手测：图层批量（全隐 / 全显 / 全锁 / 全解）+ 当前层上下移。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-layer-batch.py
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


def layers():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    return [(layer["id"], layer.get("visible"), layer.get("locked")) for layer in proto["layers"]]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        page.click('[data-testid="paint-rail"] button:has-text("图层管理器")')
        page.wait_for_timeout(400)
        note("start", {"layers": layers()})

        page.click('[data-testid="paint-layers-hide"]')
        page.wait_for_timeout(900)
        note("hide", {"layers": layers(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "05-all-hidden.png"))

        page.click('[data-testid="paint-layers-show"]')
        page.wait_for_timeout(900)
        note("show", {"layers": layers()})

        page.click('[data-testid="paint-layers-lock"]')
        page.wait_for_timeout(900)
        note("lock", {"layers": layers(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "06-all-locked.png"))

        page.click('[data-testid="paint-layers-unlock"]')
        page.wait_for_timeout(900)
        note("unlock", {"layers": layers()})

        # 撤销一次批量（全解）应回到全锁
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-unlock", {"layers": layers()})
        redo = page.query_selector('[data-testid="paint-redo"]')
        if redo is not None and not redo.is_disabled():
            redo.click()
            page.wait_for_timeout(900)
        note("redo-unlock", {"redo_disabled": None if redo is None else redo.is_disabled(), "layers": layers()})

        # 当前层上移：选底层的层名（summary），再点上移
        page.click('[data-testid="paint-layer-layer1"] summary')
        page.wait_for_timeout(300)
        up = page.query_selector('[data-testid="paint-layer-up"]')
        down = page.query_selector('[data-testid="paint-layer-down"]')
        note("before-move", {"up_disabled": None if up is None else up.is_disabled(), "down_disabled": None if down is None else down.is_disabled()})
        if up is not None and not up.is_disabled():
            up.click()
            page.wait_for_timeout(900)
        note("moved", {"layers": [layer[0] for layer in layers()], "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "07-layer-moved.png"))

        (OUT / "report-layer-batch.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
