"""绘画台 · 静息纹理（参考图提取）行为验收：创建期勾选提取 → 落盘 → 编辑态面坞清除 / 重提。"""
import json

from PIL import Image, ImageDraw

from conftest import disk_part


def _ref_png(path):
    img = Image.new("RGB", (400, 300), "#e7d36b")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 199, 299], fill="#d94b3d")
    d.rectangle([200, 0, 399, 299], fill="#3567d6")
    d.ellipse([120, 80, 280, 220], fill="#2f9e44")
    img.save(path)
    return path


def test_ref_texture_create_and_edit(app, writer, tmp_path):
    page, errors = app
    page.evaluate("() => window.PAINTLAB.createPick('rect')")
    page.wait_for_function("() => window.PAINTLAB.state().createTool === 'rect'")
    opt = page.locator('[data-testid="paint-opt-ref-texture"]')
    assert opt.count() == 1 and opt.is_disabled(), "没参考图时提取纹理选项置灰"

    ref = _ref_png(tmp_path / "ref.png")
    page.evaluate("() => window.PAINTLAB.dock('ref', true)")
    page.wait_for_selector('[data-testid="paint-ref-file"]', state="attached")
    page.set_input_files('[data-testid="paint-ref-file"]', str(ref))
    page.wait_for_function("() => { const p = window.PAINTLAB.refPending(); return p !== null && p.name.includes('ref.png'); }")
    assert page.evaluate("() => window.PAINTLAB.refs().length") == 1, "框定前还不该生成参考图层"
    # 参考图层：画布虚线框落层（与画布拖框同一条 layerAddRef 链）；这里用工具级 refPlace 给出世界框。
    layer = page.evaluate("() => window.PAINTLAB.refPlace({ x: -0.5, y: -0.35, w: 1.0, h: 0.7 })")
    assert layer, "参考图层没落层"
    page.wait_for_function("(id) => window.PAINTLAB.refs().some((r) => r.id === id && r.kind === 'ref' && r.locked)", arg=layer)
    page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-opt-ref-texture\"]')?.disabled", timeout=10000)

    page.evaluate("() => window.PAINTLAB.options('rect', { fromRef: true })")
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-opt-ref-texture\"]')?.checked === true")
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-0.4, -0.28], [0.4, 0.28]])")
    assert pid is not None
    assert page.evaluate("() => window.PAINTLAB.commit()") is True, "完成应等纹理提取完成并写盘"
    page.wait_for_function("(s) => window.PAINTLAB.state().mode === 'object' && window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)

    on_disk = disk_part(writer, pid)
    tex = on_disk["paint"].get("texture")
    assert tex is not None, "proto.json 应落盘静息纹理：" + str(on_disk["paint"].keys())
    assert tex["rect"]["w"] > 0.75 and tex["rect"]["h"] > 0.5, tex["rect"]
    assert (writer["root"] / tex["src"]).exists(), "提取的 PNG 应落在工程 media/tex 下"

    page.evaluate("(id) => { const p = window.PAINTLAB; p.select(id); p.mode('edit'); p.sub('face'); p.faces([0]); p.dock('edit-face', true); }", pid)
    page.wait_for_selector('[data-testid="paint-face-texture-clear"]')
    extract = page.locator('[data-testid="paint-face-texture-extract"]')
    assert not extract.is_disabled(), "有参考图时面属性坞可重新提取纹理"
    page.click('[data-testid="paint-face-texture-clear"]')
    page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-face-texture-clear\"]')")
    assert disk_part(writer, pid)["paint"].get("texture") is not None, "编辑态清除纹理落草稿，不立即改盘"

    page.click('[data-testid="paint-face-texture-extract"]')
    page.wait_for_function("() => !!document.querySelector('[data-testid=\"paint-face-texture-clear\"]')", timeout=10000)
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'", timeout=10000)
    assert disk_part(writer, pid)["paint"].get("texture") is not None, "完成草稿后纹理保留"
    proto_disk = json.loads((writer["root"] / "prototypes" / "blank" / "proto.json").read_text(encoding="utf-8"))
    ref_layers = [layer for layer in proto_disk["layers"] if layer.get("kind") == "ref"]
    assert len(ref_layers) == 1 and ref_layers[0]["ref"]["src"].startswith("media/ref/"), ref_layers
    assert all(part.get("layer") == "layer1" for part in proto_disk["parts"]), "部件仍落在绘画层，不挂参考层"
    project_disk = json.loads((writer["root"] / "project.json").read_text(encoding="utf-8"))
    assert "ref" not in project_disk, "新参考图走 proto.layers，不再写工程级 project.ref"
    assert not errors, errors[:3]