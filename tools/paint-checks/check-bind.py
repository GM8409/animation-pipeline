"""③ 绑定双向拾取 + 虚线验收（修后实测）。

路径 A：选实例 → 绑定 → 拾取骨态 → 点骨落绑 → 退出。
路径 B：选骨 → 绑定 → 拾取实例态 → 点实例落绑 → 退出。
另验 Esc 退出、状态栏两句、悬停高亮。

素材口径（m0check 夹具 · proto=arm）：实例 upperArm 挂 upper 骨、foreArm 挂 fore 骨；
A 选 upperArm 点 upper 骨中段落绑，B 选 fore 骨点 foreArm 落绑。
"""
import os
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "docs" / "shots"))

# runner 经 --vite-port / --writer-port 传 SHOTS_VITE_PORT / SHOTS_WRITER_PORT；本地手跑给默认 5288 / 5180
os.environ.setdefault("SHOTS_VITE", "http://localhost:" + os.environ.get("SHOTS_VITE_PORT", "5288"))
os.environ.setdefault("SHOTS_WRITER", "http://127.0.0.1:" + os.environ.get("SHOTS_WRITER_PORT", "5180"))

from playwright.sync_api import sync_playwright
from _stage import click_part, click_scene, move_scene, paint_url, right_scene, scene_center

ROOT = os.environ.get("SHOTS_PROJECT", "E:/github/animation-pipeline/projects/_m0check")
if not pathlib.Path(ROOT).is_absolute():
    ROOT = str(REPO / ROOT)
SHOTS = REPO / "docs" / "shots"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"2026-12-15-paint-check-{name}.png"))


def status_of(page):
    return page.evaluate("() => document.querySelector('[data-testid=paint-status]')?.textContent")


def hint_of(page):
    return page.evaluate("() => document.querySelector('.hint-text')?.textContent")


def cursor_of(page):
    return page.evaluate(
        "() => getComputedStyle(document.querySelector('[data-testid=paint-canvas]')).cursor"
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)

    # ── 路径 A：选实例 → 绑定 → 拾取骨态 ──────────────────────────
    body = page.evaluate("() => window.__paintPart && window.__paintPart('upperArm')")
    check("探针：upperArm 中心可读", body is not None, str(body))
    click_part(page, "upperArm")
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(300)
    st = status_of(page)
    ht = hint_of(page)
    check("A 进拾取骨态：状态栏=拾取骨", st is not None and "拾取骨" in st, f"status={st}")
    check("A 进拾取骨态：提示=点骨", ht is not None and "点骨" in ht, f"hint={ht}")
    cur = cursor_of(page)
    check("A 拾取态光标=crosshair", cur == "crosshair", cur)
    # 悬停 upper 骨（世界中段 60,0）应有高亮标签，截图留证
    move_scene(page, 60, 0)
    page.wait_for_timeout(300)
    shot(page, "bind-hover-bone")
    # Esc 退出
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-bind]')?.dataset.on")
    check("A Esc 退出拾取", on == "0", f"bind data-on={on}")

    # 右键退出拾取：画布任意处右键 → 取消绑定拾取
    click_part(page, "upperArm")
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(200)
    right_scene(page, *scene_center(page))
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-bind]')?.dataset.on")
    check("A 右键退出拾取", on == "0", f"bind data-on={on}")

    # ── 路径 A2：拾取骨态点 upper 骨 → 落绑 ────────────────────────
    click_part(page, "upperArm")
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(200)
    # upper 骨世界段 (0,0)→(120,0)，点中段 (60,0)
    click_scene(page, 60, 0)
    page.wait_for_timeout(400)
    st = status_of(page)
    check("A2 点骨后退出拾取态并落绑 upper", st is not None and "绑到 upper" in st, f"status={st}")
    shot(page, "bind-linked")

    # ── 路径 B：选骨 → 绑定 → 拾取实例态 → 点实例落绑 ──────────────
    # 进骨架态，经骨架树选 fore 骨，再回对象态
    page.click('[data-testid=paint-skeleton]')
    page.wait_for_timeout(300)
    page.click('[data-testid=paint-skeleton-tab-tree]')
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-bone-fore]')
    page.wait_for_timeout(200)
    page.click('[data-testid=paint-object]')
    page.wait_for_timeout(300)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(300)
    st = status_of(page)
    ht = hint_of(page)
    check("B 进拾取实例态：状态栏=拾取实例", st is not None and "拾取实例" in st, f"status={st}")
    check("B 进拾取实例态：提示=点实例", ht is not None and "点实例" in ht, f"hint={ht}")
    # 拾取实例态：非目标实例压暗（复用 superPick 的 alphaOf 通道）
    shot(page, "bind-part-dim")
    # 点 foreArm 实例
    click_part(page, "foreArm")
    page.wait_for_timeout(400)
    st = status_of(page)
    check("B 点实例后退出拾取态并落绑", st is not None and "绑到 fore" in st, f"status={st}")
    shot(page, "bind-part-linked")

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
