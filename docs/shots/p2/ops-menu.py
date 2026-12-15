"""P2 · 右键面板（`StageOpsMenu` / `useStageOps`）实测：这块是从 `PaintStage` 切出来的，
只剩"摆位置 + 分发回调"，所以要钉住的是**开关时机**与**回调真的到**。

判据：
  1. 对象态右键 → 面板出现；
  2. 点面板外（画布别处）→ 面板关（它有一层透明 backdrop 吃掉这一次点击）；
  3. 再右键 → Esc 关；
  4. 面板里改步长 → 提示行跟着变（`onStep` 透传到 `paint.step`，没在这一层被吞）。

跑法：node tools/shots.mjs docs/shots/p2/ops-menu.py --reset
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, open_proto, paint_url, right_scene

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent

report = []


def note(name, **kw):
    report.append({"step": name, **kw})
    print(name, json.dumps(kw, ensure_ascii=False))


def menu(page):
    return page.query_selector('[data-testid="paint-ops-menu"]')


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(500)
        open_proto(page)

        right_scene(page, -200, -200)
        page.wait_for_timeout(280)
        el = menu(page)
        note("object-rmb", open=el is not None, text="" if el is None else el.inner_text().split("\n")[0])
        page.screenshot(path=str(OUT / "ops-menu-1-open.png"))

        # 点面板外：backdrop 收菜单（局部坐标点空白处）
        click_scene(page, 200, 200)
        page.wait_for_timeout(250)
        note("click-outside", open=menu(page) is not None)

        right_scene(page, -200, -200)
        opened = menu(page) is not None
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        note("esc-close", opened=opened, after=menu(page) is not None)

        # 选中一件实例：步长块只在"选了实例"时露出（骨没有键盘微调）
        part = page.query_selector('[data-testid^="dock-part-"]')
        if part is not None:
            part.click()
            page.wait_for_timeout(300)
        right_scene(page, 62.81, 47.02)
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
