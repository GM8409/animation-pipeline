"""新建 proto 后创建几何回归（2026-12-17）。

复现路径：点「新建」建空原型 → 打开创建工具选矩形 → 在画布上真实拖框 → 完成落盘。
修复前空原型的 fit 把 0×0 盒按 1×1 适配，scale≈625，`rectMoveOf` 用
`hypot(dx,dy) > 2` 当世界阈值，拖 180px 只到 0.288 世界单位，永远不进 moved，
松手什么也不落。现在只要移动过就交给 `dragBoxOf` 的 0.004 尺寸阈值判定。
"""
from pathlib import Path

from conftest import disk, state, view

SHOT_DIR = Path(__file__).resolve().parents[2] / "docs" / "shots"


def test_create_rect_after_new_proto(app, writer):
    page, errors = app

    # 1) 从界面新建一个原型（不直接打开预置 proto1）。
    before = state(page)["kind"]
    page.locator('[data-testid="paint-add-proto"]').click()
    page.wait_for_function(
        "(prev) => { const s = window.PAINTLAB.state(); return s.kind && s.kind !== prev; }",
        arg=before,
        timeout=10000,
    )
    page.wait_for_timeout(600)
    kind = state(page)["kind"]
    assert kind != before and state(page)["mode"] == "object"
    assert disk(writer, kind).get("parts", []) == [], "新建原型应是空 parts"

    # 2) 打开创建工具，选矩形，在画布上真实拖 180×120 CSS px。
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(300)
    page.locator('[data-testid="paint-tool-create"]').click()
    page.locator('[data-testid="paint-rect"]').first.click()
    page.wait_for_timeout(200)
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    v = view(page)
    x1 = box["x"] + box["width"] / 2 - 90
    y1 = box["y"] + box["height"] / 2 - 60
    page.mouse.move(x1, y1)
    page.mouse.down()
    page.mouse.move(x1 + 180, y1 + 120, steps=10)
    page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_function("() => !!window.PAINTLAB.state().pending", timeout=5000)
    pending = state(page)["pending"]
    assert pending is not None
    page.wait_for_timeout(200)

    # 3) 点「完成」把待定件提交进新建原型并落盘。
    page.locator('[data-testid="paint-create-done"]').click()
    page.wait_for_function(
        "(kind) => window.PAINTLAB.parts().some((p) => p.id && p.id.length > 0) && !window.PAINTLAB.state().pending",
        arg=kind,
        timeout=6000,
    )
    page.wait_for_timeout(300)
    data = disk(writer, kind)
    parts = data.get("parts", [])
    assert len(parts) == 1, f"新建原型落盘应有 1 个部件，实际 {len(parts)}"
    b = parts[0]["box"]
    # 宽高应与真实拖的 180×120 像素同比例（约 1.5），且不是退化的 0 尺寸。
    assert b["w"] > 0 and b["h"] > 0, b
    assert abs((b["w"] / b["h"]) - 1.5) < 0.02, b
    assert abs(b["w"] - 180 / v["scale"]) < 0.01 and abs(b["h"] - 120 / v["scale"]) < 0.01, (b, v)
    assert state(page)["pending"] is None
    assert not errors, errors[:3]

    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOT_DIR / "2026-12-17-create-new-proto-rect.png"))