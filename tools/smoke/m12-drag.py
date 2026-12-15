"""剪辑页手测 13（绘画台）：对象态拖部件——松手不许回弹，连拖两次也不许。

为什么要这一套：2026-12-15 手测发现「实例态拖一个实例直接拉回、像卡死」。根因不是渲染，
是**写盘时序**：以前要等 `POST /op` 回来才把新原型换进内存，几十到几百毫秒里画布还是旧的，
松手瞬间就弹回起手位置；再加上 `base` 是乐观锁，连拖两次时第二次带旧 hash 会被 409 拒掉，
于是又"拉回"一次。修法是本地先认（等价 draw 踩坑 6.5 的 `markDirty`）+ 同文件写盘串行。

这套守的就是那句能红的断言：**松手那一刻画面已经是新位置**（不是等 50ms 之后才到）。
旧的 `check:baseline` 比的是"同一份 runtime 再算一遍"的 callHash（draw 踩坑 6.7 的同源自证），
全绿也锁不住这种时序问题，已经撤了。

前提：5199 vite、5180 writer 活着；`projects/_m5check` 已从 demo 复位。
这套会改 `prototypes/badge/proto.json` 里 body 的盒（和 `m2-brush` 一样属于"会写盘"的套）。
"""
import json
import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
PAINT = f"http://localhost:5199/host/paint/index.html?root={quote(str(PROJ), safe='')}&writer=http://127.0.0.1:5180&proto=badge"

from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def body_box():
    proto = json.loads((PROJ / "prototypes" / "badge" / "proto.json").read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == "body":
            return part["box"]
    return None


def centre(pg):
    return pg.evaluate(
        "() => { const p = window.__paintPart && window.__paintPart('body');"
        " return p ? [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100] : null; }"
    )


def screen_of(pg, part):
    return pg.evaluate(
        "(part) => { const p = window.__paintPart(part); const f = window.__paintFit;"
        " const r = document.querySelector('canvas').getBoundingClientRect();"
        " return { x: r.left + p.x * f.scale + f.ox, y: r.top + p.y * f.scale + f.oy }; }",
        part,
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    body_posts = []
    page.on("request", lambda r: body_posts.append(r.url) if r.method == "POST" and "/op" in r.url else None)
    page.goto(PAINT)
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
    page.wait_for_timeout(800)

    before_box = body_box()
    start = centre(page)

    # —— 第一次拖：松手那一刻就必须是新位置 ——
    at = screen_of(page, "body")
    page.mouse.move(at["x"], at["y"])
    page.mouse.down()
    for i in range(1, 9):
        page.mouse.move(at["x"] + i * 12, at["y"] + i * 4)
        page.wait_for_timeout(25)
    dragged = centre(page)
    page.mouse.up()
    instant = centre(page)  # 不 wait：这一下就是"松手瞬间人看到的位置"
    check("拖动中画面跟着走", dragged != start, f"{start} → {dragged}")
    check("松手瞬间就是新位置（不回弹）", instant == dragged, f"拖中 {dragged} / 松手 {instant}")

    page.wait_for_timeout(1500)
    after_box = body_box()
    check("写盘落到了 proto.json", after_box != before_box, f"{before_box} → {after_box}")
    settled = centre(page)
    check("写盘回来后画面没跳（仍是松手那一刻的位置）", settled == instant, f"{instant} → {settled}")

    # —— 连拖两次：第二次紧接第一次（写盘可能还没回来），不许被 409 拒 ——
    at2 = screen_of(page, "body")
    page.mouse.move(at2["x"], at2["y"])
    page.mouse.down()
    for i in range(1, 6):
        page.mouse.move(at2["x"] - i * 10, at2["y"] - i * 3)
        page.wait_for_timeout(20)
    page.mouse.up()
    second = centre(page)

    at3 = screen_of(page, "body")
    page.mouse.move(at3["x"], at3["y"])
    page.mouse.down()
    for i in range(1, 6):
        page.mouse.move(at3["x"] + i * 8, at3["y"] + i * 6)
        page.wait_for_timeout(20)
    page.mouse.up()
    third = centre(page)
    page.wait_for_timeout(2000)

    check("第二次拖也落地（松手不回弹到第一次的位置）", third != second, f"{second} → {third}")
    check("连拖两次后画面停在最后落点", centre(page) == third, str(centre(page)))
    check("两次拖动都发了写盘", len(body_posts) >= 2, f"{len(body_posts)} 次")
    check("回执没说没写进去", "没写进去" not in page.locator('[data-testid="paint-status"]').inner_text(),
          page.locator('[data-testid="paint-status"]').inner_text())
    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
raise SystemExit(1 if bad else 0)