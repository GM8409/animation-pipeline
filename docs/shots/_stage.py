"""按「素材局部坐标」点画布的公共件（2026-12-15）。

别再往脚本里写 `canvas 盒 + 猜的像素`。画布是 `fitOf` 居中等比的（`paint-geom.ts:21`），
画布尺寸一变、夹具内容一变，同一个像素就落到别处——这正是 m1/m2/m3 那批脚本一改布局就红的原因。

用法（脚本里）::

    from _stage import click_part, click_scene, part_center, to_page

    click_part(page, PROTO, "part1")        # 点 part1 盒中心（局部坐标 → 画布 → 页面）
    click_scene(page, x, y)                 # 点某个局部坐标（骨端点、顶点都能这么点）

前提：页面在 dev 下会把 `fitOf` 的结果挂到 `window.__paintFit`（`paint-test-hook.ts`）。
拿不到就抛异常，而不是悄悄退回猜像素——悄悄退回正是这类"全绿但点歪了"的来源。
"""
import json
import pathlib

CANVAS = '[data-testid="paint-shell"] canvas'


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


def to_page(page, x, y):
    """局部坐标 → 页面坐标。"""
    fit = fit_of(page)
    box = canvas_box(page)
    return (box["x"] + x * fit["scale"] + fit["ox"], box["y"] + y * fit["scale"] + fit["oy"])


def click_scene(page, x, y, **kwargs):
    page.mouse.click(*to_page(page, x, y), **kwargs)


def move_scene(page, x, y, **kwargs):
    page.mouse.move(*to_page(page, x, y), **kwargs)


def part_of(proto_path, part_id):
    proto = json.loads(pathlib.Path(proto_path).read_text(encoding="utf-8"))
    for part in proto["parts"]:
        if part["id"] == part_id:
            return part
    raise KeyError("夹具里没有这件部件：{}".format(part_id))


def part_center(proto_path, part_id):
    """部件盒中心（局部坐标）。带 `rot` 的盒也能点——中心不随自转移动。

    限制：挂了骨（`part.bone`）的部件，`box` 是**骨局部**坐标，要过 `partFrameOf` 那套
    （骨端点 + 骨角 + `unit`）才是世界坐标。这里只处理没挂骨的件；挂了就抛，
    不然会点歪却返回"成功"——这正是旧脚本的病。
    """
    part = part_of(proto_path, part_id)
    if part.get("bone") is not None:
        raise NotImplementedError("{} 挂了骨（{}），box 是骨局部坐标，得先过 partFrameOf".format(part_id, part["bone"]))
    box = part["box"]
    return (box["x"] + box["w"] / 2, box["y"] + box["h"] / 2)


def click_part(page, proto_path, part_id, **kwargs):
    x, y = part_center(proto_path, part_id)
    click_scene(page, x, y, **kwargs)
