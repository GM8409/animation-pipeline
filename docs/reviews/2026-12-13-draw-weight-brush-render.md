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

## 8. 实机复核：`ds鲸鱼娘 副本3 测试骨架`（2026-12-13）

截图：

- `docs/shots/draw/2026-12-13-draw-whale3-weight-hover.png`：选中 `b39`、编辑·骨架、归点笔刷开启；尾巴 53 个点全部显示，16 个单骨实心点、37 个多骨点带骨数，鼠标处有琥珀虚线刷圈。
- `docs/shots/draw/2026-12-13-draw-whale3-weight-off.png`：在“移除影响（Alt）”下刷过点 2、3，点变红叉；`weightSel=[2,3]`；刷完 `偏好/取消` 里的取消仍是 disabled。
- `docs/shots/draw/2026-12-13-draw-whale3-open.png`：打开工程时的整体状态。

实测对象：尾巴外框 `smx3c0lkx355`，53 点，`binds=[b44,b43,b42,b41,b40,b39]`，刷前 `summary={total:53, one:16, multi:37, off:0}`。选 `b39` 后，笔刷只显示这条链上可写的点；其他层/其他骨的实例不进入显示集合。

### 8.1 必须知道的六个状态

| 状态 | 取值 | 谁读它 | 关键事实 |
|---|---|---|---|
| 模式 | `object / edit / skeleton`，子态 `bone / verts` | 全部 UI | 笔刷只在 `edit + bone` 存在；离开编辑态强制清 `weightBrush` |
| 选骨 | 0 / 1 / 多根 | `weightToolView`、显示过滤、骨架压暗 | 单根骨才能开笔刷；多选走“批量应用范围权重”，不是笔刷 |
| 笔刷开关 | `weightBrush` | 叠加层、指针策略 | 开笔刷时 `poseActive()` 为 false，**始终按静息帧显示**，姿态变形只在骨架·姿态里看 |
| 归点方法 | `range / manual` | 权重坞 | `manual` 不是驻留态：点“手动”= 进笔刷；退出笔刷立刻回 `range` |
| 作用方式 | `add / remove` × `normal / zero` × Alt | `brushApply` | `zero` 等价于摘掉该骨；Alt 强制 `remove`；`add` 要求该骨已在 `binds` |
| 点结果 | `off / one / multi` | 渲染 | 只由 `wts[i]` 推导；`off` 红叉、`one` 实心彩点、`multi` 深色点+主骨外圈+骨数 |

### 8.2 显示集合与可写集合并不完全同源

- `weightToolView().enabled` 用 `weightTargetsOfBone(bone)`：只看 `binds / wts / bind.bone` 关系，**不管层是否可见、是否在当前编辑空间**。
- 画布真正显示和写入用 `weightWritableShapes([bone])`：可见层 + `shapeInSpace` + 非 paint + 有点集 + `shapeTakesBone`。
- 所以 draw 存在“按钮能开、画布一个点没有”的合法状态。我们复刻时保留“按钮的守卫”和“画布的过滤”分开，但两者必须由同一个选择器族派生，不能各写一份 if。

### 8.3 点状态是结果，不是编辑历史

`pointStateOf` 只看最终表：`null/[]` → `off`，1 根 → `one`，≥2 根 → `multi`。没有“自动/手动/不跟随”的持久状态。范围应用、笔刷、重置都只是写同一张 `wts`，所以：

- 刷完一个点多骨混合，它立刻显示 `multi`，不会因为“刚才是用笔刷加的”而多一个状态；
- 撤销回单骨，它立刻回 `one`；
- 解绑最后一根骨，点回 `off`。

### 8.4 首次绑定必须铺 1/N 基线

`bindShape` 首次建立关系时，如果还没有 `wts`，会立刻 `rigidWeightsOf` 给该实例每个点按 `binds` **等权 1/N** 铺满；不是“全给主骨”。单骨时 N=1，表现与全权重 1 相同；多骨时第一个点就是多骨混合，颜色和骨数立刻出现。

`animation-pipeline` 当前 `bindPartOf` 只写 `binds`，没有铺 `wts`；单骨无 `wts` 靠“退化全 1”还能对上，多骨会被 schema 拒绝或首刷前没有基线。这里要补：**绑定时按同一规则铺基线**，不要等 UI 第一次刷。

### 8.5 draw 的“取消”不刷新，是 UI 同步缺口，不要照抄

实测刷掉两个点后：

- `editSessionChanged()` 本应为 true（`boneDraft` 的 `manuals` 已包含 `wts`）；
- 但 `weightDown / dragWeights` 只调 `markDirty()` + `syncSkeletonUI()`，**没有 `syncTools()`**；
- 于是 `#editCancel` 仍是 disabled，状态显示“未保存”，用户想“取消”却点不了。

磁盘没有被改：`markDirty()` 在 `edit` 态不触发自动保存；重开工程后点 2 仍是 `one`，summary 仍是 `16 one / 37 multi / 0 off`。正确回滚是撤销，或重开工程。

