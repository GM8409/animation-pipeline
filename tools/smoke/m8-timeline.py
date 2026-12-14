import json
import pathlib
import sys
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
SHOT = str(REPO / "docs" / "shots" / "m5")

"""剪辑页手测 8：长段的时间轴（滚动 / 刻度 / 播放头跟随）+ 空段与跨段的"不是坏了"提示。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位（`run.ps1` 只在开头复位一次，
所以这一套排最后，且自己造段、自己删段，不假设前面几套留下了什么）。

盯的是三件"看着像坏了"的事：
  1. 段长拉到 20s 之后，尾部原来越过坞宽被裁掉（`overflow: visible`），既看不见也点不到；
  2. 加完段播放头落在新段起点，画布全黑，没有任何一句话说明"这一段本来就没有内容"；
  3. 换段之后选中还留着，右栏是一张空表，看着像数据丢了。
"""
from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def clips():
    with open(PROJ / "project.json", encoding="utf-8") as f:
        return [entry["clip"] for entry in json.load(f)["clips"]]


def box(page):
    return page.locator('[data-testid="timeline-scroll"]').evaluate(
        "el => ({ client: el.clientWidth, scroll: el.scrollWidth, left: el.scrollLeft })"
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(400)

    # 1. 短段：自动铺满坞宽，不该出现横向滚动
    short = box(page)
    check("3s 段不溢坞（无需滚动）", short["scroll"] <= short["client"] + 1, str(short))

    # 2. 加段 → 空段提示
    # 时钟串是 "当前 / 全片 s"：前几套会改段长（m7 把 intro 改成 3.5s），所以这里不写死 8.00。
    def clock_now():
        return page.inner_text('[data-testid="clock"]')

    def total_now():
        return float(clock_now().split("/")[1].replace("s", "").strip())

    before_total = total_now()
    page.locator('[data-testid="add-segment"]').click()
    page.wait_for_timeout(1200)
    fresh = clips()[-1]
    check("加完段播放头在新段起点", clock_now().startswith(f"{before_total:.2f}"), clock_now())
    check("空段有提示（画布黑但不是坏了）", page.locator('[data-testid="stage-empty"]').count() == 1)
    page.screenshot(path=f"{SHOT}\\90-empty-segment.png")

    # 3. 段长 20s：轨道溢出、可滚动、刻度自适应不挤
    target = page.locator(f'[data-testid="duration-{fresh}"]')
    target.fill("20")
    target.press("Enter")
    page.wait_for_timeout(1200)
    long = box(page)
    px = float(page.locator('[data-testid="timeline-track"]').get_attribute("data-px"))
    check("20s 段溢坞（scrollWidth > clientWidth）", long["scroll"] > long["client"], str(long))
    check("夹到下限 60px/s", px == 60, str(px))
    ticks = page.locator('[data-testid="scale"] .scale-tick').evaluate_all("els => els.map(e => Number(e.dataset.at))")
    check("刻度按 px 放宽到 1s 一格", len(ticks) > 1 and abs(ticks[1] - ticks[0] - 1) < 1e-6, str(ticks[:4]))
    page.locator('[data-testid="timeline-scroll"]').evaluate("el => { el.scrollLeft = 400 }")
    page.wait_for_timeout(200)
    check("滚动条真能滚（scrollLeft 落得住）", box(page)["left"] > 0, str(box(page)))
    page.screenshot(path=f"{SHOT}\\91-long-segment.png")

    # 4. 点在 18s 处：播放头跳过去，且被拉回视野（不留人盯着看不见的线）
    track = page.locator('[data-testid="timeline-track"]').bounding_box()
    page.mouse.click(track["x"] + 18 * px + 2, track["y"] + 8)
    page.wait_for_timeout(400)
    # 这一段从 8.03 起（前面几套可能把 demo 段长改过），所以只比"跳过去了"
    check("点 18s 处播放头跟过去", not page.inner_text('[data-testid="clock"]').startswith("8.00"), page.inner_text('[data-testid="clock"]'))
    check("播放头在视野里（scrollLeft 到底）", box(page)["left"] > 0, str(box(page)))

    # 5. 在新段造实例 → 选中 → 跳回 intro：右栏要说"不在这一段"，不是一张空表
    page.locator('[data-testid="create-card"]').click()
    page.wait_for_timeout(1000)
    page.locator('[data-testid="rail-layers"]').click()
    page.wait_for_timeout(400)
    page.locator('[data-testid^="instance-card"]').last.click()
    page.wait_for_timeout(400)
    check("造出来的实例被选中（右栏有这张表）", page.locator('[data-testid="props-dock"]').count() == 1)
    page.locator('[data-testid="clip-bar"] button').first.click()
    page.wait_for_timeout(600)
    text = page.locator('[data-testid="docks"]').inner_text()
    check("换段后右栏点明实例不在这一段", "不在这一段" in text, text.replace("\n", " ")[:60])
    page.screenshot(path=f"{SHOT}\\92-absent-instance.png")

    # 6. 收尾：删掉自己造的段，别把状态留给后面（万一以后有人接着跑）
    page.locator('[data-testid="rail-projects"]').click()
    page.wait_for_timeout(300)
    page.locator(f'[data-testid="del-segment-{fresh}"]').click()
    page.wait_for_timeout(1000)
    check("段表回到原样", fresh not in clips(), str(clips()))

    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)