# draw 的归点笔刷：数据、写入口与叠加层（2026-12-13）

> 目的：用户已明确「有点几何的刷点必须做，且要把 draw 的笔刷显示机制研究透」。
> 这份不是转述，逐条对到 draw 源码与实机截图；最后给 `animation-pipeline` 的落点。
> 截图：`docs/shots/draw/2026-12-13-draw-weight-brush.png`（实机激活笔刷、悬停一个点）。

## 0. 一句话结论

draw 的归点不是「给实例设一个权重数」，而是**一张逐点权重表**：
`shape.binds` 是关系（能受哪些骨影响），`shape.wts[i]` 是结果（这个点由哪几根骨、各几成），
`bone.wtR` 是范围归点的半径。渲染只读这张表；笔刷、范围应用、重置权重都只是写这张表。

显示上，它把「关系 / 权重 / 笔刷落点」画成四层，且**显示集合 = 写入集合**：
- 骨架线：非当前骨压到 12% 透明，父末端虚线与绑定虚线全部不画；
- 骨缓冲区：一条半透明胶囊光晕 + 两端虚线圆；
- 点状态：无权重红叉、单骨实心彩点、多骨深色点 + 主骨外圈 + 骨数；
- 笔刷：这一笔会改到的点加琥珀空心圈、hover 点白虚线圈、鼠标处琥珀虚线刷圈。

## 1. 数据模型（唯一事实）

`apps/paint/src/rig/weights.js`：

| 字段 | 语义 | 关键行为 |
|---|---|---|
| `shape.binds: string[]` | 这个实例能受哪些骨影响，对称多对多 | `bindShape` 只追加关系；如果还没有 `wts`，立刻铺全刚体基线 |
| `shape.wts: ({bone,w}[] \| null)[]` | 逐点权重，与 `shape.points` 同长；`null` = 该点无权重 | `normalizeWeights` 去零、同骨合并、按和归一；全空 → `null` |
| `bone.wtR: number` | 范围归点的半径，0 = 不参与范围归点 | 范围应用按到骨段的距离做 smoothstep |
| `shape.points` | 静息点集 | 权重与点索引一一对应 |

三条容易写错的约束：

1. **绑定不改外观**。`bindShape` 只写 `binds`；首次写权重时 `rigidWeightsOf` 给每点 `binds` 等权（1/N），单骨就是 1。
2. **解绑必须同步摘权重**。`unbindShape` 从 `binds` 摘骨，同时把 `wts` 里该骨摘掉并重新归一；一个点都不剩就置 `null`，整表全空就删 `wts`。
3. **空刷不留撤销步**。`applyOne` 比较改前 / 改后 JSON，权重没变就不算改动；一笔没改到任何点，`weightDown` 会 `popUndo()` 并报 `brushReason()`。

## 2. 笔刷交互

状态在 `apps/paint/src/doc/state.js`：
`weightBrush`、`weightMethod`（range/manual）、`weightMode`（add/remove）、`weightKind`（normal/zero）、
`weightBrushR`（默认 0.09）、`weightShape`、`weightSel`、`weightHover`、`showBoneBuffer`、`showPreOutline`。

`apps/paint/src/interact/skeletonDrag.js` 的 `weightDown`：
- 只在 `edit + bone` 下工作；必须先选一根骨。
- 只在 `weightWritableShapes([bone])` 里找 shape：可见层、在当前编辑空间、有点集、且与该骨有关系。
- 命中半径 `weightBrushR`；找最近的可写 shape；`pushUndo()` 后 `brushApply`。
- 一笔没改到任何点：`popUndo()` + `brushReason()`；有改动才 `markDirty()`、设 `weightSel` / `weightHover`、`setPointerCapture`。

`brushApply` → `brushIndicesAt`（`weights.js:451`）：
- 半径内点全部命中；
- 一个都没命中时，吸附半径 `2R` 内最近的一个点（避免「明明点在点上却刷不进去」）；
- `add/only` 要求该骨已在 `binds` 内，否则返回「先在对象态把骨和实例绑定，再刷权重」。

连续拖动由 `pointerMove.js` 的 `dragWeights`：沿路径重复 `brushApply`，把新索引并入 `weightSel`，更新 `weightHover`，`markDirty()`。

`weightOp()`：`remove` / `zero` 都走移除；`add` 走添加；按住 Alt 临时移除。

`brushReason()` 会区分三种空刷：范围内没有几何顶点、骨不在关系里、这些点权重本来就是这样。

