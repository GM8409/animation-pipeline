"""全局 UI 统一行为验收：标题栏工程 dock + 文件资源管理器式 modal + 绘画单侧栏钻取。"""
from __future__ import annotations


def _wait_view(page, view):
    page.wait_for_function(
        "(v) => document.querySelector('[data-testid=\"paint-side\"]')?.getAttribute('data-view') === v",
        arg=view,
    )


def test_titlebar_project_dock_modal_and_paint_sidebar(app):
    page, errors = app

    # 1) 标题栏：绘画台 → 绘画；有「工程」胶囊；旧左竖条已移除，侧栏贴左缘 x=0。
    bar = page.locator('[data-testid="app-titlebar"]').inner_text()
    assert "绘画" in bar and "绘画台" not in bar and "工程" in bar
    assert page.locator('[data-testid="paint-rail"]').count() == 0
    side_box = page.locator('[data-testid="paint-side"]').bounding_box()
    assert side_box is not None and abs(side_box["x"]) < 1 and abs(side_box["width"] - 292) < 2

    # 2) 素材清单点击进入该素材的图层；「‹ 素材」返回。
    _wait_view(page, "assets")
    page.click('[data-testid="asset-blank"]')
    _wait_view(page, "layers")
    assert page.locator('[data-testid="paint-layers-back"]').count() == 1
    page.click('[data-testid="paint-layers-back"]')
    _wait_view(page, "assets")

    # 3) 侧栏收起后画布左上角出现「侧栏 ›」，点它重新展开。
    page.click('[data-testid="paint-side-collapse"]')
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-shell\"]')?.getAttribute('data-side') === 'closed'")
    assert page.locator('[data-testid="paint-side-open"]').is_visible()
    page.click('[data-testid="paint-side-open"]')
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-shell\"]')?.getAttribute('data-side') !== 'closed'")
    # 等侧栏滑入过渡结束再量主区：下面要断言工程 dock 是浮层、不会推挤主区。
    page.wait_for_function("() => document.querySelector('main#cvBox')?.getBoundingClientRect().left === 292")

    # 4) 工程胶囊：点开下拉 dock（不推挤布局），点「打开工程…」弹 modal。
    before_main = page.locator("main#cvBox").bounding_box()
    page.click('[data-testid="project-dock-btn"]')
    page.wait_for_selector('[data-testid="project-dock"]')
    assert page.locator('[data-testid="project-action-open"]').is_visible()
    assert page.locator('[data-testid="project-action-new"]').is_visible()
    assert page.locator('[data-testid="project-action-saveAs"]').is_visible()
    assert page.locator("main#cvBox").bounding_box() == before_main, "dock 是浮层，不应挤动主区"
    page.click('[data-testid="project-action-open"]')
    page.wait_for_selector('[data-testid="project-modal"]')

    # 5) modal：左右分区；关闭按钮在 modal 内部右上角且带 SVG。
    modal_box = page.locator('[data-testid="project-modal"]').bounding_box()
    close = page.locator('[data-testid="project-modal-close"]')
    close_box = close.bounding_box()
    assert modal_box is not None and close_box is not None
    assert close.locator("svg").count() == 1
    assert close_box["x"] + close_box["width"] <= modal_box["x"] + modal_box["width"]
    assert close_box["y"] < modal_box["y"] + 64
    assert page.locator('[data-testid="nav-recent"] svg').count() == 1
    assert page.locator('[data-testid="nav-default"] svg').count() == 1
    assert page.locator('[data-testid="nav-computer"] svg').count() == 1
    assert page.locator('[data-testid="project-modal"]').get_attribute("data-section") == "default"

    page.click('[data-testid="nav-recent"]')
    page.wait_for_function("() => document.querySelector('[data-testid=\"project-modal\"]')?.getAttribute('data-section') === 'recent'")
    assert page.locator('[data-testid="recent-empty"], [data-testid="recent-list"]').count() == 1
    page.click('[data-testid="nav-computer"]')
    page.wait_for_function("() => document.querySelector('[data-testid=\"project-modal\"]')?.getAttribute('data-section') === 'computer'")
    assert "writer 授权" in page.locator('[data-testid="project-modal"]').inner_text()

    page.click('[data-testid="project-modal-close"]')
    page.wait_for_selector('[data-testid="project-modal"]', state="detached")

    # 6) dock 再开：选新建会进 modal 的新建模式；Esc 关闭；外部点击也能收 dock。
    page.click('[data-testid="project-dock-btn"]')
    page.click('[data-testid="project-action-new"]')
    page.wait_for_selector('[data-testid="project-modal"][data-mode="new"]')
    page.keyboard.press("Escape")
    page.wait_for_selector('[data-testid="project-modal"]', state="detached")
    page.click('[data-testid="project-dock-btn"]')
    page.wait_for_selector('[data-testid="project-dock"]')
    page.mouse.click(900, 500)
    page.wait_for_selector('[data-testid="project-dock"]', state="detached")

    assert errors == []


