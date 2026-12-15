"""按「素材局部坐标」点画布的公共件（2026-12-15 重写）。

别再往脚本里写 `canvas 盒 + 猜的像素`。画布是 `fitOf` 居中等比的（`paint-geom.ts:21`），
画布尺寸一变、夹具内容一变，同一个像素就落到别处——这正是 m1/m2/m3 那批脚本一改布局就红的原因。

坐标口径：
- `to_screen(page, x, y)` 吃的是 **fitOf 世界坐标**（无骨件 = 素材局部；挂骨件别自己复算骨帧，
  用 `part_world` / `click_part` 拿渲染给的世界中心）。
- `points_of(page, part_id)` 给的是**骨局部**显式点集（`__paintPoints`）。
- 契约读取（`part_of` / `face_centroid` / `edge_midpoint`）的坐标也是骨局部，只用来"知道几何长啥样"，
  点画面时一律先换算到世界/局部再 `to_screen`。

页面钩子（`host/paint/canvas/paint-test-hook.ts`，仅 dev）：
`__paintFit` / `__paintView` / `__paintPart(id)` / `__paintPoints(id)`，别名组 `__paint = {fit, view, part, points}`。
拿不到就抛异常，而不是悄悄退回猜像素——悄悄退回正是这类"全绿但点歪了"的来源。

用法（脚本里）::

    from _stage import click_part, click_scene, drag_scene, paint_url, to_screen

    page.goto(paint_url(ROOT))
    click_part(page, "board")                 # 点 board 世界中心（渲染给，含骨帧）
    click_scene(page, x, y)                  # 点某个局部/世界坐标
    drag_scene(page, x, y, dx, dy)           # 从局部点拖 (dx, dy) 局部单位
"""
import json
import os
import pathlib
from urllib.parse import quote

CANVAS = '[data-testid="paint-shell"] canvas'


# ── URL：runner 传 SHOTS_VITE / SHOTS_WRITER / SHOTS_PROJECT；本地手跑给默认 ──

def vite():
    """vite 地址（runner 起的是 5199；别在脚本里写死端口）。"""
    return os.environ.get("SHOTS_VITE", "http://localhost:5199").rstrip("/")


def writer():
    """writer 地址（runner 起的是 5180）。"""
    return os.environ.get("SHOTS_WRITER", "http://127.0.0.1:5180")


def paint_url(root, writer_addr=None, proto=None):
    """拼绘画台 URL：root 为工程绝对路径；writer 缺省取环境变量；proto 可选 ?proto=。"""
    url = "{}/host/paint/index.html?root={}&writer={}".format(
        vite(), quote(root, safe=""), writer_addr or writer()
    )
    if proto:
        url += "&proto=" + quote(proto, safe="")
    return url


# ── 坐标换算 ──

def canvas_box(page):
    """画布在页面里的盒（CSS 像素）。"""
    box = page.query_selector(CANVAS).bounding_box()
    if box is None:
        raise RuntimeError("拿不到画布盒：canvas 还没渲染")
    return box


def fit_of(page):
    """页面当前的适配（`scale / ox / oy`）。取不到时等一拍再取，防止读到 resize 前的上一帧。"""
    fit = page.evaluate("() => window.__paintFit || null")
    if fit is None:
        page.wait_for_timeout(200)
        fit = page.evaluate("() => window.__paintFit || null")
    if fit is None:
        raise RuntimeError("页面没挂 window.__paintFit：确认跑的是 dev（vite），且 usePaintScene 里 exposeFit 在")
    return fit


def view_of(page):
    """当前实际视图（缩放/平移后）；没缩放时等于 fit。"""
    view = page.evaluate("() => window.__paintView || window.__paintFit || null")
    if view is None:
        raise RuntimeError("页面没挂 window.__paintView / __paintFit")
    return view


def to_screen(page, x, y):
    """世界/素材局部坐标 → 页面 CSS 像素（用 __paintFit；没缩放平移时即适配）。"""
    fit = fit_of(page)
    box = canvas_box(page)
    return (box["x"] + x * fit["scale"] + fit["ox"], box["y"] + y * fit["scale"] + fit["oy"])


def scene_center(page):
    """画布中心对应的世界/局部坐标。落笔需要"在画布上"（画笔/橡皮）但又不贴任何部件时用：
    局部坐标 (250,250) 这种随便写的点常在 fit 内容区外，映射到屏幕就落到画布外，一笔也攒不下。"""
    view = view_of(page)
    box = canvas_box(page)
    return ((box["width"] / 2 - view["ox"]) / view["scale"],
            (box["height"] / 2 - view["oy"]) / view["scale"])


# 旧名兼容：新脚本统一用 to_screen。
to_page = to_screen


def click_scene(page, x, y, **kwargs):
    page.mouse.click(*to_screen(page, x, y), **kwargs)


def move_scene(page, x, y, **kwargs):
    page.mouse.move(*to_screen(page, x, y), **kwargs)


def right_scene(page, x, y, **kwargs):
    """局部坐标右键（空白处开右键菜单用）。"""
    page.mouse.click(*to_screen(page, x, y), button="right", **kwargs)


# ── 部件探针：答案由渲染给，Python 不复算骨帧（partFrameOf 那套只此一份） ──

def open_proto(page, asset="asset-twoquad"):
    """点资产坞载入原型，等部件坞的行出现（载入前 dock-part-* 不存在）。"""
    page.click('[data-testid="{}"]'.format(asset))
    page.wait_for_timeout(500)