坞（`docs/refs/draw-ui.md:79`）：
`归点笔刷` 面板 = `添加影响 / 移除影响（Alt）`、`正常 / 0 权`、`笔刷大小 0.02–0.4`。
`骨架结构` 面板另有 `归点方法 范围/手动`、`影响半径`、`显示缓冲区`、`应用 / 重置权重`。

## 3. 渲染叠加层（重点）

`apps/paint/src/view/render.js:1236-1335` 的 `drawWeightOverlay()`，顺序固定：

1. **只在 `edit + bone` 或 `skeleton + pose` 工作**；骨架隐藏则整体跳过。
2. `showBoneBuffer` → `drawBoneBuffer`（`:1157`）：
   - 对 `bufferBoneIds()` 每根骨，沿骨段画半径 `R` 的圆头粗线做光晕：`rgba(255,206,110,.05)`，线宽 `2r`；
   - 两端各画虚线圆：`rgba(255,206,110,.34)`，线宽 1.2，dash `[4,5]`；
   - `r = max(4, R * scale)`；`R = bone.wtR`，0 不画。
3. `showPreOutline` → `drawPreOutlines`（`:1188`）：
   - 只对「可见层 + 在编辑空间 + 有纯点绑定」的 shape；
   - 用 `instVisualPoint` 的**静止姿态**点环画虚线，`rgba(160,190,220,.38)`，lineWidth 1，dash `[3,4]`；
   - 有面就闭合。用途是让裂缝 / 不跟随便于发现。
4. **骨架态只做到这里就返回**，不在画布叠点状态。
5. 计算 `displayBones`：显式选中的骨；没有就回落到 `bufferBoneIds()`。
6. `wtBoneId`：当前骨；如果没选且只有一根显示骨，就用它。
7. `wtWritable = weightWritableShapes([wtBoneId])`：**显示集合 = 写入集合**，不在集合里的 shape 一个点都不画。
8. 每个可写 shape 的点：
   - `off`：红叉，`rgba(255,110,100,.95)`，半径 4.5，线宽 2；
   - `one`：实心点，半径 3.4，填 `boneColorAt(bone)`，白描边 `rgba(245,248,252,.92)`，线宽 1.4；
   - `multi`：点本体半径 `2.0 + 1.4 * 最大权重`，深色填充 `rgba(20,24,32,.35)`，外圈用主导骨颜色；点右侧 `+5,-4` 写骨数，`9px system-ui`，`#eef3f9`；
   - 笔刷预览：这一笔会改到的点加琥珀空心圈，半径 6，`rgba(255,206,110,.9)`，线宽 1.2；
   - 当前 hover 点：白色虚线圆，半径 8，`#eef3f9`，线宽 1.2，dash `[2,3]`。
9. **只有真正拿着笔刷才画刷圈**：`painting && state.mouse`，屏幕半径 `max(6, weightBrushR * scale)`，dash `[4,3]`，`rgba(255,206,110,.85)`，线宽 1.2。
10. 调色板 `BONE_PALETTE`（`:1146`）：`#f6c177 / #7ec8e3 / #c3a6ff / #8fe3a2 / #ff9f9f / #ffd97a / #9fb8ff`，按骨在 `skeleton.bones` 的顺序取色。

骨架线本身在 `:730-850`：
- `brushView = edit + bone + weightBrush`；
- 非选中骨 `ctx.globalAlpha = 0.12`；
- `brushView` 时**不画**父子连接虚线与绑定虚线，避免抢刷点视线；
- 选中骨 `#ffce6e`，普通骨 `#f08a5d`，绑定 halo 橙 `rgba(242,160,123,...)`，绑定拾取青 `#7ec8e3`。

## 4. 实机截图核对

`docs/shots/draw/2026-12-13-draw-weight-brush.png`：

- 顶栏：`编辑中 · 骨架 · 点 线 面 · 骨架 · 归点笔刷`，笔刷按钮高亮；
- 右侧 `笔刷属性` 坞：`添加影响 / 移除影响 Alt`、`正常 / 0 权`、`笔刷大小 .09`；
- 画布：选中骨保持橙色，其余骨几乎不可见；形状四角是单骨实心点；鼠标处琥珀虚线圆；
- 右下 help 条：「归点笔刷（添加影响）：把点刷给当前骨；按住 Alt 临时移除当前骨」。

## 5. 与我们现在的差距

当前 `animation-pipeline`：
- `Part` 只有单 `bone`，没有 `binds` / `wts`；`Part.bone` 的语义是「全部顶点权重 1 绑这一根骨」。
- `fig-frames.ts` 的 `cornersOf` 把整份点集按**一个帧**做刚体变换，不能逐点混合。
- `paint-policy.ts` 有 `weight` 动作，但没有 weight 坞、没有笔刷、没有叠加层。

