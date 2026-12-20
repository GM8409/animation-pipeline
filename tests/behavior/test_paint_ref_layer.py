"""绘画台 · 参考图层行为验收：真实鼠标拖虚线框导入、默认加锁穿透、解锁拖框/拖角、图层面板能力。"""
import json

from PIL import Image, ImageDraw

from paint_scene import create_instance


def _ref_png(path):
    img = Image.new("RGB", (400, 300), "#e7d36b")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 199, 299], fill="#d94b3d")
    d.rectangle([200, 0, 399, 299], fill="#3567d6")
    d.ellipse([120, 80, 280, 220], fill="#2f9e44")
    img.save(path)
    return path


def _view(page):
    return page.evaluate("() => window.__paint.view")


def _canvas_pt(page, wx, wy):
    """素材世界坐标 → 页面像素坐标（画布左上 + 这一帧的 view 变换）。"""
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    v = _view(page)
    return box["x"] + wx * v["scale"] + v["ox"], box["y"] + wy * v["scale"] + v["oy"]


def _ref_layer(page):
    layers = [layer for layer in page.evaluate("() => window.PAINTLAB.refs()") if layer["kind"] == "ref"]
    assert len(layers) == 1, layers
    return layers[0]


def test_ref_layer_import_box_and_layer_controls(app, writer, tmp_path):
    page, errors = app
    page.on("dialog", lambda dialog: dialog.accept())
    ref = _ref_png(tmp_path / "ref.png")
    page.evaluate("() => window.PAINTLAB.dock('ref', true)")
    # 单侧栏钻取：点素材清单里那一行，进入它的图层清单
    page.click('[data-testid="asset-blank"]')
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-side\"]')?.getAttribute('data-view') === 'layers'")

    # 上传 → 待定框定：此时还没有参考图层，选项仍置灰
    page.set_input_files('[data-testid="paint-ref-file"]', str(ref))
    page.wait_for_function("() => { const p = window.PAINTLAB.refPending(); return p !== null && p.name.includes('ref.png'); }")
    assert len(page.evaluate("() => window.PAINTLAB.refs()") ) == 1
    assert page.locator('[data-testid="paint-ref-pending"]').count() == 1

    # 真实鼠标在画布拖出虚线框（框定范围），抬手即落成默认锁定的参考图层
    canvas = page.locator('[data-testid="paint-canvas"]')
    cb = canvas.bounding_box()
    sx0, sy0 = cb["x"] + cb["width"] * 0.30, cb["y"] + cb["height"] * 0.25
    sx1, sy1 = cb["x"] + cb["width"] * 0.62, cb["y"] + cb["height"] * 0.65
    v = _view(page)
    exp = {
        "x": (sx0 - cb["x"] - v["ox"]) / v["scale"],
        "y": (sy0 - cb["y"] - v["oy"]) / v["scale"],
        "w": (sx1 - sx0) / v["scale"],
        "h": (sy1 - sy0) / v["scale"],
    }
    page.mouse.move(sx0, sy0)
    page.mouse.down()
    page.mouse.move(sx1, sy1, steps=6)
    page.mouse.up()
    page.wait_for_function("() => window.PAINTLAB.refs().some((r) => r.kind === 'ref')")
    layer = _ref_layer(page)
    assert layer["locked"] is True and layer["visible"] is True and layer["parts"] == 0
    assert layer["fileName"] == "ref.png" and layer["src"].startswith("media/ref/")
    assert layer["w"] == 400 and layer["h"] == 300
    tol = 3 / v["scale"]
    for k in ("x", "y", "w", "h"):
        assert abs(layer["box"][k] - exp[k]) < tol, (k, layer["box"], exp)
    assert page.evaluate("() => window.PAINTLAB.refPending()") is None
    assert page.locator('[data-testid="paint-ref-pending"]').count() == 0
    assert page.locator(f'[data-testid="paint-layer-{layer["id"]}"]').get_attribute("data-kind") == "ref"
    assert page.evaluate("() => window.PAINTLAB.state().layer") == layer["id"], "导入后选中新参考层"

    # 落盘：proto.layers 里是 kind:'ref' 的层；不是部件，也不写 project.ref
    disk = json.loads((writer["root"] / "prototypes" / "blank" / "proto.json").read_text(encoding="utf-8"))
    assert any(item.get("kind") == "ref" and item.get("locked") is True for item in disk["layers"])
    assert all(part.get("layer") != layer["id"] for part in disk["parts"])
    project_disk = json.loads((writer["root"] / "project.json").read_text(encoding="utf-8"))
    assert "ref" not in project_disk

    # 默认锁定：参考层选着也不挡画布点击；造一个实例压在参考框中心，点画布仍选中实例
    cx, cy = layer["box"]["x"] + layer["box"]["w"] / 2, layer["box"]["y"] + layer["box"]["h"] / 2
    hw, hh = layer["box"]["w"] * 0.25, layer["box"]["h"] * 0.25
    pid = create_instance(page, "rect", [[cx - hw, cy - hh], [cx + hw, cy + hh]])
    layers_now = page.evaluate("() => window.PAINTLAB.refs()")
    assert next(item for item in layers_now if item["kind"] == "paint")["parts"] == 1, "选中参考层时落件仍在绘画层"
    assert _ref_layer(page)["parts"] == 0
    page.evaluate("() => window.PAINTLAB.select(null)")
    page.click(f'[data-testid="paint-layer-{layer["id"]}"] .lyr')
    page.wait_for_function("(id) => window.PAINTLAB.state().layer === id && window.PAINTLAB.state().part === null", arg=layer["id"])
    assert page.locator('[data-testid="paint-layer-pull"]').is_disabled()
    assert "参考图层" in (page.locator('[data-testid="paint-layer-pull"]').get_attribute("title") or "")
    px, py = _canvas_pt(page, cx, cy)
    page.mouse.click(px, py)
    page.wait_for_function("(id) => window.PAINTLAB.state().part === id", arg=pid)

    # 解锁后：当前参考层上点框内拖动 = 平移；拖右下角 = 缩放（对角固定）
    page.click(f'[data-testid="paint-layer-lock-{layer["id"]}"]')
    page.wait_for_function("(id) => window.PAINTLAB.refs().some((r) => r.id === id && !r.locked)", arg=layer["id"])
    page.click(f'[data-testid="paint-layer-{layer["id"]}"] .lyr')
    page.wait_for_function("(id) => window.PAINTLAB.state().layer === id && window.PAINTLAB.state().part === null", arg=layer["id"])
    v = _view(page)
    box0 = _ref_layer(page)["box"]
    mx, my = _canvas_pt(page, box0["x"] + box0["w"] * 0.12, box0["y"] + box0["h"] * 0.12)
    page.mouse.move(mx, my)
    page.mouse.down()
    page.mouse.move(mx + 30, my + 18, steps=5)
    page.mouse.up()
    dx, dy = 30 / v["scale"], 18 / v["scale"]
    page.wait_for_function(
        "([id, x, y]) => { const r = window.PAINTLAB.refs().find((i) => i.id === id); return r && Math.abs(r.box.x - x) < 0.01 && Math.abs(r.box.y - y) < 0.01; }",
        arg=[layer["id"], box0["x"] + dx, box0["y"] + dy],
    )
    moved = _ref_layer(page)["box"]
    assert abs(moved["w"] - box0["w"]) < 1e-3 and abs(moved["h"] - box0["h"]) < 1e-3
    ex, ey = _canvas_pt(page, moved["x"] + moved["w"], moved["y"] + moved["h"])
    page.mouse.move(ex, ey)
    page.mouse.down()
    page.mouse.move(ex + 24, ey + 12, steps=4)
    page.mouse.up()
    page.wait_for_function(
        "([id, w]) => { const r = window.PAINTLAB.refs().find((i) => i.id === id); return r && Math.abs(r.box.w - w) < 0.02; }",
        arg=[layer["id"], moved["w"] + 24 / v["scale"]],
    )
    resized = _ref_layer(page)["box"]
    assert abs(resized["x"] - moved["x"]) < 1e-3 and abs(resized["y"] - moved["y"]) < 1e-3, "缩放应固定左上角"
    assert abs(resized["h"] - (moved["h"] + 12 / v["scale"])) < 0.02

    # 图层能力：显隐真的影响画布像素；改名 / 不透明度 / 删除都走图层面板
    shown_shot = canvas.screenshot()
    page.click(f'[data-testid="paint-layer-eye-{layer["id"]}"]')
    page.wait_for_function("(id) => window.PAINTLAB.refs().some((r) => r.id === id && !r.visible)", arg=layer["id"])
    hidden_shot = canvas.screenshot()
    assert shown_shot != hidden_shot, "隐藏参考图层后画布应该发生变化"
    page.click(f'[data-testid="paint-layer-eye-{layer["id"]}"]')
    page.wait_for_function("(id) => window.PAINTLAB.refs().some((r) => r.id === id && r.visible)", arg=layer["id"])
    page.locator(f'[data-testid="paint-layer-{layer["id"]}"] .nm').dblclick()
    page.fill(f'[data-testid="paint-layer-rename-{layer["id"]}"]', "描图参考")
    page.press(f'[data-testid="paint-layer-rename-{layer["id"]}"]', "Enter")
    page.wait_for_function("(id) => window.PAINTLAB.refs().some((r) => r.id === id && r.name === '描图参考')", arg=layer["id"])
    page.click(f'[data-testid="paint-layer-{layer["id"]}"] .lyr')
    page.evaluate(
        """() => {
          const el = document.querySelector('[data-testid="paint-layer-opacity"]');
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          set.call(el, '40');
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        }"""
    )
    page.wait_for_function("(id) => { const r = window.PAINTLAB.refs().find((i) => i.id === id); return r && Math.abs(r.opacity - 0.4) < 0.02; }", arg=layer["id"])

    # 最后一个绘画层不能删（有参考层垫着也不行）；参考层本身可删
    paint_layer = next(item for item in page.evaluate("() => window.PAINTLAB.refs()") if item["kind"] == "paint")
    page.click(f'[data-testid="paint-layer-{paint_layer["id"]}"] .lyr')
    page.wait_for_function("(id) => window.PAINTLAB.state().layer === id", arg=paint_layer["id"])
    assert page.locator('[data-testid="paint-layer-del"]').is_disabled()
    assert "至少保留一层" in (page.locator('[data-testid="paint-layer-del"]').get_attribute("title") or "")
    page.click(f'[data-testid="paint-layer-{layer["id"]}"] .lyr')
    page.wait_for_function("(id) => window.PAINTLAB.state().layer === id", arg=layer["id"])
    page.click('[data-testid="paint-layer-del"]')
    page.wait_for_function("(id) => !window.PAINTLAB.refs().some((r) => r.id === id)", arg=layer["id"])
    assert len(page.evaluate("() => window.PAINTLAB.refs()")) == 1
    assert not errors, errors[:3]


def test_ref_pending_cancel_cleans_layer_session(app, tmp_path):
    page, errors = app
    ref = _ref_png(tmp_path / "cancel.png")
    page.evaluate("() => window.PAINTLAB.dock('ref', true)")
    page.set_input_files('[data-testid="paint-ref-file"]', str(ref))
    page.wait_for_function("() => window.PAINTLAB.refPending() !== null")
    page.click('[data-testid="paint-ref-cancel"]')
    page.wait_for_function("() => window.PAINTLAB.refPending() === null")
    assert len(page.evaluate("() => window.PAINTLAB.refs()")) == 1, "取消框定不应新增图层"
    assert not errors, errors[:3]