import json
import pathlib
import sys
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
SHOT = str(REPO / "docs" / "shots" / "m5")

"""剪辑页手测 6：段表（加段 → 在新段里造实例 → 加块 → 播 → 删段 → 撤销）。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位。

这一套盯的是**段的边界**：新段是不是真空的、造实例落没落到新段、删段之后时间轴与播放头
有没有跟着收回来。这四件事任何一件错位，人都会觉得"我加的那一段是假的"。
"""
from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def read(name):
    with open(PROJ / "clips" / name, encoding="utf-8") as f:
        return json.load(f)


def project():
    with open(PROJ / "project.json", encoding="utf-8") as f:
        return json.load(f)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(400)

    # 1. 加段：登记 + 文件 + 播放头跳到新段起点
    page.locator('[data-testid="add-segment"]').click()
    page.wait_for_timeout(1200)
    ids = [entry["clip"] for entry in project()["clips"]]
    check("登记表多一段 seg1", ids == ["intro", "body", "outro", "seg1"], str(ids))
    check("clips/seg1.json 落盘", (PROJ / "clips" / "seg1.json").exists())
    check("侧栏段数 4", page.locator('[data-testid="segment-list"]').get_attribute("data-count") == "4")
    check("播放头跳到新段起点（8.00s）", page.inner_text('[data-testid="clock"]').startswith("8.00"), page.inner_text('[data-testid="clock"]'))
    check("新段是空的", read("seg1.json")["behaviors"] == [])
    page.screenshot(path=f"{SHOT}\\80-segment-added.png")

    # 2. 在新段里造实例：必须落 seg1.json，不能写进别的段
    page.locator('[data-testid="create-card"]').click()
    page.wait_for_timeout(1200)
    fresh = read("seg1.json")
    check("造实例落进新段", len(fresh["behaviors"]) == 1 and fresh["behaviors"][0]["action"] == "appear", str(fresh["behaviors"]))
    check("别的段没被改", read("intro.json")["behaviors"][0]["params"]["x"] == -360)

    # 3. 加一块：选 move，落到新段
    page.locator('[data-testid="rail-layers"]').click()
    page.wait_for_timeout(300)
    page.locator('[data-testid="instance-list"] button').first.click()
    page.wait_for_timeout(300)
    page.select_option('[data-testid="add-verb"]', "move")
    page.locator('[data-testid="add-block"]').click()
    page.wait_for_timeout(1200)
    verbs = [(b["bid"], b["action"]) for b in read("seg1.json")["behaviors"]]
    check("新段里多一块 move", verbs == [("b1", "appear"), ("b2", "move")], str(verbs))

    # 4. 播一秒：跨段边界不炸
    page.locator('[data-testid="play"]').click()
    page.wait_for_timeout(900)
    page.locator('[data-testid="play"]').click()
    clock = page.inner_text('[data-testid="clock"]')
    check("播起来（时钟走过 8.00）", not clock.startswith("8.00"), clock)

    # 5. 删段：登记摘掉、时间轴收回到 3 段
    # 段列表只在「素材」视图里有（「图层」视图看的是本段实例），所以先切回去。
    page.locator('[data-testid="rail-projects"]').click()
    page.wait_for_timeout(300)
    page.locator('[data-testid="del-segment-seg1"]').click()
    page.wait_for_timeout(1200)
    check("登记表回到 3 段", [entry["clip"] for entry in project()["clips"]] == ["intro", "body", "outro"])
    check("侧栏段数 3", page.locator('[data-testid="segment-list"]').get_attribute("data-count") == "3")
    check("段文件留在磁盘（撤销栈不删文件）", (PROJ / "clips" / "seg1.json").exists())

    # 6. 撤销：登记恢复
    page.keyboard.press("Control+z")
    page.wait_for_timeout(1200)
    check("Ctrl+Z 把段还原", [entry["clip"] for entry in project()["clips"]] == ["intro", "body", "outro", "seg1"])
    page.screenshot(path=f"{SHOT}\\81-segment-restored.png")

    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)