要做逐点权重，不能只加一个画笔 UI：**变换链必须先支持多骨混合**，否则刷完权重画面不会动。

## 6. 落点设计（按依赖）

### 6.1 契约

给 `Part` 加两项，保持 `bone` 作为「坐标基准帧 + 单骨退化」：

- `binds?: string[]`：这个部件的点集能受哪些骨影响；与 draw 同义。
- `wts?: (Array<{ bone: string; w: number }> | null)[]`：与 `paint.points` 同长；`null` = 该点静止。
- 校验：`wts` 必须有显式 `points` 且长度相等；权重骨必须在 `bones` 内、必须在 `binds` 内、权重为正、每点之和 ≈ 1。
- `part.bone` 仍是**基准帧**：点集写在这个骨的静息局部坐标里。没有 `bone` 时基准是世界原点。

这样做的好处：现有 `bone` 数据一条不用迁；单骨就是 `wts` 全 1 的退化；多骨时才需要逐点混合。

### 6.2 变换

新增 `runtime/interpreters/fig-skin.ts`（引擎私有，不抽公共层）：

1. 取静息帧 `rest = framesOf(proto, undefined)` 与当前帧 `now = framesOf(proto, pose)`。
2. 把点 `p` 先按 `part.rot` 绕 box 中心转，再乘 `unit`，再按 `part.bone` 的静息帧落到静息世界 `p0`。
3. 对每个权重 `{bone,w}`：`q = rigidAt(p0, rest[bone], now[bone])`，按 `w` 加权求和。
4. 无权重（`null`）的点保持 `p0`——这就是 draw 的「静止」。
5. 有 `tension` 时，**先蒙皮再平滑**：把蒙皮后的点集交给同一套 `smoothMesh`，只影响这一帧。

`drawFig` 对几何实例改为：用蒙皮后的点直接 `raster.mesh`（实例局部坐标），不再套单骨 `translate/rotate/scale`；
`path / text / media` 仍走原来的单帧变换。`lineWidth` 乘 `unit`，等价于原来在 `scale(unit)` 下画。

`partBoxesOf` **必须**吃同一份蒙皮点；否则「画在这里、选中框在那里」。`paint-snap` 也改成同一入口。

### 6.3 写入口

`PartEdit` 加 `weights`：
`{ k:'weights'; part; wts; binds }`，整表替换；`fig-part.ts` 负责校验与归一。
新建 / 绑定时不自动写 `wts`（保持现有行为与快照），第一次刷权重时 UI 用
`rigidWeightsOf` 的同一规则铺全刚体基线。

### 6.4 渲染叠加层

在 `host/paint` 下单独放 `paint-weight.ts`（不塞进已经 399 行的 `PaintCanvas`）：

- `weightPointsOf(proto, pose, bone)`：返回可写 shape 的点、屏幕坐标、状态、权重；
- `drawWeightOverlay(ctx, ...)`：按 §3 的顺序画点状态、预览圈、hover 圈、刷圈；
- `drawBoneBuffer` / `drawPreOutlines` 同文件；
- `PaintCanvas` 只在 `boneEdit && weightBrush` 时调用它，并把 `weightHover` / `weightSel` 传进去；
- 笔刷按下 / 移动 / 抬起走一个 `usePaintWeight` hook，产出一整张 `wts`，抬手一次 `weights` 编辑落盘。

### 6.5 状态策略

`paint-policy` 的 `weight` 条件要从「`selectedBoneBound`」改为：
`edit-bone` + 选中一根骨 + 该骨在至少一个可见几何实例的 `binds` 里 + 当前没有编辑事务未提交。
按钮 / 坞 / 笔刷 / 骨架压暗全部读同一个 `weight.enabled`，不再散落判断。

## 7. 建议顺序

1. **先落 §6.1 + §6.2 + 单测**：schema、蒙皮变换、`drawFig` / `partBoxes` 同源。这一步做完，手工改 `proto.json` 写 `wts` 就能看到多骨变形，先验证语义。
2. **再落 §6.4 的只读叠加层**：先只画点状态 / 缓冲区 / 前置轮廓，不接笔刷；用实机截图对齐颜色和半径。
3. **最后接笔刷写入 + weight 坞**：按下 / 拖动 / 抬起，空刷不留撤销步，显示集合 = 写入集合。
4. 每步都跑 `npm run check`；UI 步骤先用 Playwright 开 draw 对照截图，再改代码（用户立的规矩）。
