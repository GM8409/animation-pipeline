"""M1-02 手测：线坞「从选中边建面」的门槛与错误提示。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-fill.py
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
        note("idle", {
            "count": text(page, "edit-selected-count"),
            "disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None,
        })

        # 先把上边细分成 8 段，好在线模式里凑出 3 条不同的边（大形状的直边很长，一条边只能点中一次）
        cx = box["x"] + box["width"] / 2
        y = box["y"] + 20
        hit = None
        while y < box["y"] + box["height"] - 20:
            page.mouse.click(cx, y)
            page.wait_for_timeout(40)
            if (text(page, "edit-selected-count") or "").startswith("已选 1 /"):
                hit = y
                break
            y += 6
        if hit is None:
            raise SystemExit("没扫到边")
        page.fill('[data-testid="paint-sub-n"]', "8")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        note("subdivided", {"count": text(page, "edit-selected-count")})

        # 三条相邻子边：同在细分数后的上边，x 各隔 ~14px
        hits = []
        for dx in (-42, -14, 14):
            x = cx + dx
            page.mouse.click(x, hit)
            page.wait_for_timeout(80)
            if (text(page, "edit-selected-count") or "").startswith("已选 1 /"):
                hits.append((x, hit))
        note("hits", {"pairs": hits})

        # 1 条边时仍禁用
        note("one-edge", {"disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None})

        # Shift 累加到 3 条
        page.mouse.click(hits[0][0], hits[0][1])
        page.wait_for_timeout(80)
        page.keyboard.down("Shift")
        for x, yy in hits[1:]:
            page.mouse.click(x, yy)
            page.wait_for_timeout(80)
        page.keyboard.up("Shift")
        page.wait_for_timeout(150)
        note("three-edges", {
            "count": text(page, "edit-selected-count"),
            "disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None,
        })
        page.screenshot(path=str(OUT / "06-fill-three-edges.png"))

        # 面边不能围面：点了应报错而不是改坏
        page.click('[data-testid="paint-fill-edges"]')
        page.wait_for_timeout(600)
        note("reject", {"status": text(page, "paint-status"), "count": text(page, "edit-selected-count")})
        page.screenshot(path=str(OUT / "07-fill-reject.png"))

        (OUT / "report-fill.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
