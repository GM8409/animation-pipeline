"""UI v2 落地后的六帧对照截图：`_shots-after/01..06.png`（1440×900，与设计稿 `_shots/01..06.png` 一一对应）。

为什么单独一个脚本：设计稿是静态 HTML 帧，落地后的样子在真实应用里——只有同一个视口、同一个夹具、
同一个时刻截出来的 6 张，才能和稿子并排看"差在哪"。

跑法：`node tools/shots.mjs docs/design/ui-v2/shoot-after.py --reset --vite-port 5288`
    （runner 起 writer 5180 + vite，并把 SHOTS_VITE / SHOTS_WRITER 传进来）

六帧对应：
  01 绘画台·对象态   ← projects/_m0check（arm 素材）
  02 绘画台·编辑态   ← 同上，点「编辑」
  03 绘画台·骨架态   ← 同上，点「骨架」
  04 剪辑页·有内容   ← projects/_m5check（4 段）
  05 剪辑页·空态     ← projects/_m0check（1 段且没行为块）
  06 组件清单        ← docs/design/ui-v2/06-components.html（静态稿，重截只为并排看）
"""
import pathlib
import sys
import urllib.parse

ROOT = pathlib.Path(r"E:\github\animation-pipeline")
sys.path.insert(0, str(ROOT / "docs" / "shots"))

from playwright.sync_api import sync_playwright  # noqa: E402

from _stage import click_part, scene_center, click_scene  # noqa: E402
from _stage import vite, writer  # noqa: E402

OUT = pathlib.Path(__file__).parent / "_shots-after"
DESIGN = pathlib.Path(__file__).parent


def page_url(host: str, project: str) -> str:
    root = urllib.parse.quote(str(ROOT / "projects" / project), safe="")
    return "{}/host/{}/index.html?root={}&writer={}".format(vite(), host, root, writer())


def shoot(page, name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    page.screenshot(path=str(path))
    print(name, {"path": str(path)})


def open_paint(page, project: str = "_m0check") -> None:
    page.goto(page_url("paint", project))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
    page.wait_for_timeout(600)


def click_if(page, selector: str) -> bool:
    """工具条按钮点一下；找不到就明说（不静默糊过去，否则截图对不上还不知道）。"""
    node = page.locator(selector)
    if node.count() == 0:
        print("  ! 没找到", selector)
        return False
    node.first.click()
    page.wait_for_timeout(450)
    return True


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})

        # 01 / 02 / 03 —— 绘画台三态（编辑/骨架都要先在对象态选中一块，否则按钮是禁用的）
        open_paint(page)
        picked = True
        try:
            click_part(page, "board")
        except Exception as error:  # 部件 id 换了就退到画布中心，别让整脚本红
            print("  ! click_part(board) 失败：", error)
            picked = False
            cx, cy = scene_center(page)
            click_scene(page, cx, cy)
        page.wait_for_timeout(400)
        print("01 选中：", page.get_attribute('[data-testid="paint-shell"]', "data-part"))
        shoot(page, "01-paint-object.png")
        click_if(page, '[data-testid="paint-edit"]')
        shoot(page, "02-paint-edit.png")
        click_if(page, '[data-testid="paint-object"]')
        click_if(page, '[data-testid="paint-skeleton"]')
        shoot(page, "03-paint-skeleton.png")
        print("三态：", "picked" if picked else "fallback-center")

        # 04 —— 剪辑页有内容
        page.goto(page_url("app", "_m5check"))
        page.wait_for_selector('[data-testid="shell"][data-state="ready"]', timeout=20000)
        page.wait_for_timeout(900)
        shoot(page, "04-clip.png")

        # 05 —— 剪辑页空态：加一个空段（新段没有行为块，画布中间就是空态）。
        # 用 _m0check 而不是 _m5check：前者每次 --reset 都会从 fixtures 复原，加段不会留脏。
        page.goto(page_url("app", "_m0check"))
        page.wait_for_selector('[data-testid="shell"][data-state="ready"]', timeout=20000)
        page.wait_for_timeout(700)
        clicked = click_if(page, '[data-testid="add-segment"]')
        if not clicked:
            print("  ! 没找到 add-segment：05 截的是有内容态，不是空态")
        page.wait_for_timeout(900)
        empty = page.locator('[data-testid="stage-empty"]').count()
        print("05 stage-empty 节点数", empty)
        shoot(page, "05-clip-empty.png")

        # 06 —— 组件清单（静态稿，重截只为并排）
        page.goto((DESIGN / "06-components.html").as_uri())
        page.wait_for_timeout(500)
        shoot(page, "06-components.png")

        browser.close()


if __name__ == "__main__":
    main()