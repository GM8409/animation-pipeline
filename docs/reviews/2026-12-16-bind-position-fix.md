# 绑定导致实例飞位置：根因、坐标基准与修复（2026-12-16）

## 现象

在绘画台对象态把实例绑到骨（实例→骨）或选中骨再点实例（骨→实例）后，实例会从原位飞到很远处；
`_m5check/prototypes/card` 被手工会话写脏后也出现过 `part` 盒落在 `-3217, -1770` 一类值。

## 根因

`runtime/interpreters/fig-struct.ts` 的 `rebind` 换参照骨时只改了 `box` / `points`，**没有把显式
`part.pivot` 一起换到新参照系**。渲染链 `fig-frames.ts` 的 `cornersOf`（与 `fig.ts` 的 `drawFig` 同序）是：

```
raw 点集 → 绕 pivot 转 rot → 乘 unit → 套骨帧
```

`pivot` 是旧骨局部坐标，`box`/`points` 已经换到新骨局部系，`rot` 又按旧 `pivot` 转，`rot ≠ 0` 时
整块实例就被甩到远处。数值上旧实现绑后四角可漂出 3～13 个单位，换到非零父角骨时更明显。

另外两类边界：
- 带最终点集的 `shape`：`points` 已经过换系仿射 `T`（含帧角差），`rot` 保持原值是对的；**缺的是
  `pivot' = T(pivot)` 与 `box' = AABB(points')`**。把 `rot` 再加一次帧角差会双重旋转。
- 紧凑盒 / `text` / `paint` 笔迹：盒保持轴对齐，帧角差折进 `rot' = rot + delta`；新支点不能朴素
  `T(pivot)`，要由“旧视觉角点 0 过 T = 新盒角点 0 绕新支点转 rot'”反解，否则差 3 个单位左右。
- `paint.strokes` 坐标语义：`type:'paint'` 的笔迹是盒局部坐标（左上 0,0，绘制时再 `translate(box)`），
  非退化支盒平移而笔迹坐标不动；`shape` 附带的 `strokes` 与几何点同坐标系，需随 `T`/盒平移换算。
- `paint.path` 是 SVG 字符串坐标，本次不解析，列为遗留风险。

`bindPartOf` / `bindChainOf` / `unbindBonesOf` 只改部件局部字段，已确认**不改 `proto.bones` 任何数值**。

## 修复

换参照系的仿射（`unit = proto.unit ?? 1`，旧帧 `from` → 新帧 `to`）：

```
T(q) = R(from.ang − to.ang)·q + R(−to.ang)·(from.pos − to.pos) / unit
```

`rebind` 现在：
1. 带最终点集的 `shape`：`points' = T(points)`、`pivot' = T(pivot)`、`box' = meshBoxOf(points')`、
   `rot` 原样保留；`shape.strokes` 同步过 `T`。
2. 紧凑盒 / `text` / `paint`：`box` 中心 `c' = T(c)`、宽高不变、`rot' = rot + delta`；显式 `pivot`
   由 `(I − R(rot'))·p' = T(V_old(raw0)) − R(rot')·q2_0` 反解（`det = 2(1 − cos rot')`）。
   `rot' ≡ 0` 时走退化支：旧视觉四角过 `T` 后取 AABB，支点不再参与旋转；`shape.strokes` / `paint.strokes`
   在退化支也按旧视觉过 `T` 落回新盒局部坐标。
3. 不再把旧 `rot` 留在 `...rest0` 里（解绑回无骨时 `rot` 收干净）。

## PAINTLAB / 调试工具

`host/paint/paint-lab.ts` 的 `PaintLabPart` 新增世界坐标字段，`PAINTLAB.parts()` 可直接查询：

- `worldCenter: {x,y}`：真实几何世界四角均值（用 `fig-frames.ts cornersOf`，对点集 shape 也按点集算）
- `worldBox: {x,y,w,h}`：世界四角 AABB
- `worldCorners: {x,y}[]`：世界四角

窗口调试仍可用 `__paintPart(id)`（世界中心）、`__paintPoints(id)`（骨局部点集）、`__paintBone(id)`
（骨世界线段）、`__paintView`（世界→画布适配）。

## 验证

- `npx vitest run tests/unit/bind.test.ts tests/unit/fig-shape.test.ts tests/unit/fig-weight.test.ts`：
  **58 passed**。`bind.test.ts` 新增 4 条世界四角/中心严格保持用例（矩形绑/解绑、带 `rot`+`pivot`
  紧凑盒、带 `rot`+`pivot` 点集 shape 绑→解绑、点集绑根骨），容差 1e-4。
- `tests/behavior/test_paint_bind_position.py`（新增）：两方向真实点击绑定（骨→实例、实例→骨），
  断言 `worldCenter`/`worldBox`/`worldCorners` 绑前绑后不动、磁盘 `bones` 数值不变、按钮回到「绑定」、
  无 console error：**2 passed in 22.85s**。
- 夹具：`projects/_m5check/prototypes/bind/proto.json`（root→bone2；part1 紧凑盒、part2 带 rot/pivot 点集），
  已登记到 `projects/_m5check/project.json`。
- 自检截图：`docs/shots/2026-12-16-bind-bone-to-part-{before,after}.png`、
  `docs/shots/2026-12-16-bind-part-to-bone-{before,after}.png`。

## 遗留

- `paint.path`（SVG path 字符串）不随绑 / 解绑换算；使用 path 的部件换骨后外观可能漂移。
- 紧凑盒支点在极近 0° 的极端角度下用退化 AABB 分支，极端姿态可能有极小舍入残差。
- `tests/behavior/test_paint_bone_select.py` 等存量用例此前受 `prototypes/card/proto.json` 被手工会话
  写脏影响；本次未改其逻辑。`test_paint_bind_pick.py` 的悬停连线采样失败属既有 WIP，未伪造通过。