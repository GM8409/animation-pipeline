# todo-7 · B6 手感与检查器（人画的前门）

> 依据：`docs/refs/draw-ui.md`（界面清单）、`docs/refs/draw-interact.md`（交互清单）、`docs/archs/arch-4.md` G12 口径变更（2026-12-11）。
> 一句话目标：**把 draw 的「选中 / 三态 / 拖 / 检查器」搬到 app 页，但所有写操作都落成命令**，agent 与人是同一张命令表。

---

## background（5 条，全部来自本轮实测）

1. **draw 的交互内核是命令，不是 DOM**：58 条命令、29 条落盘；`shape.bind` 与 `mouseup` 写的是同一份数据（`draw-interact.md` §1）。
2. **三态是能力矩阵 + 作用域**：`object / edit / skeleton` 决定「能选谁、能改谁、能看到谁」；骨架态 `visibleShapes='bound'`，所以零绑定工程切过去是空画布（§2）。
3. **选中是语义，不是指针**：draw 的 `selectById` 走完整链路；指针只负责产生"要点谁"（`draw-facts.md` R10）。
4. **所有拖拽同一形态**：`pointerdown` 记起点 → `move` 只改浮层 → `up` 落一次数据变更；20 种 kind 只是"落哪张表"不同（`dragKinds.js`）。
5. **我们的底子**：点选已有（`pickAt`）、会话命令已有（`dispatchSession`）、整份落盘已有（`postDoc` + `base` 乐观锁）；缺的是模式、多选、拖动、生成/删除、检查器矩阵。

---

## 要动的文件

```
host/app/state.ts              加 mode / selection / drag（会话三档，仍分树）
host/app/commands.ts           加 mode.set / select（多选）/ drag.*（会话）+ 工程命令壳
host/app/canvas/interact.ts    加 hitAll、包围盒、命中优先级
host/app/canvas/drag.ts        新增：拖动种类表（move/scale/rotate/box/gmove…）
host/app/CanvasArea.tsx        挂 pointer 全流程 + 浮层重绘
host/app/docks/Inspector.tsx   新增：选中类型 → 坞矩阵（B6d）
host/app/AppShell.tsx          rail 放三态开关；侧栏"选中"换成选中列表
runtime/render.ts              加 overlay 一层（选中框、拖影、手柄），不碰 frame 计算
tests/host/*.test.ts           新增：三态、选中、拖动一次 = 一次 POST
```

---

## 数据结构

```ts
// 会话（不进文件；刷新即失）
type Mode = 'object' | 'edit' | 'skeleton';
type Selection = { shapes: string[]; bones: string[] };   // 并集语义，同 draw
type DragState = {
  kind: 'move' | 'scale' | 'rotate' | 'box' | 'gmove' | 'gscale' | 'grotate';
  ids: string[];          // 参与拖动的实例
  from: Pt; to: Pt;       // 画布像素
  handle: string | null;  // scale/rotate 用哪只手柄
};

// 拖动结束要落的命令（唯一写入口）
type MoveCmd   = { k: 'ins.move';   ids: string[]; dx: number; dy: number };
type ScaleCmd  = { k: 'ins.scale';  ids: string[]; sx: number; sy: number; anchor: Pt };
type RotateCmd = { k: 'ins.rotate'; ids: string[]; deg: number; anchor: Pt };
```

`sx/sy` 用**世界单位**，不用像素：像素随视图缩放变，写进文件就漂。

---

## 段表

| 段 | 交付 | 验收（命令级） | 明确不做 |
| --- | --- | --- | --- |
| **B6a 三态与选中** | `mode` 会话态 + 快捷键（Tab / 1 2 3 / Esc 逐级退）+ 选中模型（单选、Shift 加选、框选、已选 N 实例 M 骨）+ 视觉隔离（编辑态非当前实例降到 0.22，骨架态只显示已绑定） | `npx vitest run tests/host/mode.test.ts tests/host/select.test.ts`；探针读 `data-mode`、`data-sel-shapes`、`data-sel-bones`；切三态截图各一张 | 不改工程数据；不做点线面编辑 |
| **B6b 拖动成命令** | `drag.ts` 种类表 + 浮层跟随 + 松手落一条 `ins.move/scale/rotate` → `postDoc` → 重新 load；一次拖动 = 一次撤销 | `npx vitest run tests/host/drag.test.ts`；手测：拖 1 次，`/op` 恰好 1 次，`history.undo` 一次回到原位；前后截图 | 不做吸附、不做多选框对齐 |
| **B6c 生成与删除实例** | 画布上"造一个实例"与"删一个实例"，落成一条命令；生成位置 = 当前视图中心，尺寸 = 原型默认 | `npx vitest run tests/host/create.test.ts`；生成后文件里多一条、画面出现、重开还在；删除同理 | 不做手绘、不做布尔运算 |
| **B6d 检查器矩阵** | 选中类型 → 坞表（实例 / 图层 / 行为块 / 骨架）；实例面板按原型 `spec` 与动词 `params` 自动生控件 | `npx vitest run tests/host/inspector.test.ts`；同一实例三种选中态截图 | 不做点线面 / 权重 / 参考图坞 |

顺序理由：**选中是所有操作的前置，三态是隔离边界**（没有隔离，拖一下就跨模式改错东西）；拖动第二（手感）；生成第三（有东西可拖）；检查器最后（面板依赖前三个的选中语料）。

---

## 风险

1. **`ins.move` 与行为块的关系**：改实例位置是改"基础变换"还是写一条 `move` 行为？B6b 走前者（基础变换，不产生时间轴块），`at` 时刻的偏移仍由行为叠加——和 draw 的"基础几何 + 姿态增量"同构。
2. **浮层不能进 `frameAt`**：选中框与拖影必须画在 overlay 层，否则基线帧的 `callHash` 会被编辑器 UI 污染（B5 基线是全绿的，这里一破就红一片）。
3. **撤销在文件层**：我们没有内存 undo 栈，撤销 = 用 `base` 哈希回滚上一份 doc（B3 已有）。一次拖动只能产生一次 `/op`，否则撤销要按"几次"算。
