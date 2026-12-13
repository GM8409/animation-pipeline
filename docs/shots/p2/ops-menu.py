"""P2 · 右键面板（`StageOpsMenu` / `useStageOps`）实测：这块是从 `PaintStage` 切出来的，
只剩"摆位置 + 分发回调"，所以要钉住的是**开关时机**与**回调真的到**。

判据：
  1. 对象态右键 → 面板出现；
  2. 点面板外（画布别处）→ 面板关（它有一层透明 backdrop 吃掉这一次点击）；
  3. 再右键 → Esc 关；
  4. 面板里改步长 → 提示行跟着变（`onStep` 透传到 `paint.step`，没在这一层被吞）。

跑法：`node tools/shots.mjs docs/shots/p2/ops-menu.py`
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
OUT = pathlib.Path(__file__).parent

report = []


def note(name, **kw):
    report.append({"step": name, **kw})
    print(name, json.dumps(kw, ensure_ascii=False))


def menu(page):
    return page.query_selector('[data-testid="paint-ops-menu"]')


def rmb(page, box, fx=0.45, fy=0.45):
    page.mouse.click(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy, button="right")
    page.wait_for_timeout(280)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(500)

        canvas = page.query_selector('[data-testid="paint-shell"] canvas')
        box = canvas.bounding_box()
        rmb(page, box)
        el = menu(page)
        note("object-rmb", open=el is not None, text="" if el is None else el.inner_text().split("\n")[0])
        page.screenshot(path=str(OUT / "ops-menu-1-open.png"))

        # 点面板外：backdrop 收菜单
        page.mouse.click(box["x"] + box["width"] * 0.2, box["y"] + box["height"] * 0.8)
        page.wait_for_timeout(250)
        note("click-outside", open=menu(page) is not None)

        rmb(page, box)
        opened = menu(page) is not None
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        note("esc-close", opened=opened, after=menu(page) is not None)

        # 选中一件实例：步长块只在"选了实例"时露出（骨没有键盘微调）
        part = page.query_selector('[data-testid^="dock-part-"]')
        if part is not None:
            part.click()
            page.wait_for_timeout(300)
        rmb(page, box)
        field = page.query_selector('[data-testid="paint-step-px"]')
        if field is None:
            note("step-changed", hint="(没有步长输入框)")
        else:
            before_value = field.get_attribute("value")
            field.fill("4")
            field.dispatch_event("change")
            page.wait_for_timeout(300)
            after = page.query_selector('[data-testid="paint-step-px"]')
            note(
                "step-changed",
                before=before_value,
                after=None if after is None else after.get_attribute("value"),
                menu=menu(page) is not None,
            )
        page.screenshot(path=str(OUT / "ops-menu-2-step.png"))

        browser.close()


if __name__ == "__main__":
    main()
