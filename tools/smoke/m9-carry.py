"""剪辑页手测 9：跨段承接（段表的「接上段」开关 + entry 真写进去）。

盯的是三件容易被当成"没反应"的事：
  1. 勾上之后磁盘上的 `clips/<id>.json` 真的多了 `entry`（不是只在内存里）；
  2. 名单是**上一段收尾时在场的人**，不是全片所有人、也不是让人手打；
  3. 取消勾选回到空数组（第三态"只接一部分人"没有入口，别让人以为漏了）。

前提：5199 vite、5180 writer 活着；`projects/_m5check` 已从 demo 复位。
这一套自己勾、自己取消，不改段长、不造实例，结束后 entry 回到原样，可与其他套互不干扰。
"""
import json
import pathlib
import sys
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"

from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def entry_of(clip_id):
    with open(PROJ / "clips" / f"{clip_id}.json", encoding="utf-8") as f:
        return json.load(f)["entry"]


def clips():
    with open(PROJ / "project.json", encoding="utf-8") as f:
        return [item["clip"] for item in json.load(f)["clips"]]


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(400)

    ids = clips()
    # 第一段没有上一段可接；后面的段都有开关（`run.ps1` 会先复位，所以这里假设 demo 的三段）。
    check("第一段没有接上段开关", page.locator(f'[data-testid="carry-{ids[0]}"]').count() == 0)
    if len(ids) < 2:
        check("至少两段才能测", False, str(ids))
    else:
        second = ids[1]
        before = entry_of(second)
        check("勾之前 entry 是空的", before == [], str(before))

        page.locator(f'[data-testid="carry-{second}"] input').click()
        page.wait_for_timeout(1500)
        after = entry_of(second)
        check("勾上之后 entry 真写进磁盘", len(after) > 0, str(after))
        check("名单里有 A（上一段收尾时在场）", "A" in after, str(after))
        check(
            "回执说了接谁",
            page.locator('[data-testid="instance-status"]').count() == 1
            and page.locator('[data-testid="instance-status"]').inner_text().strip() != "",
        )

        # 跳到第二段开头：entry 生效之后这一段不该因为"接过来的人没有 appear"而报错
        page.locator('[data-testid="clip-bar"] button').nth(1).click()
        page.wait_for_timeout(600)
        check("跳到第二段没报错", not errors, str(errors[:2]))

        page.locator(f'[data-testid="carry-{second}"] input').click()
        page.wait_for_timeout(1200)
        check("取消之后 entry 回到空", entry_of(second) == [], str(entry_of(second)))

    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
sys.exit(0 if not bad else 1)