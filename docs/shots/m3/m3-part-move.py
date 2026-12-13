"""M3-05 手测：实例行拖动换序 / 跨层换层（同层 `at` 换序、拖到别层图层标题 = 搬到该层顶）。

夹具：twoquad 两层 —— 图层 1（board / 手绘 1）在下，图层 2（手绘 2）在上。
做法：HTML5 拖拽在 Playwright 里靠 `DataTransfer` 手动派事件（鼠标拖不起来合成 DnD），
      所以 `dragover` 与 `drop` 分两次 evaluate 派发，让 React 的 `partDrop` 状态先落。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-part-move.py
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []

DRAG_START = """
(sel) => {
  const src = document.querySelector(sel);
  window.__dt = new DataTransfer();
  src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: window.__dt, bubbles: true, cancelable: true }));
  return [...window.__dt.types];
}
"""
DRAG_OVER = """
([sel, dropTop]) => {
  const dst = document.querySelector(sel);
  const rect = dst.getBoundingClientRect();
  const y = rect.top + (dropTop ? 2 : rect.height - 2);
  dst.dispatchEvent(new DragEvent('dragover', { dataTransfer: window.__dt, bubbles: true, cancelable: true, clientY: y }));
  return true;
}
"""
DROP = """
([sel, dropTop]) => {
  const dst = document.querySelector(sel);
  const rect = dst.getBoundingClientRect();
  const y = rect.top + (dropTop ? 2 : rect.height - 2);
  dst.dispatchEvent(new DragEvent('drop', { dataTransfer: window.__dt, bubbles: true, cancelable: true, clientY: y }));
  return true;
}
"""


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def state():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    parts = proto["parts"]
    by_layer = {}
    for part in parts:
        by_layer.setdefault(part.get("layer"), []).append(part["id"])
    groups = {layer["id"]: [group["shapeIds"] for group in layer.get("groups", [])] for layer in proto["layers"]}
    return {"parts": [part["id"] for part in parts], "by_layer": by_layer, "groups": groups}


def drag(page, src, dst, drop_top=True, shot=None):
    types = page.evaluate(DRAG_START, src)
    page.wait_for_timeout(120)
    page.evaluate(DRAG_OVER, [dst, drop_top])
    page.wait_for_timeout(200)
    if shot is not None:
        page.screenshot(path=str(OUT / shot))
    page.evaluate(DROP, [dst, drop_top])
    page.wait_for_timeout(900)
    return types


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        page.click('[data-testid="paint-rail"] button:has-text("图层管理器")')
        page.wait_for_timeout(400)
        note("start", state())

        # 1) 跨层：把「手绘 2」拖到图层 1 的标题上 → 搬到图层 1 顶（parts 末尾）
        #    （图层默认展开，别再点 caret：caret 是「切换」，点一下会收起）
        types = drag(page, '[data-testid="paint-part-part2"]', '[data-testid="paint-layer-layer1"] summary')
        note("cross-layer", {"dt_types": types, **state(), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "13-part-moved-layer.png"))

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(1000)
        note("undo-cross", state())

        # 2) 同层换序（往下）：把「手绘 1」拖到 board 行下半 = 排到 board 下面
        drag(page, '[data-testid="paint-part-part1"]', '[data-testid="paint-part-board"]', drop_top=False, shot="15-part-drop-line.png")
        note("same-layer-below", {"status": page.inner_text('[data-testid="paint-status"]'), **state()})

        # 3) 同层换序（往上）：再拖回 board 上半 = 排到 board 上面
        drag(page, '[data-testid="paint-part-part1"]', '[data-testid="paint-part-board"]', drop_top=True)
        note("same-layer-above", state())
        page.screenshot(path=str(OUT / "14-part-reorder.png"))

        # 4) 锁定源层：拖不动（拖拽起点被禁用），并给提示
        page.click('[data-testid="paint-layer-lock-layer2"]')
        page.wait_for_timeout(900)
        note("locked", {"part2_draggable": page.get_attribute('[data-testid="paint-part-part2"]', 'draggable')})
        page.click('[data-testid="paint-layer-lock-layer2"]')
        page.wait_for_timeout(900)

        (OUT / "report-part-move.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
