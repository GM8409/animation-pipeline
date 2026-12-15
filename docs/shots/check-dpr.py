"""④ dpr 验收：后备缓冲 = CSS px × dpr、读取点全改 CSS px。

- 后备缓冲宽/高 ≈ CSS 矩形 × devicePixelRatio（chromium 2x）。
- 清晰度对比图：左=修复前旧代码（A 阶段 repro 留证），右=修复后同画布截图。
- ⑤ 引力场"圈半径 = 实际带动范围"的拖点位移对照在 ⑤ 任务里实测（本脚本不拖场）。
"""
import pathlib
import shutil
from urllib.parse import quote

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(r"E:\github\animation-pipeline")
DEMO = REPO / "projects" / "demo"
CHECK = REPO / "projects" / "_paintcheck"
BASE = "http://localhost:5299/host/paint/index.html"
WRITER = "&writer=http://127.0.0.1:5181&proto=badge"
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

    if CHECK.exists():
        shutil.rmtree(CHECK)
    shutil.copytree(DEMO, CHECK)

    page.goto(f"{BASE}?root={quote(str(CHECK), safe='')}{WRITER}")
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
