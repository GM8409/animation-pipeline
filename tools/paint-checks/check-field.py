"""⑤ 引力场圈验收：光标虚线圈视觉留证 + 圈半径 = 实际带动范围的实测数字对照。

口径（draw `edit.js:applyField` / `drawField`）：`t = 1 - dist/R`，`w = t²(3-2t)`；
`dist > R` 的点一步不动，`dist ≤ R` 的点按权重跟手。这里用 `__paintPoints` 读点位移，
不靠"看起来对"。

素材口径（m0check 夹具 · proto=arm）：upperArm 32 点单面。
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
from _stage import click_part, drag_scene, fit_of, move_scene, paint_url, part_center, points_of, to_screen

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

    body = page.evaluate("() => window.__paintPart && window.__paintPart('upperArm')")
    check("探针：upperArm 中心可读", body is not None, str(body))

    # 对象态点选 upperArm → 进编辑态 → 开引力场
    click_part(page, "upperArm")
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-edit]')
    page.wait_for_timeout(300)
    page.click('[data-testid=paint-field]')
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-field]')?.dataset.on")
    check("引力场开关打开（data-on=1）", on == "1", f"data-on={on}")

    # 悬停到 upperArm 上：光标处应画出绿色虚线半径圈
    move_scene(page, *part_center(page, "upperArm"))
    page.wait_for_timeout(300)
    shot(page, "field-circle")

    # 半径保持默认 14%：近圈点动、远圈点不动，才能照出边界
    before = points_of(page, "upperArm")
    check("探针：upperArm 点集可读（%d 点）" % (len(before) if before else 0), before is not None and len(before) > 0)

    # 光标压到点0上（dist=0，必动）；远侧的点在圈外应一步不动
    anchor = before[0]
    ax, ay = to_screen(page, anchor[0], anchor[1])
    move_scene(page, anchor[0], anchor[1])
    page.wait_for_timeout(150)
    # 小拖一把（原口径右移 24 CSS px），抬手落盘；局部位移 = 24 / scale
    fit = fit_of(page)
    drag_scene(page, anchor[0], anchor[1], 24 / fit["scale"], 0, steps=6)
    page.wait_for_timeout(600)

    after = points_of(page, "upperArm")
    check("落盘后点集仍可读", after is not None and len(after) == len(before))

    # 实测对照：每点的位移 vs 到光标起点的屏幕距离；R = 40% × min(画布 CSS w,h)
    rect = page.evaluate("() => { const r = document.querySelector('[data-testid=paint-canvas]').getBoundingClientRect(); const v = document.querySelector('[data-testid=paint-field-r]')?.value; return { w: r.width, h: r.height, r: Number(v) }; }")
    R = (rect["r"] / 100) * min(rect["w"], rect["h"])
    moved, kept = [], []
    for i, (pb, pa) in enumerate(zip(before, after)):
        dx = pa[0] - pb[0]
        dy = pa[1] - pb[1]
        disp = (dx * dx + dy * dy) ** 0.5
        sx, sy = to_screen(page, pb[0], pb[1])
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
