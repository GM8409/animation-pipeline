"""M0 手测：绑定入口（M0-03）与撤销/重做（M0-02）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m0\\m0-check.py
前提：vite dev（localhost:5173）+ writer（PORT=5180，root=projects/_m0check）。
"""
import json
import pathlib
import sys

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
        note("open", {"kind": page.get_attribute('[data-testid="paint-shell"]', "data-kind")})

        # 选中唯一部件
        part_btn = page.query_selector('[data-testid^="dock-part-"]')
        part_btn.click()
        page.wait_for_timeout(300)
        note("bind-row", {"text": text(page, "part-bind-status"), "has-unbind": page.query_selector('[data-testid="part-unbind"]') is not None})
        page.screenshot(path=str(OUT / "01-object-bind-row.png"))

        # 进骨架态看「已绑定部件」
        page.click('[data-testid="paint-skeleton"]')
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-skeleton-tab-tree"]')
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-bone-upper"]')
        page.wait_for_timeout(300)
        page.click('[data-testid="paint-skeleton-tab-pose"]')
        page.wait_for_timeout(300)
        note("pose-binds", {"text": text(page, "paint-pose-binds")})
        page.screenshot(path=str(OUT / "02-pose-binds.png"))

        # 回对象态 → 编辑 → 改一个数值 → Ctrl+Z 应只退一步且不出编辑
        page.click('[data-testid="paint-object"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
        mode = page.get_attribute('[data-testid="paint-shell"]', "data-mode")
        note("edit-mode", {"mode": mode})

        # 编辑 · 骨架：改「静息角」走 draft.edit（草稿），完成按钮应亮起来
        page.click('[data-testid="paint-sub-bone"]')
        page.wait_for_timeout(400)
        ang = page.query_selector('[data-testid="ang-upper"]')
        if ang is not None:
            ang.click()
            ang.fill("35")
            ang.press("Enter")
            page.wait_for_timeout(400)
        note("after-edit", {"status": text(page, "paint-status"), "done-enabled": not page.is_disabled('[data-testid="paint-done"]') if page.query_selector('[data-testid="paint-done"]') else None})

        page.keyboard.press("Control+z")
        page.wait_for_timeout(300)
        note("after-ctrl-z", {
            "mode": page.get_attribute('[data-testid="paint-shell"]', "data-mode"),
            "status": text(page, "paint-status"),
            "redo-disabled": page.is_disabled('[data-testid="paint-redo"]'),
        })
        page.screenshot(path=str(OUT / "03-edit-undo.png"))

        page.keyboard.press("Control+Shift+z")
        page.wait_for_timeout(300)
        note("after-ctrl-shift-z", {
            "status": text(page, "paint-status"),
            "redo-disabled": page.is_disabled('[data-testid="paint-redo"]'),
        })
        page.screenshot(path=str(OUT / "04-edit-redo.png"))

        # 对象态撤销：应回到文档层（这里只验证不报错、状态文案）
        page.click('[data-testid="paint-object"]')
        page.wait_for_timeout(300)
        page.keyboard.press("Control+z")
        page.wait_for_timeout(1200)
        note("object-undo", {"status": text(page, "paint-status")})

        browser.close()
        (OUT / "m0-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()



