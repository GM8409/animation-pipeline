"""⑦⑧⑨⑩⑪ 批量验收：对象态不画骨点 / 轮廓边高亮 / 切换 fit / 实色 / 拖边拖面。

⑦ 对象态骨点不画（代码门：objectMode 跳过 drawBonesMode），截图留证。
⑧ 轮廓打底 + 选中边照 draw 色线宽，截图留证。
⑨ 滚轮缩放后进编辑 fit 一次；编辑态内部点选不重 fit（__paintView vs __paintFit）。
⑩ 实色勾选框对象态可勾、编辑态禁用；编辑态当前件 0.6 半透明。
⑪ 拖边 = 两端点一起平移；拖面 = 整面顶点一起平移（__paintPoints 读位移）。
"""
import pathlib
import shutil

from playwright.sync_api import sync_playwright

REPO = pathlib.Path(r"E:\github\animation-pipeline")
DEMO = REPO / "projects" / "demo"
CHECK = REPO / "projects" / "_paintcheck"
BASE = "http://localhost:5299/host/paint/index.html"
WRITER = "&writer=http://127.0.0.1:5181&proto=badge"
SHOTS = REPO / "docs" / "shots"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"2026-12-15-paint-{name}.png"))


def fit_of(page):
    return page.evaluate("() => window.__paintFit || null")


def view_of(page):
    return page.evaluate("() => window.__paintView || null")


def local_to_page(page, box, fit, x, y):
    return (box["x"] + x * fit["scale"] + fit["ox"], box["y"] + y * fit["scale"] + fit["oy"])


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    if CHECK.exists():
        shutil.rmtree(CHECK)
    shutil.copytree(DEMO, CHECK)
    page.goto(f"{BASE}?root={CHECK}{WRITER}")
    page.wait_for_timeout(1500)

    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    fit = fit_of(page)
    body = page.evaluate("() => window.__paintPart && window.__paintPart('body')")

    # ── ⑦ 对象态不画骨点：截图留证 ──────────────────────────────
    shot(page, "object-no-bones")

    # ── ⑨ 先滚轮放大，再进编辑 → fit 一次回来 ──────────────────
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.wheel(0, -600)
    page.wait_for_timeout(300)
    zoomed = view_of(page)
    page.mouse.click(*local_to_page(page, box, zoomed, body["x"], body["y"]))
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-edit]')
    page.wait_for_timeout(400)
    after_edit = view_of(page)
    check("⑨ 进编辑 fit 一次（scale 回到适配）",
          after_edit is not None and abs(after_edit["scale"] - fit["scale"]) < 1e-6
          and zoomed is not None and zoomed["scale"] > fit["scale"] + 0.05,
          f"zoom={zoomed and round(zoomed['scale'],3)} edit={after_edit and round(after_edit['scale'],3)} fit={round(fit['scale'],3)}")

    # 编辑态内部点选不重 fit
    pts = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
    px, py = local_to_page(page, box, after_edit, pts[0][0], pts[0][1])
    page.mouse.click(px, py)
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
    ex, ey = local_to_page(page, box, after_edit, mid[0], mid[1])
    page.mouse.click(ex, ey)
    page.wait_for_timeout(200)
    shot(page, "edge-highlight")

    # ── ⑪ 拖边 = 两端点一起平移 ────────────────────────────────
    before = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
    page.mouse.move(ex, ey)
    page.mouse.down()
    page.wait_for_timeout(80)
    page.mouse.move(ex + 20, ey, steps=4)
    page.wait_for_timeout(80)
    page.mouse.up()
    page.wait_for_timeout(500)
    after = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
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
    before = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
    cx, cy = local_to_page(page, box, after_edit, body["x"], body["y"])
    page.mouse.move(cx, cy)
    page.mouse.down()
    page.wait_for_timeout(80)
    page.mouse.move(cx + 15, cy - 10, steps=4)
    page.wait_for_timeout(80)
    page.mouse.up()
    page.wait_for_timeout(500)
    after = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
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