我们的实现要修掉这个缺口：**笔刷一改动，`编辑·骨架` 的完成/取消必须立刻变可用**；取消要把 `wts` 一起回滚到进编辑时的基线（`boneDraft` 已经包含 `manuals`，所以数据层具备条件，缺的是按钮同步）。这条作为对 draw 的明确改进，不是“照搬”。

### 8.6 笔刷预览是几何预览，不是“必改预览”

`drawWeightOverlay` 先用 `brushIndicesAt` 按半径找点画琥珀空心圈，再按当前 `add/remove` 判断落点。预览圈只代表“半径覆盖到”，不代表这一笔一定会改权重：例如 `add` 到一根已经权重 1 的骨，圈会亮，但 `applyOne` 比较后无变化，不会留下撤销步。这个差异要保留，否则预览会闪烁；空刷仍然 `popUndo()`。

### 8.7 缓冲区 / 前置轮廓是独立开关

- `showBoneBuffer` → 沿每根当前骨画 `wtR` 半径的胶囊光晕 + 两端虚线圆；只画骨架态/编辑骨架，骨架隐藏就跳过。
- `showPreOutline` → 给“纯点绑定”的实例画静止点环虚线。
- 这两个开关不影响权重，也不属于笔刷；`edit+bone` 时即使笔刷关着，只要开关开着就画。骨架态（`skeleton + pose`）只画缓冲/轮廓，不画点状态。

### 8.8 对 `animation-pipeline` 的落点修正

1. `bindPartOf`：写 `binds` 的同时按 `rigidWeightsOf` 铺 `wts`；单骨也写（或显式保留退化，但多骨必须有基线）。
2. `paint-policy.weight`：改成“`edit-bone` + 单选一根骨 + `weightTargetsOfBone` 非空”；`weightWritableShapes` 另做画布过滤。
3. 新增 `bone.wtR` 与范围应用；`weightMethod` 只在 UI 层存在，`manual` 不落 schema。
4. `paint-weight.ts` 画点/缓冲/轮廓/预览；`PaintCanvas` 只在 `boneEdit && weightBrush` 调点层。
5. 权重写入走 `weights` 编辑 + `boneDraft` 同域；抬手 `markDirty` 时同步 `syncTools`，保证取消可用；取消回滚到进编辑基线。
6. 显示集合、写入集合、按钮守卫全部从同一组选择器派生，不在各处重复 `visible/shapeInSpace/binds` 判断。

### 8.9 落地结果（2026-12-13）

- `bindPartOf` 换基准骨时同时铺 `wts` 全刚体基线；解绑仍清掉 `binds / wts`。
- `bone.wtR` 进 schema、`BoneEdit`、`BoneNode` / `figTree`；权重坞的「影响半径」按原型世界单位写，范围应用走一次 `weightsAll` 编辑。
- `runtime/interpreters/fig-weight.ts` 出 `weightViewOf / applyWeightRow / brushIndicesAt / rangePatchesOf`；`runtime/weights.ts` 对非 fig 返回空视图。
- `usePaintWeight` 的笔刷大小是「相对素材长边的比例」，落点换算到世界单位；draw 的 `0.02–0.4` 在长骨素材上直接当世界单位会小到刷不到点，这里明确换了量纲。
- `PaintCanvas` 按下优先归点笔刷；拖动只改临时表；抬手一次 `weights` 提交。点状态、骨缓冲、前置轮廓、刷圈在 `paint-weight-overlay.ts`。
- 实测 `projects/bones` 的 `upper`（32 点）：移除刷掉 10 点后 summary 从「单 32 / 空 0」变「单 22 / 空 10」；「取消」立刻可用；取消 / 关闭浏览器后 `proto.json` 未变。截图 `docs/shots/2026-12-13-paint-weight-brush.png`、`...-paint-weight-off.png`、`...-paint-weight-stroke.png`。
- 与 draw 的有意差异：draw 刷完权重后取消按钮不刷新（`markDirty` 没 `syncTools`），这里由草稿 `dirty` 直接驱动完成 / 取消，不会出现“改了但取消点不了”。

### 8.10 归点范围收口（2026-12-13 追加）

- draw 的 `skWeightSect`（`web/index.html`）整块属于 `rig` 坞：`skWMethodRange/Brush`、`skWRadius`、`skWBuf`、`skWRangeCount`、`skWApplyBtn`、`skWeightResetBtn` 全在 `edit+bone` 出现；`skeleton+pose` 的面板没有归点参数，只有显示开关。上一轮把半径塞进姿态坞是误读，已撤。
- 两个归一入口：「半径内 N 点」= `rangeCountOf`（`rig/weights.js`，对 `boundShapesOf(boneId)` 逐点 `rangeWeightAt > 0` 计数）；「重置权重」= `resetWeightsRigid`（`interact/skeletonDrag.js:184-225`），语义是整个骨架打回全刚体——所有骨 `wtR = 0`、有 binds 的部件按 `rigidWeightsOf` 铺 1/N、无 binds 删 `wts`，不是只重置当前骨。
- 落地：`rangeCountOf / hasResettableWeights` 进 `fig-weight.ts`，`setWeightsOf / resetWeightsOf` 独立到 `fig-weight-edit.ts`；`weightsReset` 走草稿编辑，取消能回滚。
