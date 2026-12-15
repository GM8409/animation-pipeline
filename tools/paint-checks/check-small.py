"""小块验收：①创建退 ②中键最优先 光标四处 kind 兜底（修后实测）。

每节自带页面复位；断言失败以非零退出。

素材口径（m0check 夹具）：不带 ?proto= 走 kind 兜底（第一份素材 arm），?proto=arm 显式选中。
画布上的起手/落点一律由 scene_center + fit.scale 换算成局部坐标，不写死像素；
中键平移无局部坐标 API（_stage 只封装左键），屏幕点由 to_screen 给出。
"""
import os
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "docs" / "shots"))

# runner 经 --vite-port / --writer-port 传 SHOTS_VITE_PORT / SHOTS_WRITER_PORT；本地手跑给默认 5288 / 5180
os.environ.setdefault("SHOTS_VITE", "http://localhost:" + os.environ.get("SHOTS_VITE_PORT", "5288"))
os.environ.setdefault("SHOTS_WRITER", "http://127.0.0.1:" + os.environ.get("SHOTS_WRITER_PORT", "5180"))

from playwright.sync_api import sync_playwright
from _stage import click_scene, drag_scene, fit_of, move_scene, paint_url, scene_center, to_screen

ROOT = os.environ.get("SHOTS_PROJECT", "E:/github/animation-pipeline/projects/_m0check")
if not pathlib.Path(ROOT).is_absolute():
    ROOT = str(REPO / ROOT)
SHOTS = REPO / "docs" / "shots"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"2026-12-15-paint-check-{name}.png"))


def cursor_of(page):
    return page.evaluate(
        "() => getComputedStyle(document.querySelector('[data-testid=paint-canvas]')).cursor"
    )


def tool_on(page, tid):
    return page.evaluate(
        "(tid) => document.querySelector(`[data-testid=${tid}]`)?.dataset.on === '1'", tid
    )


