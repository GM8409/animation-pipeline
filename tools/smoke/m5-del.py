import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
CLIP = PROJ / "clips" / "intro.json"

"""剪辑页手测 2：删块（按钮 + 撤销还原）+ 播放时播放头跟着走。

前提：5199 vite、5180 writer 活着；projects/_m5check 已从 demo 复位。
"""
import sys
from playwright.sync_api import sync_playwright

SHOT = str(REPO / "docs" / "shots" / "m5")

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def poll_count(dock_loc, expected, timeout=5000):
    """轮询 props-dock 的 data-count 到期望值：固定 sleep 会在写盘慢时读到旧值，
    改成条件等待，到点返回最后一次读到的值交给 check 记账。"""
    for _ in range(int(timeout // 100)):
        v = int(dock_loc.get_attribute("data-count") or "0")
        if v == expected:
            return v
        page.wait_for_timeout(100)
    return int(dock_loc.get_attribute("data-count") or "0")


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="shell"]', timeout=20000)

    # 选中 A（图层页签里的实例行）
    page.locator('[data-testid="rail-layers"]').click()
    page.locator('[data-testid="instance-A"]').click()
    dock = page.locator('[data-testid="props-dock"]')
    dock.wait_for()
    count0 = int(dock.get_attribute("data-count") or "0")
    check("A 有 2 条块", count0 == 2, f"{count0}")

    # 点开 b2 → 出现删除按钮 → 删掉
    page.locator('[data-testid="block-b2"]').click()
    page.wait_for_selector('[data-testid="del-b2"]', timeout=5000)
    page.locator('[data-testid="del-b2"]').click()
    # 固定 400ms 会在写盘慢时读到旧 count：轮询到期望值，最多 5s。
    count1 = poll_count(dock, 1)
    check("删掉一块后剩 1 条", count1 == 1, f"{count1}")
    status = page.locator('[data-testid="props-status"]').inner_text()
    check("回执说删了 b2", "已删一块 b2" in status, status)
    b1 = page.locator('[data-testid="block-b1"]').count()
    check("留下的那条是 b1", b1 == 1)
    page.screenshot(path=f"{SHOT}\\20-deleted.png")

    # 撤销：整块回来
    page.keyboard.press("Control+z")
    count2 = poll_count(dock, 2)
    check("Ctrl+Z 把块整块还原", count2 == 2, f"{count2}")

    # Delete 键：选中一块后按 Delete
    page.locator('[data-testid="block-b1"]').click()
    page.keyboard.press("Delete")
    count3 = poll_count(dock, 1)
    check("Delete 键也删（b1）", count3 == 1, f"{count3}")
    page.keyboard.press("Control+z")
    check("再撤回 2 条", poll_count(dock, 2) == 2)

    # 播放时播放头真的在走
    page.locator('[data-testid="play"]').click()
    page.wait_for_timeout(500)
    at1 = float(page.locator('[data-testid="playhead"]').get_attribute("data-at") or "nan")
    page.wait_for_timeout(600)
    at2 = float(page.locator('[data-testid="playhead"]').get_attribute("data-at") or "nan")
    page.locator('[data-testid="play"]').click()
    check("播放中播放头在走", at2 > at1 + 0.2, f"{at1:.2f} -> {at2:.2f}")
    page.screenshot(path=f"{SHOT}\\21-playing.png")

    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)


