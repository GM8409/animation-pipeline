import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
CLIP = PROJ / "clips" / "intro.json"

"""剪辑页手测：段条跳段 + 播放头点定位（2026-12-15 夜）。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位。
"""
import sys
from playwright.sync_api import sync_playwright

SHOT = str(REPO / "docs" / "shots" / "m5")

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="shell"]', timeout=20000)

    clock = page.locator('[data-testid="clock"]')

    def now():
        return float(clock.inner_text().split("/")[0].strip())

    # 1. 段条存在，当前段是 intro
    page.wait_for_selector('[data-testid="clip-chip-intro"]', timeout=10000)
    chips = page.locator('[data-testid^="clip-chip-"]')
    n = chips.count()
    check("段条有三段", n == 3, f"{n} 个")
    cur = page.locator('[data-testid="clip-chip-intro"]').get_attribute("data-current")
    check("当前段标在 intro", cur == "1", f"data-current={cur}")
    page.screenshot(path=f"{SHOT}\\10-dock.png")

    # 2. 点 body：播放头跳到 body 的头（intro 3s 起）
    page.locator('[data-testid="clip-chip-body"]').click()
    t_body = now()
    check("点 body 跳到 3.00s", abs(t_body - 3.0) < 0.02, f"{t_body:.2f}")
    cur = page.locator('[data-testid="clip-chip-body"]').get_attribute("data-current")
    check("当前段跟到 body", cur == "1", f"data-current={cur}")

    # 3. 点 outro
    page.locator('[data-testid="clip-chip-outro"]').click()
    t_out = now()
    check("点 outro 跳过去", 5.5 < t_out <= 8.0, f"{t_out:.2f}")
    page.screenshot(path=f"{SHOT}\\11-outro.png")

    # 4. 回 intro，再在轨道空白处点一下定位
    page.locator('[data-testid="clip-chip-intro"]').click()
    track = page.locator('[data-testid="timeline-track"]')
    box = track.bounding_box()
    if box is None:
        check("轨道有布局", False)
    else:
        px = float(page.locator('[data-testid="timeline-track"]').get_attribute("data-px"))
        page.mouse.click(box["x"] + px + 1, box["y"] + 40)  # 按坞实测的 px/s 点约 1.0s
        t_click = now()
        check("点轨道定位到约 1.0s", 0.85 < t_click < 1.15, f"{t_click:.2f}")

        # 5. 拖播放头：按下后往右拉，时钟跟着走；松手停住
        page.mouse.move(box["x"] + px, box["y"] + 40)
        page.mouse.down()
        page.mouse.move(box["x"] + px * 2, box["y"] + 40, steps=6)
        t_mid = now()
        page.mouse.up()
        page.mouse.move(box["x"] + 480, box["y"] + 40, steps=3)
        t_after = now()
        check("拖动时播放头跟着走（≈2.0s）", 1.8 < t_mid < 2.2, f"{t_mid:.2f}")
        check("松手后不再动", abs(t_after - t_mid) < 0.02, f"{t_after:.2f} vs {t_mid:.2f}")

        # 6. 播放头线画在正确位置
        head = page.locator('[data-testid="playhead"]')
        at = float(head.get_attribute("data-at") or "nan")
        left = head.evaluate("el => parseFloat(el.style.left)")
        check(f"播放头线位置 = at×{px:.0f}", abs(left - at * px) < 2, f"left={left:.1f} at={at:.3f}")
        page.screenshot(path=f"{SHOT}\\12-scrub.png")

    # 7. 播放仍可用，且播放到跨段时 clock 越过段界
    page.locator('[data-testid="clip-chip-intro"]').click()
    page.locator('[data-testid="play"]').click()
    page.wait_for_timeout(1200)
    t_play = now()
    page.locator('[data-testid="play"]').click()
    check("播放 1.2s 时钟在走", t_play > 0.6, f"{t_play:.2f}")

    check("无页面报错", not errors, str(errors[:3]))
    page.screenshot(path=f"{SHOT}\\13-play.png")
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)







