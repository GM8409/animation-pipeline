"""④ dpr 验收：后备缓冲 = CSS px × dpr、读取点全改 CSS px。

- 后备缓冲宽/高 ≈ CSS 矩形 × devicePixelRatio（chromium 2x）。
- 清晰度对比图：左=修复前旧代码（A 阶段 repro 留证），右=修复后同画布截图。
- ⑤ 引力场"圈半径 = 实际带动范围"的拖点位移对照在 ⑤ 任务里实测（本脚本不拖场）。

本脚本无鼠标操作，只改端口与 URL 来源。
"""
import os
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "docs" / "shots"))

# runner 经 --vite-port / --writer-port 传 SHOTS_VITE_PORT / SHOTS_WRITER_PORT；本地手跑给默认 5288 / 5180
os.environ.setdefault("SHOTS_VITE", "http://localhost:" + os.environ.get("SHOTS_VITE_PORT", "5288"))
os.environ.setdefault("SHOTS_WRITER", "http://127.0.0.1:" + os.environ.get("SHOTS_WRITER_PORT", "5180"))

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from _stage import paint_url

ROOT = os.environ.get("SHOTS_PROJECT", "E:/github/animation-pipeline/projects/_m0check")
if not pathlib.Path(ROOT).is_absolute():
    ROOT = str(REPO / ROOT)
SHOTS = REPO / "docs" / "shots"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)
    canvas = page.locator('[data-testid=paint-canvas]')

    info = page.evaluate(
        "() => { const c = document.querySelector('[data-testid=paint-canvas]');"
        " const r = c.getBoundingClientRect();"
        " return { dpr: window.devicePixelRatio, bw: c.width, bh: c.height, cw: r.width, ch: r.height }; }"
    )
    ratio_x = info["bw"] / info["cw"]
    ratio_y = info["bh"] / info["ch"]
    check("后备缓冲宽 ≈ CSS × dpr", abs(ratio_x - info["dpr"]) < 0.08,
          f"backing={info['bw']} css={info['cw']:.0f} ratio={ratio_x:.3f} dpr={info['dpr']}")
    check("后备缓冲高 ≈ CSS × dpr", abs(ratio_y - info["dpr"]) < 0.08,
          f"backing={info['bh']} css={info['ch']:.0f} ratio={ratio_y:.3f} dpr={info['dpr']}")

    canvas.screenshot(path=str(SHOTS / "2026-12-15-paint-check-dpr-after.png"))
    print("page errors:", errors[:5])
    browser.close()

# ── 前后并排对比图：左=修复前旧代码（repro 留证），右=修复后 ──
before_img = SHOTS / "2026-12-15-paint-repro-dpr-zoomed.png"
after_img = SHOTS / "2026-12-15-paint-check-dpr-after.png"
if before_img.exists() and after_img.exists():
    a = Image.open(before_img).convert("RGB")
    b = Image.open(after_img).convert("RGB")
    h = 700
    a = a.resize((int(a.width * h / a.height), h))
    b = b.resize((int(b.width * h / b.height), h))
    gap = 24
    out = Image.new("RGB", (a.width + b.width + gap, h + 60), (18, 18, 20))
    out.paste(a, (0, 40))
    out.paste(b, (a.width + gap, 40))
    draw = ImageDraw.Draw(out)
    draw.text((10, 12), "BEFORE: backing=CSS px, browser upscales on HiDPI (blurry)", fill=(255, 120, 120))
    draw.text((a.width + gap + 10, 12), "AFTER: backing=CSS x dpr, vector stays crisp", fill=(120, 255, 160))
    out.save(SHOTS / "2026-12-15-paint-check-dpr-compare.png")
    print("对比图已存：2026-12-15-paint-check-dpr-compare.png")

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
