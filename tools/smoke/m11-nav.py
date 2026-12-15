"""剪辑页手测 12：两页互跳（剪辑 ↔ 绘画台）。

用户口径是"把 draw 和剪辑放一个界面里，从这边能直接到那边"。两页是两套 shell，
切页 = 换 index.html，所以这套盯的是**走过去以后别丢东西**：
  1. 剪辑竖条「绘画 · 做素材」真跳到绘画台，且 `?proto=` 带的是刚才选中的那份素材
     （落地面包屑就是它，不是"先选一份素材"的空台面）；
  2. 绘画台竖条「剪辑 · 排片子」跳回来，时钟与选中实例都还是走之前那个；
  3. 落地后按 F5：时钟回 0 —— 位置只接一次，刷新不该又跳回去。

前提：5199 vite、5180 writer 活着；`projects/_m5check` 已从 demo 复位。
这套不写盘（只在会话里记一次位置，读完即删）。
"""
import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
BASE = "http://localhost:5199/host"
APP = f"{BASE}/app/index.html?root={quote(str(PROJ), safe='')}&writer=http://127.0.0.1:5180"

from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def clock_of(page):
    return page.locator('[data-testid="clock"]').inner_text().split("/")[0].strip()


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(APP)
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(500)

    # 选中例子里的卡片 A，再把播放头拖离 0
    page.locator('[data-testid="rail-layers"]').click()
    page.wait_for_timeout(400)
    page.locator('[data-testid="instance-A"]').first.click()
    page.wait_for_timeout(300)
    track = page.locator('[data-testid="timeline-track"]')
    box = track.bounding_box()
    # 点「刻度带」（track 顶上那 ~20px）而不是 track 正中：选中实例后行为行会长出来，
    # 正中那一带可能正好压在某个块上——点块是"跳块头"（时钟回块起点），不是 seek。
    # 断言仍是"停在非 0 的时刻"，只是把这一下点在真能 seek 的带上（实测 dy=12 稳定落到 scale）。
    page.mouse.click(box["x"] + box["width"] * 0.35, box["y"] + 12)
    page.wait_for_timeout(400)
    before = clock_of(page)
    selected = page.get_attribute('[data-testid="shell"]', "data-selected")
    check("剪辑：停在非 0 的时刻且选着 A", before != "0.00" and selected == "A", f"{before} / {selected}")

    # 剪辑 → 绘画台
    with page.expect_navigation(timeout=20000):
        page.locator('[data-testid="rail-paint"]').click()
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
    page.wait_for_timeout(500)
    check("跳到了绘画台", "/host/paint/index.html" in page.url, page.url)
    kind = page.get_attribute('[data-testid="paint-shell"]', "data-kind")
    check("落地就选着刚编的那份素材 card", kind == "card", repr(kind))
    check("地址上带着 proto=card", "proto=card" in page.url, page.url)

    # 绘画台 → 剪辑
    with page.expect_navigation(timeout=20000):
        page.locator('[data-testid="paint-clip"]').click()
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(900)
    after = clock_of(page)
    back_sel = page.get_attribute('[data-testid="shell"]', "data-selected")
    check("回到剪辑：时钟接回原处", after == before, f"{before} → {after}")
    check("回到剪辑：选中实例接回来", back_sel == "A", repr(back_sel))

    # 刷新：位置只消费一次
    page.reload()
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(800)
    check("刷新后回 0：位置不重复消费", clock_of(page) == "0.00", clock_of(page))
    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
raise SystemExit(1 if bad else 0)