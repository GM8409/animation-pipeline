"""M3-07 手测：素材自带透明度（整实例 0–100 滑杆，实时改画布、同一拖动一步撤销）。

夹具：twoquad 的 board。三段：
  1. 100% → 拖到 40%（连续三次改值，模拟拖动）→ proto 里 board.alpha=0.4、画面变淡；
  2. 一次撤销回到 100%（证明同一次拖动只占一步，与图层不透明度同口径）；
  3. 0% → 整件不画（`drawFig` 直接跳件，蓝面像素 0）。
脚本结束前把 board.alpha 删掉、复位夹具。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-part-alpha.py
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []

COUNT = """() => {
  const c = document.querySelector('[data-testid="paint-shell"] canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let blue = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i + 2] > d[i] + 40) blue += 1;
  return blue;
}"""
SET = """(v) => {
  const el = document.querySelector('[data-testid="part-alpha"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, String(v));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}"""
END = """() => {
  document.querySelector('[data-testid="part-alpha"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
}"""


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def board_alpha():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    return next(part for part in proto["parts"] if part["id"] == "board").get("alpha")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        canvas = page.query_selector('[data-testid="paint-shell"] canvas').bounding_box()
        page.mouse.click(canvas["x"] + 560, canvas["y"] + 430)  # board 右半面
        page.wait_for_timeout(600)
        note("start", {"alpha": board_alpha(), "slider": page.input_value('[data-testid="part-alpha"]'), "blue_px": page.evaluate(COUNT)})
        page.screenshot(path=str(OUT / "19-part-alpha-100.png"))

        # 连续改值（模拟一次拖动）：只改预览，不写盘
        for value in (60, 50, 40):
            page.evaluate(SET, value)
            page.wait_for_timeout(350)
        note("during-drag", {"alpha_on_disk": board_alpha(), "label": page.inner_text('[data-testid="part-alpha-value"]'), "blue_px": page.evaluate(COUNT), "status": page.inner_text('[data-testid="paint-status"]')})
        page.evaluate(END)
        page.wait_for_timeout(1200)
        note("drag-40", {"alpha": board_alpha(), "label": page.inner_text('[data-testid="part-alpha-value"]'), "blue_px": page.evaluate(COUNT), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "19-part-alpha-40.png"))

        # 一次拖动只写一次盘 → 撤销直接回拖动前（100% / 无 alpha 键），不是回上一帧
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(1200)
        # 注意：撤销会清掉对象态选中（改填色也一样，是既有口径，不是本项引入）——重选 board 再读面板
        selected_after_undo = page.get_attribute('[data-testid="paint-shell"]', 'data-part')
        page.mouse.click(canvas["x"] + 560, canvas["y"] + 430)
        page.wait_for_timeout(600)
        note("undo-one-write", {"alpha": board_alpha(), "label": page.inner_text('[data-testid="part-alpha-value"]'), "blue_px": page.evaluate(COUNT), "selection_after_undo": selected_after_undo})

        # 0% = 整件不画
        page.evaluate(SET, 0)
        page.evaluate(END)
        page.wait_for_timeout(1200)
        note("alpha-0", {"alpha": board_alpha(), "blue_px": page.evaluate(COUNT)})
        page.screenshot(path=str(OUT / "20-part-alpha-0.png"))

        # 复位：删掉 alpha
        proto = json.loads(PROTO.read_text(encoding="utf-8"))
        for part in proto["parts"]:
            part.pop("alpha", None)
        PROTO.write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")

        (OUT / "report-part-alpha.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
