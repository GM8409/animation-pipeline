"""实例态（对象模式）下骨架可见（2026-12-17 用户口径 + draw `drawSkeletonOverlay`）。

draw 的骨架覆盖层：骨架态 / 编辑 · 骨架 / **对象态**都可见；对象态没有选中骨时压淡到 0.72、选中后恢复实色。
本页以前把对象态整支跳过（`!(objectMode && createTool !== 'bone')`），结果实例态下骨实例完全看不见。

画布是 canvas，不给像素哈希门禁：这里只数「骨色像素」有没有，验证骨点 / 骨线真的画出来了。
用 `text` 原型：它的一根 root 骨就在部件盒角点 (0,0)，适配后落在画布内（card 的骨全在盒外，
适配只量部件盒，看不见骨像素，验不了这件事）。
"""
import urllib.parse

_GREEN_COUNT = """() => {
  const c = document.querySelector('canvas');
  const ctx = c.getContext('2d');
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < data.length; i += 12) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const green = g - Math.max(r, b) > 24 && g > 60;
    const yellow = r > 150 && g > 120 && r - b > 50 && g - b > 30;
    if (green || yellow) n++;
  }
  return n;
}"""


def _open_proto(page, kind):
    parts = urllib.parse.urlparse(page.url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query["proto"] = kind
    page.goto(urllib.parse.urlunparse(parts._replace(query=urllib.parse.urlencode(query))), wait_until="load")
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(400)


def test_object_mode_shows_bones(app):
    page, errors = app
    _open_proto(page, "text")
    assert page.evaluate("() => window.PAINTLAB.state()")["mode"] == "object", "默认落在实例态（对象模式）"
    page.wait_for_timeout(150)
    assert page.evaluate(_GREEN_COUNT) > 0, "实例态下应能看到骨架（骨点 / 骨线）"

    # 骨架态对照：骨仍可见（选中时是黄色高亮，未选是绿色）
    page.evaluate("() => window.PAINTLAB.mode('skeleton')")
    page.wait_for_timeout(200)
    assert page.evaluate(_GREEN_COUNT) > 0, "骨架态也应能看到骨"
    assert not errors, errors[:3]