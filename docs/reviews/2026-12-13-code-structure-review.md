# 2026-12-13 代码结构总体评审：400 行门禁、碎片文件与文件夹

> 基线：`85f8a0d`（公共面审计之后）。
> 触发问题：400 行硬线把文件切得很碎，导出也被拆成很多小文件；要不要用文件夹收一下。
> 结论：**门禁不放宽；要建文件夹，但不是 `lib/`。先给 `runtime/interpreters/fig/` 和 `host/paint/` 分桶，再处理几个“只为压行数”的胶水文件。**
> 本次只评审，未改源码。`check-size` 与 `check-layers` 在当前基线都是绿的。

---

## 1. 先给结论

### 1.1 400 行不是问题本身

`tools/check-size.mjs` 的口径是：

- 单文件 400 行硬线（软线 300）
- 单函数 80 行硬线（软线 60）
- 单文件值导出 8 个硬线（软线 6）

这个口径没有错。**问题不是 400 行太低，而是拆分时按“行数”拆，不按“职责”拆。**

现在已经有明确的“为压行数而拆”的痕迹：

- `host/paint/PaintShell.tsx:207`：`PaintStageBlock` 的注释直接写“从 `PaintBody` 切出来只为压 80 行，取数与回调仍全从 `paint` 来”。
- `host/paint/PaintShell.tsx:284`：`PaintRight` 的注释写“单独成函数只是为了把 `PaintBody` 压回 80 行硬线”。
- `host/paint/hooks/usePaintWeightFor.ts:1`：注释写“参数打包：把 `usePaintState` 里的 7 个值收成一行调用，避免主 hook 超行”。
- `host/paint/ops/paint-add.ts:3`：注释写“从 `paint-geom.ts` 分出来只为把导出压回 8 个”。
- `runtime/interpreters/fig-paint.ts:3`、`fig-part-rotate.ts:1`、`fig-part-scale.ts:1`、`fig-frames.ts:1-3`、`fig-struct.ts:1` 都写明“从 X 切出来只为压 400 行”。

这些文件里，有些拆分是合理的（旋转、缩放、落笔本来就是独立操作）；有些是纯胶水（`usePaintWeightFor`、`PaintStageBlock` 的大段 prop 转发）。**前者保留，后者要合并或重构。**

### 1.2 要文件夹，但不要 `lib/`

`arch-5 I6` 已经写死“不建 `lib/` 或 `shared/`”。这次也不建。要建的是**模块内部的职责分桶**：

- `runtime/interpreters/fig/`：fig 引擎的内部文件已经 24 个，继续平铺在 26 个文件里，找 `part` / `rig` / `geom` 只能靠文件名前缀。
- `host/paint/`：74 个文件全平铺，31 个不到 60 行；这不是“共享层缺失”，是页面内部没有目录层级。

文件夹解决“找得到、知道归谁”，不解决“文件为什么被拆”。两件事要分开做。

---

## 2. 数据：碎片到底有多少

### 2.1 两个重灾区

| 目录 | 文件数 | 总行数 | <60 行 | 60–99 | 100–199 | ≥200 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `runtime/interpreters/` | 26 | 4590 | 5 | 6 | 4 | 11 |
| `host/paint/` | 74 | 8295 | 31 | 13 | 18 | 12 |

`host/paint` 的平均文件只有约 112 行，但 31 个文件不足 60 行。平铺 74 个文件时，文件名前缀 `paint-` / `usePaint` 已经承担了目录的职责，说明目录该分层了。

### 2.2 顶到 400 行的文件

| 文件 | 行数 | 导出 | 备注 |
| --- | ---: | ---: | --- |
| `host/paint/PaintShell.tsx` | 400 | 1 | 页面壳，`usePaintState` + 三个 section |
| `host/paint/PaintChrome.tsx` | 400 | 6 | 竖条 / 工具条 / 坞 / 状态条 / 路径面板 |
| `runtime/interpreters/fig-part.ts` | 399 | 2 | 部件盒 / 圆角 / 点 / 拓扑 / 权重 / 切面 |
| `runtime/interpreters/fig-struct.ts` | 395 | 8 | 骨结构变换 |
| `host/paint/canvas/paint-canvas-down.ts` | 393 | 3 | 画布按下分流 |
| `host/paint/canvas/PaintCanvas.tsx` | 391 | 1 | 画布主体 |
| `runtime/interpreters/fig-weight.ts` | 370 | 7 | 权重笔刷与权重行 |
| `runtime/interpreters/fig.ts` | 358 | 8 | fig 解释器门面 |

