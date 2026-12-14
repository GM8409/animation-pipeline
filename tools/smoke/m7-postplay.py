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

"""剪辑页手测 7：播放过一次之后，核心操作还得都在。

为什么单拎一套：播放时的时钟走 `live-t` 旁路直写 DOM（不进 store、不重渲染），
这条路一旦把 React 的节点关系弄坏，坏的是**播放之后的所有事**，而单独测每个功能
（没播过）全都绿。2026-12-16 的时钟 bug 就是这么漏的。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位。
"""
from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def intro():
    with open(CLIP, encoding="utf-8") as f:
        return json.load(f)


def total_duration():
    """整部片的时长：`project.json` 的段表逐段读 `duration` 累加（与坞里那个总长同一个口径）。"""
    with open(PROJ / "project.json", encoding="utf-8") as f:
        clips = json.load(f)["clips"]
    return sum(json.load(open(PROJ / entry["file"], encoding="utf-8"))["duration"] for entry in clips)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="timeline-dock"]', timeout=20000)
    page.wait_for_timeout(500)

    # 先播一次再暂停：后面每一步都在"播过"的状态下做
    page.keyboard.press("Space")
    page.wait_for_timeout(700)
    page.keyboard.press("Space")
    page.wait_for_timeout(500)
    paused = page.inner_text('[data-testid="clock"]')
    check("播了 0.7s 再停住", not paused.startswith("0.00"), paused)

    page.locator('[data-testid="rail-layers"]').click()
    page.wait_for_timeout(300)
    page.locator('[data-testid="instance-A"]').click()
    page.wait_for_timeout(300)
    check("还能选中实例", page.get_attribute('[data-testid="shell"]', "data-selected") == "A")

    before = len(intro()["behaviors"])
    page.select_option('[data-testid="add-verb"]', "move")
    page.locator('[data-testid="add-block"]').click()
    page.wait_for_timeout(1100)
    check("还能加块", len(intro()["behaviors"]) == before + 1, f"{before} → {len(intro()['behaviors'])}")

    # 拖块改起点不在这里测：这套脚本排在七套最后，工程已经被前面几套改过（m6 加了 seg1、
    # m5-subs 已经建了字幕轨），新加的块常常与已有块重叠，指针落点会先命中上层那块。
    # 块拖动由 m5-subs（字幕块拖动）覆盖，这里是"播放之后还能不能改"的冒烟，不等于拖拽专测。

    page.keyboard.press("Control+z")
    page.wait_for_timeout(900)
    check("撤销把刚加的那块退掉", len(intro()["behaviors"]) == before, str(len(intro()["behaviors"])))

    subs_before = sum(len(channel["blocks"]) for channel in intro()["channels"] if channel["channel"] == "text")
    page.locator('[data-testid="add-sub"]').click()
    page.wait_for_timeout(1000)
    subs_after = sum(len(channel["blocks"]) for channel in intro()["channels"] if channel["channel"] == "text")
    check("还能加字幕", subs_after == subs_before + 1, f"{subs_before} → {subs_after}")
    # 回执只有一份（host/app/status.ts）：撤销那句话说出去之后，加字幕这句必须能盖住它。
    # 否则手测看到的是"我加了字幕，右栏还在说已撤销上一版"，以为没加进去。
    receipt = page.inner_text('[data-testid="props-status"]')
    check("加字幕的回执盖住了撤销那句", "字幕" in receipt and "撤销" not in receipt, receipt)

    page.locator('[data-testid="rail-projects"]').click()
    page.wait_for_timeout(300)
    was = intro()["duration"]
    field = page.locator('[data-testid="duration-intro"]')
    field.fill(str(round(was + 0.5, 2)))
    field.press("Enter")
    page.wait_for_timeout(1100)
    check("还能改段长", abs(intro()["duration"] - (was + 0.5)) < 1e-6, f"{was} → {intro()['duration']}")
    total_now = page.inner_text('[data-testid="clock"]').split("/")[1].strip()
    expected = total_duration()
    check("总长跟着 +0.5", total_now.startswith(f"{expected:.2f}"), f"{total_now} vs {expected:.2f}")

    page.screenshot(path=f"{SHOT}\\99-postplay.png")
    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)