def reset(page):
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    # ── kind 兜底：不带 ?proto= 打开 ──────────────────────────────
    page.goto(paint_url(ROOT))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)
    page.click('[data-testid=paint-layers]')
    page.wait_for_timeout(300)
    title = page.evaluate(
        "() => document.querySelector('section[data-testid=paint-side] h2')?.textContent"
    )
    rows = page.evaluate(
        "() => document.querySelectorAll('[data-testid=paint-parts] li').length"
    )
    check("kind 兜底：标题不是「未选素材」", title != "图层（未选素材）", f"title={title}")
    check("kind 兜底：图层列表非空", rows > 0, f"rows={rows}")
    shot(page, "kind-fixed")

    # 带 ?proto=arm 行为不变
    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)
    arm_on = tool_on(page, "asset-arm")
    page.click('[data-testid=paint-layers]')
    page.wait_for_timeout(300)
    title2 = page.evaluate(
        "() => document.querySelector('section[data-testid=paint-side] h2')?.textContent"
    )
    check("?proto= 时 arm 选中", arm_on, f"asset-arm on={arm_on}")
    check("?proto= 时标题为 arm", title2 == "图层（arm）", f"title={title2}")
    shot(page, "kind-proto-badge")

    # ── ① 矩形落件即退 ──────────────────────────────────────────
    fit = fit_of(page)
    cx, cy = scene_center(page)
    page.click('[data-testid=paint-rect]')
    page.wait_for_timeout(200)
    # 原口径：中心左上 180/120 CSS px 起手、拖到中心右下 60/40 CSS px；
    # 局部位移 = 屏幕 px / fit.scale
    drag_scene(page, cx - 180 / fit["scale"], cy - 120 / fit["scale"],
               120 / fit["scale"], 80 / fit["scale"], steps=8)
    page.wait_for_timeout(300)
    still = tool_on(page, "paint-rect")
    status = page.evaluate("() => document.querySelector('[data-testid=paint-status]')?.textContent")
    check("① 矩形落件后工具退出（data-on=0）", not still, f"rect data-on={still}")
    check("① 状态栏不再报矩形工具", "矩形工具" not in (status or ""), f"status={status}")
    # 再点画布：createTool 仍为空（done 按钮是 pending 草稿的，与工具无关）
    drag_scene(page, cx + 200 / fit["scale"], cy + 120 / fit["scale"],
               60 / fit["scale"], 50 / fit["scale"], steps=6)
    page.wait_for_timeout(250)
    still = tool_on(page, "paint-rect")
    check("① 完成后再点画布工具不复活", not still, f"rect data-on={still}")
    shot(page, "rect-fixed")

    # ── ① 太小被丢弃：工具保留 + 状态栏一句话（新开一页，避开 pending 草稿）──
    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)
    fit = fit_of(page)
    cx, cy = scene_center(page)
    page.click('[data-testid=paint-rect]')
    page.wait_for_timeout(200)
    # 按下不拖（没形成框）：应丢弃且不退工具
    click_scene(page, cx - 10 / fit["scale"], cy - 10 / fit["scale"])
    page.wait_for_timeout(300)
    still = tool_on(page, "paint-rect")
    status = page.evaluate("() => document.querySelector('[data-testid=paint-status]')?.textContent")
    check("① 丢弃：工具保留", still, f"rect data-on={still}")
    check("① 丢弃：状态栏有提示", status is not None and "没有落下部件" in status, f"status={status}")
    shot(page, "rect-discard-note")
    reset(page)

    # ── ② 画笔激活时中键平移不被吃 ───────────────────────────────
    page.click('[data-testid=paint-brush]')
    page.wait_for_timeout(200)
    fit = fit_of(page)
    cx, cy = scene_center(page)
    sx, sy = to_screen(page, cx, cy)
    # 中键平移：_stage 无中键 API，屏幕点由 to_screen 给出（中心 → 右下 160/90 CSS px）
    page.mouse.down(button="middle")
    page.mouse.move(sx + 160 / fit["scale"], sy + 90 / fit["scale"], steps=10)
    page.mouse.up(button="middle")
    page.wait_for_timeout(300)
    note = page.evaluate(
        "() => { const el = document.querySelector('[data-testid=paint-brush-note]');"
        " return el ? el.textContent : null; }"
    )
    check("② 中键拖动没拖出笔迹（无「笔待处理」）", note is not None and "笔待处理" not in note, f"note={note}")
    shot(page, "middle-pan-fixed")
    reset(page)

    # ── 光标：对象 / 空格 / 画笔 / 创建 / 骨架 ────────────────────
    cx, cy = scene_center(page)
    move_scene(page, cx, cy)
    page.wait_for_timeout(200)
    check("光标：对象 hover = default", cursor_of(page) == "default", cursor_of(page))
    page.keyboard.down("Space")
    page.wait_for_timeout(150)
    check("光标：按住空格 = grab", cursor_of(page) == "grab", cursor_of(page))
    page.keyboard.up("Space")
    page.wait_for_timeout(150)

    page.click('[data-testid=paint-brush]')
    page.wait_for_timeout(200)
    cx, cy = scene_center(page)
    move_scene(page, cx, cy)
    page.wait_for_timeout(150)
    check("光标：画笔激活 = default", cursor_of(page) == "default", cursor_of(page))
    page.click('[data-testid=paint-brush]')
    page.wait_for_timeout(200)

    page.click('[data-testid=paint-rect]')
    page.wait_for_timeout(200)
    cx, cy = scene_center(page)
    move_scene(page, cx, cy)
    page.wait_for_timeout(150)
    check("光标：创建矩形 = default", cursor_of(page) == "default", cursor_of(page))
    reset(page)

    page.click('[data-testid=paint-skeleton]')
    page.wait_for_timeout(300)
    cx, cy = scene_center(page)
    move_scene(page, cx, cy)
    page.wait_for_timeout(150)
    check("光标：骨架 hover = default", cursor_of(page) == "default", cursor_of(page))
    shot(page, "cursor-fixed")

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
