"""剪辑页手测 14（绘画台）：写盘失败必须回滚——乐观上屏不许留假位置。

为什么要这一套：`useBoneEdit` 是"先本地上屏、再落盘"（editResult 里先 applyProto 认下来，
commitProto 回来再换服务端那份）。成功路径有 m12 守；但写盘失败（500 / 断网 / 409）时，
catch 里必须 rollbackProto 把上屏那份撤掉——否则人看到的是"拖过去了"的假位置，磁盘却没改，
失败回执也可能被静默吞掉。

手法：page.route 拦本页发出的 POST /op 一律回 500，拖一次 body，断言三件事：
  1. 回执里看得到"没写进去"（失败不静默吞掉）；
  2. 画面回退到拖前位置（不留乐观假位置）；
  3. 盘上 proto.json 一个字节没动。

前提：5199 vite、5180 writer 活着；`projects/_m5check` 已从 demo 复位。
这套故意写不进去，不落盘。
"""
import json
import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
PAINT = f"http://localhost:5199/host/paint/index.html?root={quote(str(PROJ), safe='')}&writer=http://127.0.0.1:5180&proto=badge"

from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def body_box():
    proto = json.loads((PROJ / "prototypes" / "badge" / "proto.json").read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == "body":
            return part["box"]
    return None


def centre(pg):
    return pg.evaluate(
        "() => { const p = window.__paintPart && window.__paintPart('body');"
        " return p ? [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100] : null; }"
    )


def screen_of(pg, part):
    return pg.evaluate(
        "(part) => { const p = window.__paintPart(part); const f = window.__paintFit;"
        " const r = document.querySelector('canvas').getBoundingClientRect();"
        " return { x: r.left + p.x * f.scale + f.ox, y: r.top + p.y * f.scale + f.oy }; }",
        part,
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    # 只拦写盘 POST /op：GET /scene 等其余请求放行。回 500，让 dispatch 抛错进 catch。
    def fail_op(route):
        if route.request.method == "POST" and "/op" in route.request.url:
            route.fulfill(
                status=500,
                content_type="application/json",
                body='{"ok":false,"errors":["smoke：注入写盘失败"]}',
            )
        else:
            route.continue_()

    page.route("**/op*", fail_op)

    page.goto(PAINT)
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
    page.wait_for_timeout(800)

    before_box = body_box()
    start = centre(page)

    # 拖一次 body（与 m12 第一拖同手势），松手触发提交
    at = screen_of(page, "body")
    page.mouse.move(at["x"], at["y"])
    page.mouse.down()
    for i in range(1, 9):
        page.mouse.move(at["x"] + i * 12, at["y"] + i * 4)
        page.wait_for_timeout(25)
    page.mouse.up()

    # 等失败回执出来（catch 里 setStatus("没写进去：…")），最多 3s
    status = ""
    for _ in range(30):
        page.wait_for_timeout(100)
        status = page.locator('[data-testid="paint-status"]').inner_text()
        if "没写进去" in status:
            break

    after = centre(page)
    check("失败回执没被静默吞掉", "没写进去" in status, status)
    check("画面回退到拖前位置（不留乐观假位置）", after == start, f"拖前 {start} / 现在 {after}")
    check("盘上 proto.json 没被改", body_box() == before_box, f"{before_box} → {body_box()}")
    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
raise SystemExit(1 if bad else 0)
