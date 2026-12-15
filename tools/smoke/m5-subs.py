import json
import pathlib
import sys
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
CLIP = PROJ / "clips" / "intro.json"
SHOT = str(REPO / "docs" / "shots" / "m5")

"""剪辑页手测 4：字幕（加一句 → 落播放头 → 改文本 → 拖块 → 删块 + 撤销）。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位。
"""
from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def subs():
    with open(CLIP, encoding="utf-8") as f:
        doc = json.load(f)
    for channel in doc["channels"]:
        if channel["channel"] == "text":
            return channel["blocks"]
    return None


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="timeline-dock"]', timeout=20000)

    # 1. 加一句：落在播放头、自动选中、面板出现
    page.locator('[data-testid="add-sub"]').click()
    page.wait_for_timeout(700)
    blocks = subs()
    check("加一句后文件里有 text 轨", blocks is not None and len(blocks) == 1, str(blocks))
    check("新块默认 1.5s", abs((blocks or [{}])[0].get("dur", 0) - 1.5) < 1e-6, str(blocks))
    panel = page.locator('[data-testid="sub-panel"]')
    check("属性坞切到字幕面板", panel.count() == 1)
    check("面板说在播（播放头落在块里）", panel.get_attribute("data-live") == "1")
    check("时间轴字幕轨有 1 块", page.locator('[data-testid="sub-lane"]').get_attribute("data-count") == "1")
    page.screenshot(path=f"{SHOT}\\30-sub-added.png")

    # 2. 改文本：回车提交
    page.locator('textarea[data-testid^="sub-text-"]').fill("第一句字幕")
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    check("文本落盘", (subs() or [{}])[0].get("text") == "第一句字幕", str(subs()))

    # 3. 拖块 +60px：拖动中不落盘、松手写一次
    px = float(page.locator('[data-testid="timeline-track"]').get_attribute("data-px"))
    block = page.locator('[data-testid="behavior-track"] [data-kind="sub"]').first
    box = block.bounding_box()
    x0, y0 = box["x"] + 20, box["y"] + box["height"] / 2
    page.mouse.move(x0, y0)
    page.mouse.down()
    page.mouse.move(x0 + 60, y0, steps=6)
    page.wait_for_timeout(150)
    during = (subs() or [{}])[0].get("at")
    page.mouse.up()
    page.wait_for_timeout(700)
    after = (subs() or [{}])[0].get("at")
    check("拖动中盘上不动", during == 0, f"at={during}")
    check("松手落盘（60px / px·s⁻¹）", abs((after or 0) - 60 / px) < 0.02, f"at={after}")

    # 4. 撤销回去
    page.keyboard.press("Control+z")
    page.wait_for_timeout(600)
    check("Ctrl+Z 回到原位", (subs() or [{}])[0].get("at") == 0, str(subs()))

    # 5. 删块 + 撤销
    # 撤销只换 scene、不动会话选中，但 scene 重载后字幕面板未必还挂着——显式点回 s1 把选中建出来，
    # 再点删除。别假设"撤销后选中还在"。
    page.locator('[data-kind="sub"][data-bid="s1"]').click()
    page.wait_for_timeout(200)
    # 有限等删除按钮：到点没出现就记一条可读的红，不裸奔成 uncaught TimeoutError。
    del_btn = page.locator('[data-testid="del-sub-s1"]')
    appeared = False
    for _ in range(30):
        if del_btn.count() == 1:
            appeared = True
            break
        page.wait_for_timeout(100)
    check("撤销后点回 s1，删除按钮出现", appeared)
    if appeared:
        del_btn.click()
        page.wait_for_timeout(700)
        check("删掉后 0 块（轨还在）", subs() == [], str(subs()))
        page.keyboard.press("Control+z")
        page.wait_for_timeout(700)
        check("撤销把字幕还原", len(subs() or []) == 1, str(subs()))
    page.screenshot(path=f"{SHOT}\\31-sub-restored.png")

    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)