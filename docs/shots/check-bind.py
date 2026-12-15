"""③ 绑定双向拾取 + 虚线验收（修后实测）。

路径 A：选实例 → 绑定 → 拾取骨态 → 点骨落绑 → 退出。
路径 B：选骨 → 绑定 → 拾取实例态 → 点实例落绑 → 退出。
另验 Esc 退出、状态栏两句、悬停高亮。
"""
import pathlib
import shutil
from urllib.parse import quote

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


def shot(page, name):
    page.screenshot(path=str(SHOTS / f"2026-12-15-paint-check-{name}.png"))


def status_of(page):
    return page.evaluate("() => document.querySelector('[data-testid=paint-status]')?.textContent")


def hint_of(page):
    return page.evaluate("() => document.querySelector('.hint-text')?.textContent")


def local_of(page, wx, wy):
    return page.evaluate(
        "([wx, wy]) => { const f = window.__paintFit; "
        "return { x: f.ox + wx * f.scale, y: f.oy + wy * f.scale }; }",
        [wx, wy],
    )


def canvas_click(page, lx, ly):
    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    page.mouse.click(box["x"] + lx, box["y"] + ly)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    CHECKB = REPO / "projects" / "_paintcheckb"
    for target in (CHECK, CHECKB):
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(DEMO, target)
        # 剥掉 demo 里已有的绑定，两条拾取路径都能成功落绑
        import json
        proto_path = target / "prototypes" / "badge" / "proto.json"
        proto = json.loads(proto_path.read_text(encoding="utf-8"))
        for p in proto.get("parts", []):
            p.pop("bone", None)
        proto_path.write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")
    page.goto(f"{BASE}?root={quote(str(CHECK), safe='')}{WRITER}")
    page.wait_for_timeout(1500)
    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    # ── 路径 A：选实例 → 绑定 → 拾取骨态 ──────────────────────────
    body = page.evaluate("() => window.__paintPart && window.__paintPart('body')")
    check("探针：body 中心可读", body is not None, str(body))
    if body:
        l = local_of(page, body["x"], body["y"])
        canvas_click(page, l["x"], l["y"])
        page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(300)
    st = status_of(page)
    ht = hint_of(page)
    check("A 进拾取骨态：状态栏=拾取骨", st is not None and "拾取骨" in st, f"status={st}")
    check("A 进拾取骨态：提示=点骨", ht is not None and "点骨" in ht, f"hint={ht}")
    cur = page.evaluate("() => getComputedStyle(document.querySelector('[data-testid=paint-canvas]')).cursor")
    check("A 拾取态光标=crosshair", cur == "crosshair", cur)
    # 悬停 flag 骨（世界 70,0）应有高亮标签，截图留证
    fl = local_of(page, 70, 0)
    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    page.mouse.move(box["x"] + fl["x"], box["y"] + fl["y"])
    page.wait_for_timeout(300)
    shot(page, "bind-hover-bone")
    # Esc 退出
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-bind]')?.dataset.on")
    check("A Esc 退出拾取", on == "0", f"bind data-on={on}")

    # 右键退出拾取：画布任意处右键 → 取消绑定拾取
    if body:
        l = local_of(page, body["x"], body["y"])
        canvas_click(page, l["x"], l["y"])
        page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(200)
    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    page.mouse.click(box["x"] + 300, box["y"] + 300, button="right")
    page.wait_for_timeout(200)
    on = page.evaluate("() => document.querySelector('[data-testid=paint-bind]')?.dataset.on")
    check("A 右键退出拾取", on == "0", f"bind data-on={on}")

    # ── 路径 A2：拾取骨态点 flag 骨 → 落绑 ────────────────────────
    if body:
        l = local_of(page, body["x"], body["y"])
        canvas_click(page, l["x"], l["y"])
        page.wait_for_timeout(200)
    page.click('[data-testid=paint-bind]')
    page.wait_for_timeout(200)
    # flag 骨世界 (70,0)
    fl = local_of(page, 70, 0)
    canvas_click(page, fl["x"], fl["y"])
    page.wait_for_timeout(400)
    st = status_of(page)
    check("A2 点骨后退出拾取态并落绑 flag", st is not None and "绑到 flag" in st, f"status={st}")
    shot(page, "bind-linked")

    # ── 路径 B：选骨 → 绑定 → 拾取实例态 → 点实例落绑 ──────────────
    # B 走独立副本 + 5182 writer，避开 A2 刚写过的 5181 工程
    bpage = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    bpage.goto(f"{BASE}?root={quote(str(CHECKB), safe='')}&writer=http://127.0.0.1:5183&proto=badge")
    bpage.wait_for_timeout(1500)
    # 进骨架态，经骨架树选 root 骨，再回对象态
    bpage.click('[data-testid=paint-skeleton]')
    bpage.wait_for_timeout(300)
    bpage.click('[data-testid=paint-skeleton-tab-tree]')
    bpage.wait_for_timeout(200)
    bpage.click('[data-testid=paint-bone-root]')
    bpage.wait_for_timeout(200)
    bpage.click('[data-testid=paint-object]')
    bpage.wait_for_timeout(300)
    bpage.click('[data-testid=paint-bind]')
    bpage.wait_for_timeout(300)
    st = status_of(bpage)
    ht = hint_of(bpage)
    check("B 进拾取实例态：状态栏=拾取实例", st is not None and "拾取实例" in st, f"status={st}")
    check("B 进拾取实例态：提示=点实例", ht is not None and "点实例" in ht, f"hint={ht}")
    # 拾取实例态：非目标实例压暗（复用 superPick 的 alphaOf 通道）
    shot(bpage, "bind-part-dim")
    # 点 body 实例
    body = bpage.evaluate("() => window.__paintPart && window.__paintPart('body')")
    if body:
        l = local_of(bpage, body["x"], body["y"])
        box = bpage.locator('[data-testid=paint-canvas]').bounding_box()
        bpage.mouse.click(box["x"] + l["x"], box["y"] + l["y"])
        bpage.wait_for_timeout(400)
    st = status_of(bpage)
    check("B 点实例后退出拾取态并落绑", st is not None and "绑到 root" in st, f"status={st}")
    shot(bpage, "bind-part-linked")
    bpage.close()

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