def part_world(page, part_id):
    """部件世界中心（骨局部→世界、unit、rot 都含）；没有这件 / 钩子拿不到 = None。"""
    return page.evaluate("(id) => window.__paintPart ? window.__paintPart(id) : null", part_id)


def part_center(page, part_id):
    """部件世界中心 (x, y)；钩子拿不到就抛，不回退 JSON 盒中心（骨局部会点歪）。"""
    world = part_world(page, part_id)
    if world is None:
        raise RuntimeError("__paintPart('{}') 返回 null：这件不在当前原型里，或钩子没挂".format(part_id))
    return (world["x"], world["y"])


def click_part(page, part_id, **kwargs):
    """点部件世界中心（`__paintPart`，已含骨局部→世界换算）。"""
    x, y = part_center(page, part_id)
    click_scene(page, x, y, **kwargs)


def points_of(page, part_id):
    """部件显式点集（骨局部）；没有点集 = None。"""
    return page.evaluate("(id) => window.__paintPoints ? window.__paintPoints(id) : null", part_id)


# ── 拖动 / 笔画：位移一律局部单位，屏幕位移 = 局部 × scale ──

def drag_scene(page, x, y, dx, dy, steps=8):
    """从局部点 (x, y) 按下，拖 (dx, dy) 局部单位后抬手。"""
    fit = fit_of(page)
    sx, sy = to_screen(page, x, y)
    page.mouse.move(sx, sy)
    page.mouse.down()
    page.mouse.move(sx + dx * fit["scale"], sy + dy * fit["scale"], steps=steps)
    page.mouse.up()


def drag_part(page, part_id, dx, dy, steps=8):
    """抓部件世界中心拖 (dx, dy) 局部单位（对象态移动 / 抓手都从中心起手）。"""
    world = part_world(page, part_id)
    if world is None:
        raise RuntimeError("__paintPart('{}') 返回 null，没法抓".format(part_id))
    drag_scene(page, world["x"], world["y"], dx, dy, steps=steps)


def stroke_scene(page, pts, steps=6):
    """在局部坐标里画一笔：`pts` 为局部点列，抬笔交卷（画笔模式用）。"""
    x0, y0 = to_screen(page, pts[0][0], pts[0][1])
    page.mouse.move(x0, y0)
    page.mouse.down()
    for px, py in pts[1:]:
        page.mouse.move(*to_screen(page, px, py), steps=steps)
    page.mouse.up()
    page.wait_for_timeout(250)


def scan_click(page, candidates, accept, **kwargs):
    """按局部坐标候选逐个点，`accept()` 为真就停；返回命中的候选，都不中抛。

    用于面 / 边 / 点的局部扫描：候选从契约几何推（面心、边中点），不靠猜像素。
    """
    for cand in candidates:
        click_scene(page, cand[0], cand[1], **kwargs)
        page.wait_for_timeout(150)
        if accept():
            return cand
    raise RuntimeError("候选都没点中：{}".format(candidates))


# ── 契约读取（骨局部，只用来知道几何，不直接当世界坐标点） ──

def part_of(proto_path, part_id):
    proto = json.loads(pathlib.Path(proto_path).read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            return part
    raise KeyError("夹具里没有这件部件：{}".format(part_id))


def face_centroid(proto_path, part_id, face_index=0):
    """契约面心（骨局部）：面环顶点平均。"""
    paint = part_of(proto_path, part_id)["paint"]
    pts = paint["points"]
    loop = paint["faces"][face_index]["loop"]
    xs = [pts[i][0] for i in loop]
    ys = [pts[i][1] for i in loop]
    return (sum(xs) / len(xs), sum(ys) / len(ys))


def edge_midpoint(proto_path, part_id, edge):
    """契约边中点（骨局部）：edge = [a, b] 点索引。"""
    pts = part_of(proto_path, part_id)["paint"]["points"]
    a, b = edge
    return ((pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2)


def perimeter_edges(proto_path, part_id):
    """面环里出现过的边（去重，骨局部点索引对）。"""
    paint = part_of(proto_path, part_id)["paint"]
    out = []
    seen = set()
    for face in paint.get("faces", []):
        ring = face["loop"]
        for i, a in enumerate(ring):
            b = ring[(i + 1) % len(ring)]
            key = (a, b) if a < b else (b, a)
            if key in seen:
                continue
            seen.add(key)
            out.append([a, b])
    return out


def edge_candidates(proto_path, part_id):
    """所有面边的中点候选（骨局部）：边模式逐个点，谁被选中就停。"""
    return [edge_midpoint(proto_path, part_id, edge) for edge in perimeter_edges(proto_path, part_id)]


def face_candidates(proto_path, part_id):
    """所有面的面心候选（骨局部）：面模式逐个点，谁被选中就停。"""
    paint = part_of(proto_path, part_id)["paint"]
    return [face_centroid(proto_path, part_id, i) for i in range(len(paint.get("faces", [])))]


def subdivided_midpoints(proto_path, part_id, edge, segs):
    """把一条契约边均分成 segs 段后，各段中点列（骨局部）：细分后 Shift 加点用。"""
    pts = part_of(proto_path, part_id)["paint"]["points"]
    a, b = edge
    ax, ay = pts[a][0], pts[a][1]
    bx, by = pts[b][0], pts[b][1]
    return [
        (ax + (bx - ax) * (i + 0.5) / segs, ay + (by - ay) * (i + 0.5) / segs)
        for i in range(segs)
    ]
