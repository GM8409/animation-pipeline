"""M1-01 手测：边细分（2–32 段）+ 改段数从基准重刷 + 一次编辑一步撤销。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-subdivide.py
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

        canvas = page.query_selector("canvas")
        box = canvas.bounding_box()
        note("canvas", {"x": box["x"], "y": box["y"], "w": box["width"], "h": box["height"]})
        note("before", {"count": text(page, "edit-selected-count"), "dock": text(page, "paint-subdivide")})
        page.screenshot(path=str(OUT / "01-edge-empty.png"))

        cx = box["x"] + box["width"] / 2
        y = box["y"] + 20
        hit = None
        while y < box["y"] + box["height"] - 20:
            page.mouse.click(cx, y)
            page.wait_for_timeout(40)
            picked = text(page, "edit-selected-count") or ""
            if picked.startswith("已选 1 /"):
                hit = y
                break
            y += 6
        note("edge-hit", {"y": hit, "count": text(page, "edit-selected-count"), "has-sub": page.query_selector('[data-testid="paint-subdivide"]') is not None})
        page.screenshot(path=str(OUT / "02-edge-selected.png"))
        if hit is None:
            raise SystemExit("没点到边，扫描失败")

        # 段数 8 → 细分
        page.fill('[data-testid="paint-sub-n"]', "8")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        after8 = text(page, "edit-selected-count") or ""
        note("after-8", {"detail": after8, "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "03-after-8.png"))

        # 改段数 4 → 应从原边重刷成 4 段（点表 32+3，而不是在 8 段上再分）
        page.fill('[data-testid="paint-sub-n"]', "4")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        after4 = text(page, "edit-selected-count") or ""
        note("after-4", {"detail": after4, "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "04-after-4-rerun.png"))

        # 两次 Ctrl+Z：一次编辑退一步
        page.keyboard.press("Control+z")
        page.wait_for_timeout(500)
        undo1 = text(page, "edit-selected-count") or ""
        page.keyboard.press("Control+z")
        page.wait_for_timeout(500)
        undo2 = text(page, "edit-selected-count") or ""
        note("undo", {"once": undo1, "twice": undo2})
        page.screenshot(path=str(OUT / "05-after-undo2.png"))

        (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()

