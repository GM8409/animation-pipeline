"""⑤ 引力场圈验收：光标虚线圈视觉留证 + 圈半径 = 实际带动范围的实测数字对照。

口径（draw `edit.js:applyField` / `drawField`）：`t = 1 - dist/R`，`w = t²(3-2t)`；
`dist > R` 的点一步不动，`dist ≤ R` 的点按权重跟手。这里用 `__paintPoints` 读点位移，
不靠"看起来对"。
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
    fit = page.evaluate("() => window.__paintFit || null")
    if fit is None:
        page.wait_for_timeout(200)
        fit = page.evaluate("() => window.__paintFit || null")
    return fit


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
    check("探针：body 中心可读", body is not None, str(body))

    # 对象态点选 body → 进编辑态 → 开引力场
    bx = box["x"] + body["x"] * fit["scale"] + fit["ox"]
    by = box["y"] + body["y"] * fit["scale"] + fit["oy"]
    page.mouse.click(bx, by)
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-edit]')
    page.wait_for_timeout(300)
    page.click('[data-testid=paint-field]')
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-field]')?.dataset.on")
    check("引力场开关打开（data-on=1）", on == "1", f"data-on={on}")

    # 悬停到 body 上：光标处应画出绿色虚线半径圈
    page.mouse.move(bx, by)
    page.wait_for_timeout(300)
    shot(page, "field-circle")

    # 半径保持默认 14%：近圈点动、远圈点不动，才能照出边界
    page.mouse.move(bx, by)
    page.wait_for_timeout(200)

    before = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
    check("探针：body 点集可读（%d 点）" % (len(before) if before else 0), before is not None and len(before) > 0)

    # 光标压到点0上（dist=0，必动）；远侧的点在圈外应一步不动
    anchor = before[0]
    ax = box["x"] + anchor[0] * fit["scale"] + fit["ox"]
    ay = box["y"] + anchor[1] * fit["scale"] + fit["oy"]
    page.mouse.move(ax, ay)
    page.wait_for_timeout(150)
    # 小拖一把（右移 24 CSS px），抬手落盘
    page.mouse.down()
    page.wait_for_timeout(80)
    page.mouse.move(ax + 12, ay, steps=3)
    page.wait_for_timeout(80)
    page.mouse.move(ax + 24, ay, steps=3)
    page.wait_for_timeout(80)
    page.mouse.up()
    page.wait_for_timeout(600)

    after = page.evaluate("() => window.__paintPoints && window.__paintPoints('body')")
    check("落盘后点集仍可读", after is not None and len(after) == len(before))

    # 实测对照：每点的位移 vs 到光标起点的屏幕距离；R = 40% × min(画布 CSS w,h)
    rect = page.evaluate("() => { const r = document.querySelector('[data-testid=paint-canvas]').getBoundingClientRect(); const v = document.querySelector('[data-testid=paint-field-r]')?.value; return { w: r.width, h: r.height, r: Number(v) }; }")
    R = (rect["r"] / 100) * min(rect["w"], rect["h"])
    moved, kept = [], []
    for i, (pb, pa) in enumerate(zip(before, after)):
        dx = pa[0] - pb[0]
        dy = pa[1] - pb[1]
        disp = (dx * dx + dy * dy) ** 0.5
        sx = box["x"] + pb[0] * fit["scale"] + fit["ox"]
        sy = box["y"] + pb[1] * fit["scale"] + fit["oy"]
        dist = ((sx - ax) ** 2 + (sy - ay) ** 2) ** 0.5
        (moved if disp > 1e-4 else kept).append((i, dist, disp))

    print(f"\n  圈半径 R = {R:.1f} px（fieldR={rect['r']}% × 短边 {min(rect['w'], rect['h']):.0f}）")
    if moved:
        max_moved = max(d for _, d, _ in moved)
        print(f"  已动 {len(moved)} 点，最大屏幕距离 {max_moved:.1f} px（应 ≤ R）")
        for i, d, dp in moved[:6]:
            print(f"    点{i}: dist={d:6.1f}px  位移={dp:6.2f}")
    if kept:
        min_kept = min(d for _, d, _ in kept)
        print(f"  未动 {len(kept)} 点，最小屏幕距离 {min_kept:.1f} px（应 > R）")
        for i, d, dp in kept[:6]:
            print(f"    点{i}: dist={d:6.1f}px  位移={dp:6.2f}")

    check("已动点全部在圈内（max dist ≤ R）", not moved or max(d for _, d, _ in moved) <= R + 1.0)
    check("圈外点一步未动（min dist > R）", not kept or min(d for _, d, _ in kept) > R - 1.0)
    check("至少有 1 点被带动", len(moved) > 0)

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