这些文件不是“刚好 400”，是**长期贴着硬线**。下一个十几行的功能就会触发一次新拆分，而拆分点往往由行数决定，不由职责决定。

### 2.3 解释器内部的依赖重心

`runtime/interpreters` 内部共 79 条边，扇入最高的是：

| 文件 | 扇入 | 角色 |
| --- | ---: | --- |
| `fig-frames.ts` | 16 | 骨链解算 / 帧 |
| `fig-skin.ts` | 10 | 蒙皮 / 权重后的点 |
| `fig-shape.ts` | 9 | 点集 / 面 / 圆角 / 平滑 |
| `layers.ts` | 8 | 图层读取 / 归一 |

扇出最高的是：

| 文件 | 扇出 | 角色 |
| --- | ---: | --- |
| `fig.ts` | 14 | 门面，合理 |
| `fig-part.ts` | 11 | 部件操作枢纽，偏高 |
| `fig-area.ts` | 7 | 合并 / 布尔 |
| `fig-edit.ts` | 7 | 编辑联合类型（类型扇出，合理） |

`fig-part.ts` 是当前最明显的 god module：399 行、11 个内部依赖、同时管盒、圆角、点、拓扑、权重、切面。它已经被拆出 `fig-part-rotate` / `fig-part-scale` / `fig-weight-edit`，但主文件仍然是“什么都碰一点”。

---

## 3. 具体评审发现

### F1 · `PaintStage` 的 55 个 prop 是比 400 行更贵的问题

`host/paint/canvas/PaintStage.tsx` 有 **55 个 `readonly` prop**。`PaintStageBlock` 的 75 行里绝大部分只是把 `paint` 里的字段逐项转发：

- `host/paint/PaintShell.tsx:208-282`：`PaintStageBlock` 解构约 40 个字段，再逐个传给 `PaintStage`。
- 新增一个画布能力，要同时改 `usePaintState` 的返回、`PaintStageBlock` 的解构、`PaintStage` 的 props、`PaintCanvas` 的消费点。
- 这不是“组件化”，是**中心状态 + 手工 prop 隧道**。拆文件夹不会解决它。

**建议**：先做行为等价的重构，不动视觉：

1. 把 `usePaintState` 从 `PaintShell.tsx` 抽成 `host/paint/hooks/usePaintState.ts`，让它自己可读、可测。
2. 把 `PaintStageBlock` / `PaintRight` 从 `PaintShell` 拆成 `sections/` 组件，但**不要只做 prop 转发**：每个 section 只接自己需要的 `Pick<PaintState, ...>`，不接整个 `paint`。
3. `PaintStage` 按三态拆成 `ObjectStage` / `EditStage` / `SkeletonStage`，每个只接本态 props；`PaintStage` 只做模式分派。这样 55 个 prop 会自然降到每态 15–20 个。

这一条比“把文件搬进文件夹”收益大，但风险也大，必须放在文件夹迁移之后、并且每次实机走一遍。

### F2 · `fig-part.ts` 应按职责拆，不应继续按行拆

`fig-part.ts` 同时做：

- 量部件盒（`partBoxesOf`）
- 改盒 / 圆角（`editPartOf` 的一部分）
- 点集与拓扑分派（`addPoint` / `insertPointOnEdge` / `deletePoint` / `deleteEdges` / `deleteFaces`）
- 权重写入（`setWeightsOf` / `resetWeightsOf`）
- 切面 / 合并（`cutByEdges` / `connectAndSplit`）
- 组裁剪（`pruneGroupsOf`）

它现在 399 行，靠卫星文件（`fig-part-rotate`、`fig-part-scale`、`fig-weight-edit`）压住。下一个部件能力还会再切一个卫星文件。

**建议**：按职责拆成四块，而不是继续按行切：

- `part/box.ts`：盒、圆角、盒缩放
- `part/points.ts`：点集、加点、插点、删点
- `part/topo.ts`：切面、连接、洞
- `part/weight.ts`：权重写入、重置
- `part/index.ts` 或 `fig-part.ts` 只做编排与对外导出

拆完每个文件都会低于 300 行，且测试可以按职责打。

### F3 · `PaintShell` / `PaintChrome` 是页面壳超载，不是“文件太大”

`PaintShell.tsx` 400 行、1 个导出，内部有：

- `usePaintState`：约 74 行，返回一个 80+ 字段的大对象
- `PaintStageBlock`：约 75 行，纯 prop 转发
- `PaintRight`：约 116 行，纯 prop 转发 + 条件渲染

`PaintChrome.tsx` 400 行、6 个导出，里面是 `PaintPicker` / `PaintRail` / `PaintToolbar` / `PaintStatusBar` / `PaintDocks` / re-export `PaintStage`。这些组件本来就应该一人一个文件；现在为了 400 行和 8 导出挤在一起。

