import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
ROOT = quote(str(PROJ), safe="")
URL = f"http://localhost:5199/host/app/index.html?root={ROOT}&writer=http://127.0.0.1:5180"
CLIP = PROJ / "clips" / "intro.json"

# 手测闭环：开工程 → 造实例 → 加块 → 播放（看画布真的动）→ 撤销
import sys
from playwright.sync_api import sync_playwright
import json, pathlib


bad = []
def check(name, cond, note=""):
    if not cond:
        bad.append(name)
    print(("  ok   " if cond else "  FAIL ") + name + (("  " + note) if note else ""))

def behaviors():
    return json.loads(CLIP.read_text(encoding="utf-8"))["behaviors"]

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL)
    pg.wait_for_selector('[data-testid="shell"]', timeout=20000)
    pg.wait_for_timeout(600)
    check("开工程：三条段读进来了", pg.locator('[data-testid="clip-bar"] button').count() == 3)

    # 1. 造实例（素材列表在"段与素材"页）
    n0 = len(behaviors())
    pg.locator('[data-testid="rail-projects"]').click()
    pg.wait_for_timeout(300)
    check("素材列表列出四个原型", pg.locator('[data-testid^="create-"]').count() == 4)
    pg.locator('[data-testid="create-card"]').click()
    pg.wait_for_timeout(1000)
    print("    回执：", pg.locator('[data-testid="instance-status"]').inner_text())
    check("造实例后盘上多了一条 appear", len(behaviors()) == n0 + 1, str(len(behaviors())))
    newid = behaviors()[-1]["id"]
    print("    新实例：", newid)

    # 2. 造完就该是选中的（少一步"再去图层里把它找出来"）
    check("造完自动选中", pg.locator('[data-testid="shell"]').get_attribute("data-selected") == newid,
          pg.locator('[data-testid="shell"]').get_attribute("data-selected"))
    check("右栏已经能直接加块", pg.locator('[data-testid="add-block"]').count() == 1)

    # 3. 图层面板里也点得到它 + 加一块 move
    pg.locator('[data-testid="rail-layers"]').click()
    pg.wait_for_timeout(400)
    check("图层页能看到新实例", pg.locator(f'[data-testid="instance-{newid}"]').count() == 1, newid)
    pg.locator(f'[data-testid="instance-{newid}"]').click()
    pg.wait_for_timeout(300)
    pg.locator('[data-testid="add-verb"]').select_option("move")
    pg.locator('[data-testid="add-block"]').click()
    pg.wait_for_timeout(1000)
    print("    加块回执：", pg.locator('[data-testid="props-status"]').inner_text())
    last = behaviors()[-1]
    check("加块落到这个新实例上", last["id"] == newid and last["action"] == "move", str(last))

    # 3. 播放，看画布像素真的在变
    tr = pg.locator('[data-testid="timeline-track"]')
    box = tr.bounding_box()
    pg.mouse.click(box["x"] + 2, box["y"] + 4)
    pg.wait_for_timeout(300)
    a = pg.locator("canvas").first.screenshot()
    pg.keyboard.press("Space")
    # 两张都在 0–1.2s 的行为密集区取（intro 的 move 在 0.4–1.2、type 在 1.0 起）：
    # 原来等到 1.3s / 2.2s，机器一慢第二张就落进 2.3s 之后的静止区，画面"不变"是假的。
    pg.wait_for_timeout(700)
    mid = pg.locator('[data-testid="clock"]').inner_text()
    c = pg.locator("canvas").first.screenshot()
    pg.wait_for_timeout(500)
    d = pg.locator("canvas").first.screenshot()
    pg.keyboard.press("Space")
    pg.wait_for_timeout(300)
    check("播放时时钟在走", mid.split("/")[0].strip() not in ("0.00", ""), mid)
    check("播放中画布在变（t0→t1 像素不同）", a != c)
    check("继续播放画布还在变（t1→t2）", c != d)

    # 4. 撤销：先撤块，再撤实例
    pg.keyboard.press("Control+z")
    pg.wait_for_timeout(900)
    check("撤销一次：那条 move 没了", len(behaviors()) == n0 + 1, str(len(behaviors())))
    pg.keyboard.press("Control+z")
    pg.wait_for_timeout(900)
    check("再撤销：实例的 appear 也没了", len(behaviors()) == n0, str(len(behaviors())))

    check("无页面报错", errs == [], str(errs[:2]))
    pg.screenshot(path=str(REPO / "docs" / "shots" / "m5") + "/30-flow.png")
    b.close()

print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红：{bad}")
sys.exit(0 if not bad else 1)
