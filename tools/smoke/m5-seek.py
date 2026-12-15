import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
CLIP = PROJ / "clips" / "intro.json"

from playwright.sync_api import sync_playwright
import sys

bad = []
def check(name, cond, note=""):
    if not cond:
        bad.append(name)
    print(("  ok   " if cond else "  FAIL ") + name + (("  " + note) if note else ""))

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL)
    pg.wait_for_selector('[data-testid="shell"]', timeout=20000)
    pg.wait_for_timeout(600)
    tr = pg.locator('[data-testid="timeline-track"]')
    px = float(tr.get_attribute("data-px"))
    box = tr.bounding_box()

    def seek(t):
        pg.mouse.click(box["x"] + t * px, box["y"] + 4)
        pg.wait_for_timeout(500)

    seek(0.1)
    a = pg.locator("canvas").first.screenshot()
    seek(2.0)
    c = pg.locator("canvas").first.screenshot()
    check("点轨道 0.1 → 2.0，画面跟着换", a != c)

    # 段条跳到 outro（6s）
    pg.locator('[data-testid="clip-bar"] button').last.click()
    pg.wait_for_timeout(600)
    clock = pg.locator('[data-testid="clock"]').inner_text()
    d = pg.locator("canvas").first.screenshot()
    check("点段条 outro 跳到 6.00", clock.strip().startswith("6.00"), clock)
    check("跳段后画面也换了", d != c)

    # 播放到末尾自动停（此刻在 outro 段，轨道刻度是段内时刻：段内 1.2 = 全片 7.2）
    seek(1.2)
    pg.keyboard.press("Space")
    clock = ""
    for _ in range(20):
        pg.wait_for_timeout(200)
        clock = pg.locator('[data-testid="clock"]').inner_text()
        if clock.strip().startswith("8.00"):
            break
    check("播到末尾停在 8.00", clock.strip().startswith("8.00"), clock)

    # 删除实例：选中 card 实例（右下角那张），删 → 盘上少一条 appear → 撤销回来
    pg.locator('[data-testid="rail-projects"]').click()
    pg.wait_for_timeout(200)
    pg.locator('[data-testid="create-badge"]').click()
    pg.wait_for_timeout(900)
    pg.locator('[data-testid="rail-layers"]').click()
    pg.wait_for_timeout(300)
    before = pg.locator('[data-testid^="instance-"]').count()
    pg.locator('[data-testid="instance-badge"]').click()
    pg.wait_for_timeout(300)
    n = pg.locator('[data-testid="delete-instance"]').count()
    check("选中实例后有删除按钮", n == 1)
    if n == 1:
        pg.locator('[data-testid="delete-instance"]').click()
        pg.wait_for_timeout(900)
        after = pg.locator('[data-testid^="instance-"]').count()
        check("删掉后图层列表少一个", after == before - 1, f"{before} → {after}")
        pg.keyboard.press("Control+z")
        pg.wait_for_timeout(900)
        back = pg.locator('[data-testid^="instance-"]').count()
        check("撤销把它加回来", back == before, f"{back}")

    # 回归（2026-12-16）：播放过一次之后，时钟还得跟着 seek 走。
    # 当时的 bug 是 `el.textContent = ...` 把 React 的 Text 节点换掉了——之后 React 把新数字写进
    # 已经脱离文档的旧节点，画面跟着 seek 动、数字冻在暂停那一刻，看起来像"seek 坏了"。
    pg.locator('[data-testid="clip-bar"] button').first.click()
    pg.wait_for_timeout(600)
    clock = pg.locator('[data-testid="clock"]').inner_text()
    check("播过之后点段条回 0.00，时钟得跟着走", clock.strip().startswith("0.00"), clock)

    check("无页面报错", errs == [], str(errs[:2]))
    pg.screenshot(path=str(REPO / "docs" / "shots" / "m5") + "/32-seek.png")
    b.close()

print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红：{bad}")
sys.exit(0 if not bad else 1)