**建议**：

- `chrome/`：`PaintRail.tsx`、`PaintToolbar.tsx`、`PaintStatusBar.tsx`、`PaintDocks.tsx`、`PaintPicker.tsx`。
- `PaintChrome.tsx` 只保留 re-export 或直接删除，调用方改成显式 import。
- `PaintShell.tsx` 只保留 `PaintShell` / `PaintEarly` / `PaintBody`，状态抽 `usePaintState`，section 抽 `PaintStageSection` / `PaintRightSection`。

### F4 · 平铺目录已经不适合当前文件量

`host/paint` 74 个文件，`runtime/interpreters` 26 个文件，二者的文件名前缀已经形成“隐形目录”：

- `paint-canvas-*`、`paint-overlay-*`、`PaintCanvas*`、`PaintStage*` → 画布
- `usePaint*`、`useProtoCreate`、`useSpacePan` → hooks
- `*Dock.tsx`、`PartBox`、`PaintBoneBatch`、`PaintLayers` → 坞 / 面板
- `paint-policy*`、`paint-mutations`、`paint-points`、`paint-geom`、`paint-create*` → 纯操作 / 策略
- `fig-*` → fig 引擎内部

**这不是审美问题**：新人在 74 个文件里找“画布按下”要读文件名；改一个画布手势要在 5 个 `paint-canvas-*` 之间跳。文件夹应该把这些前缀变成真实层级。

### F5 · 有些“散装文件”是合理的，不要为了合并而合并

以下文件虽然小，但职责清楚，不建议硬塞回大文件：

- `paint-keys.ts`（50 行）：键盘映射，独立可测。
- `paint-status.ts`（50 行）：状态文案，纯函数。
- `paint-add.ts`（36 行）：加点命中分流，独立逻辑。
- `fig-delete.ts`（32 行）：删除选择集，独立操作。
- `fig-group.ts`（98 行）/ `fig-order.ts`（167 行）：图层组合 / 重排，独立操作。

**该合并的是纯适配器**：

- `usePaintWeightFor.ts`（19 行）：只是把 7 个参数转给 `usePaintWeight`，没有新增语义；`usePaintState` 重构后应直接调用 `usePaintWeight`。
- `PaintStageBlock` / `PaintRight` 的大段 prop 转发：应变成真正的 section，不是“把一个大对象拆成 40 个 prop 再传下去”。

### F6 · 测试直接依赖叶子模块，私有区没有真正私有

83 个测试文件里，15 条 import 直接指向 `runtime/interpreters/<leaf>.ts`，例如：

- `tests/unit/fig-part.test.ts` 直接 import `editPartOf` / `partBoxesOf`
- `tests/unit/fig-shape.test.ts` 直接 import `meshBoxOf` / `shapeMeshOf`
- `tests/unit/fig-bool-kernel.test.ts` 直接 import `boolRings`

这本身不是错：纯函数值得单测。但它意味着**解释器内部文件不能随便改路径**，否则测试要跟着搬。做 `fig/` 文件夹迁移时，测试 import 必须同批改；不能只改源码。

### F7 · `arch-5 I7` 已经落后于现实

`arch-5 I7` 写的是：

> 一种新引擎 → `runtime/interpreters/<engine>.ts` + registry 一行

现实是 fig 已经有 24 个文件。继续按“一个引擎一个文件”理解，就会把 `fig-part-rotate` 这种卫星文件当成异常；其实它是 400 行门禁下的正常产物。

**建议更新 arch-5 I7**：

> 一种新引擎先落 `runtime/interpreters/<engine>.ts`；当引擎内部超过约 15 个文件或 3000 行时，允许升为 `runtime/interpreters/<engine>/`，按“几何 / 骨架 / 部件 / 图层”分桶。仍然不建 `lib/`。

这不是放宽门禁，是承认引擎内部可以有目录。

---

## 4. 推荐目录形状

### 4.1 `runtime/interpreters/fig/`