def test_paint_sidebar_drag_resize_and_persist(app):
    page, errors = app
    side = page.locator('[data-testid="paint-side"]')
    handle = page.locator('[data-testid="paint-side-resize"]')

    # 1) 默认 292，右缘有 6px 把手；hover 时显示 1px 蓝细线。
    box = side.bounding_box()
    hb = handle.bounding_box()
    assert box is not None and hb is not None
    assert abs(box["width"] - 292) < 2
    assert hb["width"] == 6
    assert abs((hb["x"] + hb["width"] / 2) - (box["x"] + box["width"])) <= 1
    hx = hb["x"] + hb["width"] / 2
    hy = hb["y"] + hb["height"] / 2
    page.mouse.move(hx, hy)
    page.wait_for_timeout(180)
    line = page.evaluate(
        "() => getComputedStyle(document.querySelector('[data-testid=\"paint-side-resize\"]'), '::after').backgroundColor"
    )
    assert line not in ("rgba(0, 0, 0, 0)", "transparent")

    # 2) 向右拖 84px：侧栏变 376，主区跟着让位；拖动中整页 col-resize；松手写 localStorage。
    page.mouse.down()
    page.mouse.move(hx + 84, hy, steps=8)
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-shell\"]')?.getAttribute('data-resizing') === '1'"
    )
    page.mouse.up()
    page.wait_for_function(
        "() => !document.querySelector('[data-testid=\"paint-shell\"]')?.hasAttribute('data-resizing')"
    )
    page.wait_for_timeout(120)
    widened = side.bounding_box()
    assert widened is not None and abs(widened["width"] - 376) < 2
    assert abs(page.locator("main#cvBox").bounding_box()["x"] - 376) < 2
    assert page.evaluate("() => localStorage.getItem('anim.paint.sideW')") == "376"

    # 3) 往左拖过头：停在最小宽度 240，不触发收起；宽度落盘为 240。
    hb = handle.bounding_box()
    hx = hb["x"] + hb["width"] / 2
    page.mouse.move(hx, hy)
    page.mouse.down()
    page.mouse.move(20, hy, steps=12)
    page.mouse.up()
    page.wait_for_timeout(120)
    narrow = side.bounding_box()
    assert narrow is not None and abs(narrow["width"] - 240) < 2
    assert page.locator('[data-testid="paint-shell"]').get_attribute("data-side") == "assets"
    assert page.locator('[data-testid="paint-side"]').is_visible()
    assert page.evaluate("() => localStorage.getItem('anim.paint.sideW')") == "240"

    # 4) 刷新后宽度保持 240；收起后把手隐藏，展开沿用 240。
    page.reload(wait_until="load")
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(300)
    reloaded = side.bounding_box()
    assert reloaded is not None and abs(reloaded["width"] - 240) < 2
    page.click('[data-testid="paint-side-collapse"]')
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-shell\"]')?.getAttribute('data-side') === 'closed'"
    )
    assert page.locator('[data-testid="paint-side-resize"]').count() == 0
    page.click('[data-testid="paint-side-open"]')
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-shell\"]')?.getAttribute('data-side') !== 'closed'"
    )
    page.wait_for_timeout(300)
    reopened = side.bounding_box()
    assert reopened is not None and abs(reopened["width"] - 240) < 2

    assert errors == []