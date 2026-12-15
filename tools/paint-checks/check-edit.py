"""⑦⑧⑨⑩⑪ 批量验收：对象态不画骨点 / 轮廓边高亮 / 切换 fit / 实色 / 拖边拖面。

⑦ 对象态骨点不画（代码门：objectMode 跳过 drawBonesMode），截图留证。
⑧ 轮廓打底 + 选中边照 draw 色线宽，截图留证。
⑨ 滚轮缩放后进编辑 fit 一次；编辑态内部点选不重 fit（__paintView vs __paintFit）。
⑩ 实色勾选框对象态可勾、编辑态禁用；编辑态当前件 0.6 半透明。
⑪ 拖边 = 两端点一起平移；拖面 = 整面顶点一起平移（__paintPoints 读位移）。

素材口径（m0check 夹具 · proto=arm）：upperArm 32 点单面，边 0-1 在左端尖部。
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
from _stage import (
    click_part,
    click_scene,
    drag_scene,
    fit_of,
    move_scene,
    paint_url,
    part_center,
    scene_center,
    view_of,
)

ROOT = os.environ.get("SHOTS_PROJECT", "E:/github/animation-pipeline/projects/_m0check")
if not pathlib.Path(ROOT).is_absolute():
    ROOT = str(REPO / ROOT)
SHOTS = REPO / "docs" / "shots"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"2026-12-15-paint-{name}.png"))


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)

    fit = fit_of(page)

    # ── ⑦ 对象态不画骨点：截图留证 ──────────────────────────────
    shot(page, "object-no-bones")

    # ── ⑨ 先滚轮放大，再进编辑 → fit 一次回来 ──────────────────
    move_scene(page, *scene_center(page))
    page.mouse.wheel(0, -600)
    page.wait_for_timeout(300)
    zoomed = view_of(page)
    click_part(page, "upperArm")
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-edit]')
    page.wait_for_timeout(400)
    after_edit = view_of(page)
    check("⑨ 进编辑 fit 一次（scale 回到适配）",
          after_edit is not None and abs(after_edit["scale"] - fit["scale"]) < 1e-6
          and zoomed is not None and zoomed["scale"] > fit["scale"] + 0.05,
          f"zoom={zoomed and round(zoomed['scale'],3)} edit={after_edit and round(after_edit['scale'],3)} fit={round(fit['scale'],3)}")

    # 编辑态内部点选不重 fit
    pts = page.evaluate("() => window.__paintPoints && window.__paintPoints('upperArm')")
    click_scene(page, pts[0][0], pts[0][1])
    page.wait_for_timeout(300)
    after_pick = view_of(page)
    check("⑨ 编辑态点选不重 fit", after_pick is not None and abs(after_pick["scale"] - after_edit["scale"]) < 1e-6,
          f"scale={after_pick and round(after_pick['scale'],3)}")

    # ── ⑩ 实色勾选框：对象态可勾 / 编辑态禁用 ──────────────────
    solid = page.locator('[data-testid=paint-show-solid]')
    check("⑩ 实色勾选框存在", solid.count() == 1)
    check("⑩ 编辑态实色框禁用", solid.is_disabled(), f"disabled={solid.is_disabled()}")
    shot(page, "edit-solid-disabled")

    # ── ⑧ 边高亮：Digit2 进边子态，点中边 0-1 ──────────────────
    page.keyboard.press("Digit2")
    page.wait_for_timeout(200)
    mid = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2]
    click_scene(page, mid[0], mid[1])
    page.wait_for_timeout(200)
    shot(page, "edge-highlight")

    # ── ⑪ 拖边 = 两端点一起平移 ────────────────────────────────
    before = page.evaluate("() => window.__paintPoints && window.__paintPoints('upperArm')")
    fit = fit_of(page)
    # 原口径：屏幕右移 20 CSS px；局部位移 = 20 / scale（拖起点即边中点）
    drag_scene(page, mid[0], mid[1], 20 / fit["scale"], 0, steps=4)
    page.wait_for_timeout(500)
    after = page.evaluate("() => window.__paintPoints && window.__paintPoints('upperArm')")
    moved = [i for i, (a, b) in enumerate(zip(before, after)) if abs(b[0] - a[0]) > 1e-4 or abs(b[1] - a[1]) > 1e-4]
    check("⑪ 拖边只动两端点（0、1）", moved == [0, 1], f"moved={moved}")
    if moved == [0, 1]:
        d0 = (after[0][0] - before[0][0], after[0][1] - before[0][1])
        d1 = (after[1][0] - before[1][0], after[1][1] - before[1][1])
        check("⑪ 两端点位移相同（整体平移）",
              abs(d0[0] - d1[0]) < 1e-4 and abs(d0[1] - d1[1]) < 1e-4, f"d0={d0} d1={d1}")

    # ── ⑪ 拖面 = 整面顶点一起平移 ──────────────────────────────
    page.keyboard.press("Digit3")
    page.wait_for_timeout(200)
    before = page.evaluate("() => window.__paintPoints && window.__paintPoints('upperArm')")
    cx, cy = part_center(page, "upperArm")
    # 原口径：屏幕右移 15、上移 10 CSS px；局部位移 = 像素 / scale
    drag_scene(page, cx, cy, 15 / fit["scale"], -10 / fit["scale"], steps=4)
    page.wait_for_timeout(500)
    after = page.evaluate("() => window.__paintPoints && window.__paintPoints('upperArm')")
    deltas = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(before, after)]
    nonzero = [i for i, d in enumerate(deltas) if abs(d[0]) > 1e-4 or abs(d[1]) > 1e-4]
    check("⑪ 拖面整面 32 点都动", len(nonzero) == len(before), f"moved={len(nonzero)}/{len(before)}")
    if len(nonzero) == len(before):
        d0 = deltas[0]
        uniform = all(abs(d[0] - d0[0]) < 1e-4 and abs(d[1] - d0[1]) < 1e-4 for d in deltas)
        check("⑪ 整面顶点同一位移（整体平移）", uniform, f"d0={d0}")

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