```
runtime/interpreters/
├─ registry.ts
├─ code.ts
└─ fig/
   ├─ fig.ts                 # 门面：createFig / drawFig / measureFig / figEdit
   ├─ fig-edit.ts            # BoneEdit 联合类型
   ├─ geom/
   │  ├─ shape.ts            # 点集 / 面 / 圆角 / 平滑
   │  ├─ poly.ts             # 点在多边形内 / 线段相交
   │  ├─ bool-kernel.ts      # 多边形布尔
   │  ├─ cut.ts              # 切面 / 挖洞
   │  └─ topo.ts             # 加点 / 插点 / 删点 / 边
   ├─ rig/
   │  ├─ frames.ts           # 骨链帧 / 姿态
   │  ├─ skin.ts             # 蒙皮
   │  ├─ struct.ts           # 换父 / 拖末端 / 加骨
   │  ├─ bind.ts             # 绑骨 / 解绑
   │  ├─ delete.ts           # 删骨 / 删选择集
   │  ├─ rig.ts              # 骨树相似变换
   │  ├─ weight.ts           # 权重笔刷
   │  └─ weight-edit.ts      # 权重整表写入
   ├─ part/
   │  ├─ part.ts             # 部件盒 / 编辑编排
   │  ├─ part-rotate.ts      # 刚性自转
   │  ├─ part-scale.ts       # 等比缩放
   │  ├─ area.ts             # 合并 / 布尔
   │  └─ paint.ts            # 部件落笔
   └─ layer/
      ├─ layers.ts           # 图层读取 / 归一
      ├─ layer-groups.ts     # 组合读取
      ├─ order.ts            # 层内重排
      └─ group.ts            # 组合 / 解组
```

要点：

- `fig.ts` 仍是唯一门面，`registry.ts` 只 import 它。
- `fig-edit.ts` 放根，因为它是跨 `rig` / `part` / `layer` 的编辑联合类型，放任何子桶都会制造反向依赖。
- `geom` 不 import `rig` / `part` / `layer`；`part` 可以 import `geom` / `rig` / `layer`；`rig` 可以 import `geom`；`layer` 只 import `geom`（如果不需要就不 import）。
- 这个目录不会改变依赖方向，只改变可发现性。

### 4.2 `host/paint/`

```
host/paint/
├─ main.tsx
├─ index.html
├─ PaintShell.tsx            # 只做页面装配
├─ PaintSide.tsx
├─ chrome/
│  ├─ PaintRail.tsx
│  ├─ PaintToolbar.tsx
│  ├─ PaintStatusBar.tsx
│  ├─ PaintDocks.tsx
│  └─ PaintPicker.tsx
├─ canvas/
│  ├─ PaintCanvas.tsx
│  ├─ PaintCanvasSurface.tsx
│  ├─ PaintStage.tsx
│  ├─ paint-canvas-create.ts
│  ├─ paint-canvas-down.ts
│  ├─ paint-canvas-draw.ts
│  ├─ paint-canvas-geom.ts
│  ├─ paint-canvas-move.ts
│  ├─ paint-canvas-props.ts
│  ├─ paint-canvas-rotate.ts
│  ├─ paint-canvas-scale.ts
│  ├─ paint-canvas-scene.ts
│  ├─ paint-canvas-size.ts
│  ├─ paint-canvas-zoom.ts
│  ├─ paint-create-overlay.ts
│  ├─ paint-overlay.ts
│  ├─ paint-overlay-pick.ts
│  ├─ paint-overlay-sel.ts
│  ├─ paint-super-pick.ts
│  ├─ paint-snap.ts
│  ├─ paint-bone-hit.ts
│  └─ backdrop.ts
├─ docks/
│  ├─ CreateDock.tsx
│  ├─ EditPointDock.tsx
│  ├─ PaintSelectionDock.tsx
│  ├─ PaintWeightDock.tsx
│  ├─ SkeletonDocks.tsx
│  ├─ ViewDock.tsx
│  ├─ PartBox.tsx
│  ├─ PaintBoneBatch.tsx
│  ├─ PaintLayers.tsx
│  └─ PaintOpsMenu.tsx
├─ hooks/
│  ├─ usePaint*.ts
│  ├─ useProtoCreate.ts
│  └─ useSpacePan.ts
└─ ops/
   ├─ paint-add.ts
   ├─ paint-color.ts
   ├─ paint-create.ts
   ├─ paint-geom.ts
   ├─ paint-keys.ts
   ├─ paint-mutations.ts
   ├─ paint-pending.ts
   ├─ paint-points.ts
   ├─ paint-policy.ts
   ├─ paint-policy-input.ts
   ├─ paint-pose.ts
   ├─ paint-rig.ts
   ├─ paint-scene.ts
   ├─ paint-status.ts
   ├─ paint-transition.ts
   └─ paint-weight-marks.ts
```

`paint-canvas-props.ts` 是类型文件，放 `canvas/`；`paint-scene.ts` 是取数，放 `ops/` 或 `hooks/` 都可以，建议 `ops/`，因为它不持有 React 状态。

要点：

