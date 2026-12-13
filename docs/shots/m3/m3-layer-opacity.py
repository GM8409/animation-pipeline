"""M3-03 手测：整层不透明度（滑块实时改画布 + 落盘 + 一步撤销）。

当前层 = 「图层 1」（含 board + 手绘 1，画面主体）；把它调到 30% 看整层变淡。
注意：part2 在图层 2 且被 board 压住，调层 2 的透明度画面上看不出来——这是夹具遮挡，不是 bug。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-layer-opacity.py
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
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let blue = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i + 2] > d[i] + 40) blue += 1;
  return blue;
}"""

SET = """(v) => {
  const el = document.querySelector('[data-testid="paint-layer-opacity"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, String(v));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}"""


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def layers():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    return [(layer["id"], layer.get("opacity")) for layer in proto["layers"]]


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
        # 选「图层 1」（有 board 的那层），滑块作用在当前层
        page.click('[data-testid="paint-layer-layer1"] summary')
        page.wait_for_timeout(300)
        note("start", {"layers": layers(), "slider": page.input_value('[data-testid="paint-layer-opacity"]'), "blue_px": page.evaluate(COUNT)})
        page.screenshot(path=str(OUT / "08-opacity-100.png"))

        page.evaluate(SET, 30)
        page.wait_for_timeout(1200)
        note("set-30", {"layers": layers(), "label": page.inner_text('[data-testid="paint-layer-opacity-value"]'), "blue_px": page.evaluate(COUNT), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "09-opacity-30.png"))

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(1000)
        note("undo", {"layers": layers(), "label": page.inner_text('[data-testid="paint-layer-opacity-value"]'), "blue_px": page.evaluate(COUNT)})
        page.screenshot(path=str(OUT / "10-opacity-undone.png"))

        (OUT / "report-layer-opacity.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