- 先搬目录，不改行为；每个 `from './x'` → `from '../x'` 是机械改，可以脚本化 + `check:types`。
- `PaintChrome.tsx` 拆成 `chrome/` 下 5 个文件后，`PaintChrome.tsx` 可以删除，调用方显式 import；不要留空 barrel。
- `PaintShell.tsx` 的 `usePaintState` 抽成 `hooks/usePaintState.ts`，`PaintStageBlock` / `PaintRight` 抽成 `sections/`（可放 `canvas/` 和 `chrome/` 下，视职责定）。
- 不要为了“看起来整齐”把 `paint-keys` 塞回 `PaintShell`；它是独立键盘层，保留。

---

## 5. 实施顺序

不建议一次性搬 74 个文件。按“行为等价 → 结构重构”两段走：

### 第一段：只搬目录，不改语义

1. **P0 · 更新 arch-5 I7**：写明引擎内部允许 `<engine>/` 分桶，仍不建 `lib/`。
2. **P1 · `runtime/interpreters/fig/`**：24 个文件搬进四个子桶；`registry.ts` 只改 import 路径；测试 import 同批改。
3. **P2 · `host/paint/` 分桶**：先搬 `canvas/`、`docks/`、`hooks/`、`ops/`，`PaintShell` / `PaintChrome` 暂时留根；每搬一组跑 `check:types` + `check`。
4. **P3 · `PaintChrome` 拆分**：`chrome/` 五个文件；`PaintChrome.tsx` 删除。

### 第二段：按职责重构，不按行拆

5. **P4 · `PaintShell` 抽 `usePaintState` + sections**：把 `PaintStageBlock` / `PaintRight` 变成只接自己字段的 section；`usePaintWeightFor` 删除。
6. **P5 · `PaintStage` 按三态拆分**：`ObjectStage` / `EditStage` / `SkeletonStage`，把 55 个 prop 降到每态 15–20 个。
7. **P6 · `fig-part.ts` 按 box / points / topo / weight 拆**：拆完再考虑 `fig-struct.ts` 的 8 个导出是否按 reparent / drag-tip / chain / attrs 分文件。

每一步的验收：

- `pnpm check:types`
- `node tools/check-size.mjs`
- `node tools/check-layers.mjs`
- 相关单测 + 内置浏览器走一遍绘画台三态（对象 / 编辑 / 骨架）
- 涉及画面的，先手动截图确认，再上 hash

---

## 6. 门禁建议

**不放宽 400 / 80 / 8。** 理由：

- 放宽到 600，`PaintShell` 会重新长回 500+，`PaintStage` 的 prop 只会更多。
- 放宽导出到 12，`paint-geom` 会把 `paint-add` 吸回去，但 `fig-part` 这种 god module 不会因此变清楚。
- 真正要加的是**评审口径**，不是门禁数字：

1. 新文件必须在注释里写清“它负责哪一件事”，不能只写“从 X 切出来压行数”。
2. 只做参数转发的 adapter（如 `usePaintWeightFor`）不允许长期存在；要么合并，要么变成真正的领域函数。
3. 文件到 380 行时先做职责评审，不要等 401 行再临时切。
4. 目录文件超过 20 个时，必须按职责分桶；文件名前缀不能替代目录。

如果要把这条落成门禁，最多加一条**软提示**：`check-size` 对 380–400 行、7–8 导出的文件打印 warning，不 fail。不要用 AST 去判断“这个文件是不是胶水”，那种规则会误杀纯函数。

---

## 7. 总体评价

好的部分：

- 算法层已经在 `runtime/interpreters`，纯函数、测试多、依赖方向清楚。
- 400 / 80 / 8 三条门禁是有效的，当前没有超线。
- 绘画台的功能拆分有明确语义（canvas / docks / hooks / ops），只是目录没跟上。
- `fig.ts` 作为门面、`fig-frames` / `fig-skin` / `fig-shape` 作为高扇入核心，层次是成立的。

需要改的部分：

- **按行拆分产生的胶水文件**：`usePaintWeightFor`、`PaintStageBlock`、`PaintRight` 的大段 prop 转发。
- **页面壳超载**：`PaintShell` 400 行、`PaintChrome` 400 行；不是文件太大，是页面状态和 UI 块没有分层。
- **平铺目录**：`host/paint` 74 个文件、`runtime/interpreters` 26 个文件，已经超过“一眼能找到”的规模。
- **god module**：`fig-part.ts` 399 行、11 个内部依赖，继续按行切只会产生更多卫星文件。

最终建议一句话：**保留 400 行门禁，先给 `fig/` 和 `paint/` 分文件夹；然后把 `fig-part`、`PaintShell`、`PaintChrome` 按职责拆，不再按行拆。**
