# draw 的渲染与 mesh 调查（2026-12-12）

> 目的：在动手补"加部件 / 上色 / 网格"之前，先把 draw（`E:\github\anim` 的 `apps/paint`）
> 的渲染链路、mesh 数据、颜色规则查清，再决定从哪开始。
> 依据全部来自源码行号；不是文档转述。

## 0. 一句话结论

draw 的画面不是"盒子 + 纯色"：**几何实例**是**点集 → 面（可带洞）→ 逐面 evenodd 填充/描边**的 mesh 渲染器；
**程序化图形/实例**是另一支，结构在代码里，**没有点集**，落到实例上就是"无点刚体"（能选中、能移动、画不出东西），不参与 mesh。
网格与坐标轴是**视口装饰**（不进文档），颜色是**调色板 token 在渲染时解析**；
**圆角与平滑是两件事**：编辑期圆角往 `points` 里插点（改数据），实例态平滑只在渲染时生效（不改数据）。
我们现在的 `Part = box + paint` 只在"几何实例"这一支上窄了；`box` 本身不能一刀切删掉——`arch-1.6` H2.2 按画法分权威。

## 0.1 三个口径（2026-12-12 用户三点，已核到原文）

### ① 几何实例 ≠ 程序化图形/实例；mesh 只属于前者

- draw 的 `doc/normalize.js:15-16` 把非 `geo` / `paint` 的旧类型降级，注释原话就是**"无点刚体：认得出、能选中移动、画不出东西"**；`:24-37` 把 `points` / `faces` 置空。
- 用户原话也在这条链上：`E:\github\anim\docs\arch.md:435`「把 skin 退化为手绘的无点刚体原语……未知类型实例打成无点刚体」；`:464` 的测试名就是 `test_legacy_skin_degrades_to_pointless_body`。
- 绑定形态也分开：`E:\github\anim\legacy\docs\architecture-audit.md:264-270` 的表里，**无点集实例走实例级刚性挂骨 `sh.bind = { bone }`**；有 `points` 的 `geo` 才走 `sh.binds` / `sh.wts`（点级）。
- `docs/archs/arch-1.5.md:10-15`：几何实例的结构是**工程数据**（骨、部件、蒙皮），程序化实例的结构是**代码**；`:21-24` 明确"差别是结构在哪里"。

**结论**：`points / faces / wires / tension` 是**几何实例**的数据模型。程序化实例/图形保持"无点刚体"——只有整体刚体变换，没有点、没有面、没有 mesh，也不做数据迁移。两者不冲突，因为根本不是同一个分支。

### ② `box` 不是第二权威，按画法分

- `docs/archs/arch-1.6.md:161`：**`shape` 带 `path` 时坐标即骨局部，`box` 是派生包围盒；`media` 由 `box` 定位与缩放；`text` 由 `box` 定排版区。** 一刀切会错在 `path` 上。
- `docs/archs/arch-1.6.md:171`（H3）：`card` 的 `w/h` 落在 `part.box`，"尺寸只有这一处"。
- draw 本身**没有存 `box`**：`apps/paint/src/geometry.js:141-144` 的 `instBodyBox` 从 `points` 现算，`points` 为空就返回 `null`；`instPivot`（`:146-151`）也只在没有 `pivot` 时才用这个派生盒。

**结论**：不能全局删 `box`。`shape`（几何）以点集为权威，`box` 退成派生包围盒；`media` / `text` 仍以 `box` 为权威；无点刚体如果要有可选中范围，`box` 就是它唯一的范围。要改的是"`box` 不能和点集同时当几何权威"。

### ③ 圆角（改数据）≠ 平滑（渲染算法）

- `apps/paint/src/shapekit.js:9-13` 原文：圆角（`fillet`）是"角点沿两条邻边内收 d，再用二次贝塞尔把两个内收点连成弧，**采样成折线点**"；"和平滑（`tension`）不同：平滑是把整条折线圆润化，**圆角只处理有边角的角点，属于创建 / 编辑期的补充操作**"。
- `shapekit.js:21-22` 再写死一次："平滑（`tension`）是实例属性面板的**渲染属性**，不放在创建期；创建期只决定点集"。
- `view/render.js:378-386` 里 `tension` 转成 `pct` 后逐帧调用 `fillet` 采样，**只影响这一帧的绘制，不回写 `points`**。

**结论**：编辑模式的圆角是**往数据里插圆角点**，存盘后点集就是那样；实例态的平滑是**渲染期算法**，只在这一帧把折线画圆，不改数据。两者不共用一个字段，也不把"平滑"叫成"圆角"。

## 1. 一帧画什么，按什么顺序

`apps/paint/src/view/render.js:64-109`（`paint()`）：

1. `clearRect` → 以 `#12151b` 填底（`:74-75`）。
2. `state.showGrid` → `drawGrid`（`:77`）。
3. `drawRef`（参考图）→ `drawAxes`（`:78-79`）。
4. `drawLayers`：逐图层、逐实例，按 dim / 图层透明度 / 实例 alpha 画（`:81`，实现 `:215-249`）。
5. 叠加层：创建预览、选择框、对象框、骨架、权重、字段、画笔幽灵（`:92-105`）。

**关键**：网格/轴在实例之前、视口空间里画；实例在**世界坐标**里画，靠 `screen()` 变换到屏幕。

## 2. 网格与坐标轴（视口装饰，不落盘）

- `drawGrid`（`render.js:156-176`）：两档世界步长 `0.02 / 0.1`，乘 `state.scale` 得像素；**小于 9px 的档直接跳过**（防止密成一片）；起点按 `state.cx % step`、`state.cy % step` 对齐；颜色 `rgba(255,255,255,.045)` / `.10`；线宽 1，坐标 `Math.round(x)+.5` 取半像素。
- `drawAxes`（`:178-203`）：`state.showRef` 控制；原点 `screen([0,0])`，x 轴 `rgba(226,100,77,.38)`（红），y 轴 `rgba(80,160,220,.38)`（蓝），两端各延伸 `max(W,H)*1.5`；原点画 2.2px 红点。
- 开关：`state.showRef/showGrid` 默认 true（`doc/state.js:91-96`），"视图"坞里四个勾选框（`ui/dockBindings.js:316-322`，HTML `web/index.html:704-707`：其他图层 / 坐标轴 / 网格 / 实色预览）。
- 适配：`setViewBox` 带 `pad=0.22`（`view.js:132-141`），即四周留 22%。

## 3. 实例的几何：points + faces + wires

这一节只讲**几何实例**（draw 的 `kind:'geo'`）。程序化图形/实例没有这套字段：它们是"无点刚体"，结构在代码里，只有整体刚体变换（见 §0.1 ①）。

一个 geo 实例的字段（`doc/factory.js:87-112` 造出来，`doc/normalize.js:64-116` 加载期补默认/清洗）：

| 字段 | 含义 |
|---|---|
| `points: [[x,y], …]` | 实例局部坐标的点集；圆角/平滑都在渲染时从它派生 |
| `faces: [{ loop:[点索引…], holes:[[点索引…]…] }]` | **面 = 外环 + 若干洞环**；索引指向 `points` |
| `wires: [[a,b], …]` | 不闭合的线（只有线、没有面时用） |
| `tension` | 平滑/圆角强度（0–1.6；UI 0–50% 线性映射） |
| `fill` / `line` / `lw` / `alpha` / `rot` | 填充 token、描边 token、线宽（世界单位，默认 0.005）、实例透明度、自转 |

规则：
- 闭合且 ≥3 点 → 自动生成**一个**面：`loop = 全部索引`，`holes: []`（`factory.js:97-99`）。
- 不闭合 → `faces: []`、`wires` 连相邻点、`fill: null`（`:106-110`）。
- 加载期清洗（`normalize.js:76-114`）：环里越界/重复索引丢弃，环不足 3 点整个面丢弃；wire 去重；`tension` 缺省 0、`lw` 缺省 0.005、`fill` 缺省 `navy`、`line` 缺省 `ink`。

## 4. mesh 是怎么"加"出来的

### 4.1 新建矩形（拖框）

`create.js:365-391`：
1. 拖出包围框 `r.a/r.b`；宽或高 < 0.004 世界单位 → 当作误触、不创建（`:375`）。
2. `SH.build('rect', opts, r, null)`（`shapekit.js:276-301`）：
   - `rectPts` 四个角点（`shapekit.js:106-112`）；
   - 创建选项 `fillet`（0–50%，默认 0）> 0 时调 `fillet(...)` 把每个角**内收 + 二次圆弧采样成折线点**（`:135-216`），采样数 `segs`（默认 4）；
   - 返回 `{points, closed:true, tension:0}`。
3. `addShapeRecord(points, '矩形', tension, {closed})`（`create.js:63-84`）：
   - 样式取 `shapeStyle()`（当前/最后一个 geo 实例的 fill/line/lw，`doc/mesh.js:284-297`）；
   - `makeShapeRecord` 生成 `points + 一个 face`；
   - 自动命名 `nextName('矩形')` → 「矩形 1」「矩形 2」…（`create.js:50-61`）；
   - 推入当前图层、选中新实例、进入撤销栈。

圆形/多边形走同一条 `build → addShapeRecord`，只是点集生成方式不同（圆按顶点数在内接椭圆上取点，`shapekit.js:115-127`）；自由手绘是 `strokes`，不进 mesh（`factory.js:69-79`）。

### 4.2 已有 mesh 的修改

拓扑写操作集中在 `doc/topo.js`：加面（`sh.faces = faces.concat([{loop, holes:[]}])`，`:692`）、合并面（`:405`）、删面/删环、挖洞、按索引重排等；所有操作只改**索引环**，点集由 `doc/remap.js` 维护。`doc/mesh.js` 是纯读层（文件头明确"不许长出写操作"），渲染每帧调它的 `edgesOf/wireChainsOf/sharedVertsOf` 等。

### 4.3 渲染一个 mesh

`render.js:410-479`（`drawMeshBody`）：
- 对每个 `face`：`ringPoints` 取外环 → 若 `tension > 0`，用 `fillet(pts, closed, pct, 8, skip)` 做**渲染期平滑**（`:378-386`）；这次采样只用于当前帧的路径，**不回写 `points`**。`skip` 是**共享顶点**（被两个以上环引用），这些角保持尖角，否则相邻面各按自己的邻边内收会撕开一条缝（`:348-370`）。
- `ctx.beginPath` 描外环 + 所有洞环 → `fill('evenodd')`（`:427-435`）。**洞靠 evenodd 挖出来**，不是先画大面再盖底色。
- 有 `line` 才描边，宽度 `max(0.6, lw * scale)`（`:436-444`）；`fill` 和 `line` 都没有时画 1px 蓝灰轮廓（编辑可见性）。
- 未闭合的 `wires` 单独描，`tension>0` 时按链做 `fillet` 平滑（`:446-475`）。
- 实例自转 `withRot`：绕 `instPivot` 在屏幕空间转（`:489-500`）；透明度 = `dim × 图层 opacity × 实例 alpha`。

## 5. 颜色与"实色/压暗"

- 调色板：工程自带 `palette`（默认 `ink #1c2431`、`navy #2f4d6e`、`blue #7fb6e0`…，`core.js:63-74`）；`colorOf(token)` 先查调色板再当字面量（`:111-116`）。
- 颜色解析：`#rgb/#rrggbb/rgb()/rgba()/transparent` 统一在 `view/color.js:21-53`；`withAlpha` 负责 alpha 输出（`:56-62`）。
- 属性面板的 fill 有 **token 下拉 + 颜色 + 透明度**三件套，line 有开关/颜色/线宽，`tension` 滑杆 0–50%（`inspector.js:123-136`）。
- `solidView`（默认 false，`doc/state.js:97`）：打开后所有实例按原色满不透明画；关闭时非当前图层/非骨架绑定的实例按 `dim` 压暗（`drawLayers:215-249`）。"其他图层"勾选框控制是否画非当前图层（`:229`）。

## 6. 我们现在的实现（对照）

| 层 | draw | 我们 |
|---|---|---|
| 画布底 | `#12151b` | `#0b0b0f`（`PaintCanvas.tsx:70`） |
| 网格 | 两档世界步长 + 半像素 + 两档 alpha | **没有** |
| 坐标轴 | 红 x / 蓝 y / 原点 | **没有** |
| 几何 | 几何实例：points + faces(+holes) + wires + tension；程序化实例：无点刚体（代码画，只有整体变换） | `Part.box` 轴对齐矩形 + `paint.path` 可选（`contract/schema/fig.ts`）；没有"程序化部件"这一支 |
| 圆角 | 编辑期 fillet：把圆角点写进 `points`（改数据） | `paint.radius` 交给 canvas `roundRect`（真圆弧，单一半径，且是渲染期，不是数据） |
| 平滑 | 实例态 `tension`：渲染期把折线画圆，不回写点 | **没有** |
| 填充 | 每个面 evenodd，支持洞 | 一个矩形 fill / 一条 path fill（`raster2d.ts`） |
| 描边 | 每面/线可描，宽度世界单位×scale，最小 .6px | rect **不支持描边**；只有 path 能描（`raster2d.ts:28-39`） |
| 颜色 | 调色板 token + 字面量，alpha 分层相乘 | 字面量颜色；**工程没有 palette 字段** |
| 压暗/实色 | dim + layerOpacity + alpha + solidView | 只有实例 alpha（`Raster.alpha`），没有图层/实色概念 |
| 测量 | 点集世界包围盒 | 部件盒经骨链后的并集（`measureFig`），对矩形是等价的 |

## 7. 差距的本质：几何实例缺的是"点/面"，不是"多几个色"

我们的 `Part` 是 **box + paint**（`arch-1.6` H2.2 第 161 行按画法分权威：`shape` 带 `path` 时 box 是派生盒；`media`/`text` 由 box 定位），
draw 的**几何实例**是 **points + faces**。这决定了：

- 没有点/边/面，就没有"编辑态"可编辑的对象（F11 第 4 步只能空着）；
- 没有面/洞，就画不出真正的中空形状、组合形状；
- 圆角只能是一个 canvas `roundRect` 半径，和 draw 的"编辑期把圆角点写进点集"不是一回事；平滑也没有落点；
- 没有调色板，`fill: 'navy'` 这种素材数据就没法表达（现在只能存字面量）。

**但这条只对几何实例成立**。程序化实例/图形没有点集，升级 mesh 对它没有意义，也不该被卷进来——它的"无点刚体"就是最终形态，不是待补的坑。

**好消息**：单骨刚体不需要蒙皮——几何实例的点集按骨帧做一次刚体变换，`measure` 就是变换后点集的包围盒，成本与现在的盒变换同阶。也就是说，**几何实例升级到 mesh 不会破坏 `arch-1.6` H1-3 的"刚体挂骨"取舍**，只是把"盒"换成"点集"；`box` 则按画法退成派生盒或继续当 `media`/`text` 的权威。

## 8. 三条路线与建议起点

**路线 A：只补视口与外观（不动契约）**
- 背景色、双档网格、坐标轴、适配 padding、实例/图层压暗与"实色预览"、rect 描边。
- 成本低、当天可见；但画面仍是矩形，点/边/面依旧没有数据模型。

**路线 B：把几何实例的 `paint.shape` 升级为 mesh（主线，但只覆盖几何实例）**
- 契约：几何实例加 `points + faces(+holes) + wires + tension`；`box` 退成派生包围盒（`media`/`text` 仍以 `box` 为权威）。
- 运行时：`measureFig` 对几何实例按点集算；`drawFig` 按面 evenodd + 描边 + 渲染期平滑；单骨刚体变换逐点应用。
- 数据迁移：现有 `box` 矩形部件 → 4 点 + 一个 face；`radius` 变成"创建/编辑期把圆角点写进 `points`"，不再在渲染期 `roundRect`；`tension` 是新的渲染字段。
- 之后才有"点/边/面"工具与真正的创建工具（矩形/圆/多边形）。
- 代价：改 `arch-1.6` H2.2 与 fig schema、`measure`、编译产物、全部 demo 数据；但这是唯一能对齐 draw 几何的路。
- **不覆盖**：程序化实例/图形保持无点刚体，不迁移、不加 points。

**路线 C：只把 `path` 做厚（fill+stroke+palette）**
- 能把矢量形状画得像，但 `path` 是"死的字符串"，没有点/边/面可选、可拖、可绑权重；等于绕开 mesh 而不是拥有它。

**建议顺序（按依赖，不按观感）**
1. **先定路线 B 的契约**（`points/faces/tension` 与 `box` 的关系），因为颜色、描边、圆角、编辑工具全挂在"面/环"上；路线 A 的视口装饰可以并行，但它不解决几何。
2. 契约落地后，第一批只做 **矩形四点一面** 的最小闭环：创建（拖框）→ 渲染（evenodd + 描边）→ measure → 选中/拖角；圆角先按创建期 fillet 采样，不做 tension 滑杆。
3. 第二批补 **调色板 token**（工程 `palette`）与 fill/line/alpha 面板、网格/坐标轴、压暗/实色。
4. 第三批才是点/边/面编辑、洞、合并/分割（`topo` 那套），以及圆/多边形创建。

## 9. 口径已定 / 还剩什么

**已经定下并落地的：**

- **mesh 只做几何实例**。程序化实例/图形是无点刚体，不进 mesh，不迁移。
- **`box` 不全局删，但有 `points` 时只能当派生缓存**。`assertFig` 现在校验 `box` 必须等于点集包围盒；`media`/`text` 仍以 `box` 为权威；无点刚体只有 `box` 这一层范围。
- **圆角与平滑分开**。圆角是编辑期改数据（插点）；平滑是实例态渲染算法（`tension`，不回写）。`paint.radius` 只保留给"没有 points 的紧凑矩形"，渲染前由 `fig-shape.ts` 展开；有 points 时 schema 直接拒绝 radius。
- **`box` 存一份派生值**，但由 `assertFig` 校验、写路径（改盒/换绑）同时重算点集，不允许漂移。
- **半径迁移**：card / badge / arm 三份项目数据已把 `radius` 展开成点（32/24 点一面）；`initProject` 与拖框新建都直接写四点一面，新数据不再用 `radius`。

**还没做（第 3b-2 步余下）：**

- 连接后的 chord split（draw 在同一面外环上连线会切面）、合并/分割、圆/多边形创建。边/面选择、删除、面内 / 边上加点、连接两点、闭合环减面已接（见 3b-2a / 3b-2b / 3b-2c）。

## 10. 从哪开始（按依赖与可回退排序）

**第 0 步（已完成，不动契约）：视口装饰对齐。**
- 底色 `#12151b`、坐标轴（红 x / 蓝 y / 原点）、`fit` 的 `pad=0.22`，均照 draw。
- 网格：draw 的两档是 `0.02 / 0.1`（5 倍关系），在它的单位制里主格约 44px；我们的原型单位是像素量级，照抄会一格都看不见。所以保留**两档 5 倍 + 9px 跳过 + 世界锚点**，按当前缩放从 1/2/5 阶梯里挑主格，使主格保持四十来像素（实测 3.75 缩放下是 `2 / 10`，draw 的 440 缩放下仍是 `0.02 / 0.1`）。实现在 `host/paint/canvas/backdrop.ts`，单测 `tests/host/backdrop.test.ts`。
- 这些是**视口装饰，不进文档**（`doc/state.js:91-97`），改的是宿主画布，不改 `proto.json`、不改 `measure`、不碰剪辑。截图：`docs/shots/2026-12-12-paint-grid-axes.png`。

**第 1 步（已完成）：几何实例的 `points + faces` 最小闭环。**
- 契约：`ShapePaintShape` 加 `points / faces / wires / tension`；有 points 时 `box` 是派生盒（schema 校验）；`points` 与 `radius`、`path` 互斥。
- 运行时：`runtime/interpreters/fig-shape.ts` 是几何唯一入口——点集（或 box+radius 展开）→ 面（可带洞）→ `tension` 只在渲染期平滑；`measure`/选中框吃同一份点。`raster.mesh` 按 evenodd 填充、有 `stroke` 才描边。
- 宿主：`PaintCanvas` 的「矩形」工具在对象态拖框，抬手落一块**四角四点 + 一个面**；`editPartOf({k:'partAdd'})` 生成并绑到当前骨。改盒/换绑/删骨都会把点集和 `box` 一起换参照系（`fig-part.ts` / `fig-struct.ts`）。
- 数据：card / badge / arm 迁移成显式点集；`media`/`text` 原样；`initProject` 与拖框新建都直接写四点一面。
- 测试：`tests/unit/fig-shape.test.ts`（15 条：点/面/洞/平滑/盒派生/换绑/新建/schema 互斥）；全量 `71 files / 661 tests`（含第 3a 段）。
- 截图：`docs/shots/2026-12-12-paint-mesh-card.png`（迁移后的 card）、`2026-12-12-paint-rect-create.png`（拖框新建 part1，216×144，四角一面）。

**第 3a 步（已完成）：编辑态的点选择 + 拖点。**
- 工具条三态：对象 / 编辑（点）/ 骨架；Tab 对象↔编辑，Esc 骨架→编辑→对象，1 进编辑。
- 编辑态画选中部件的全部显式点；9px 内取最近点，点中选中，拖动只预览，抬手把整份点集一次落盘（`editPartOf({k:'points'})`），`box` 由新点集重算。
- 只收同数量替换；紧凑矩形 / `path` / 带 `rot` 的部件明确拒绝（`rot` 的盒中心同时是 pivot，点一动整块会漂，等 `pivot` 进 schema 再放开）。
- 截图：`docs/shots/2026-12-12-paint-point-drag.png`（`part1` 左上点拖到 (120,70)，其余三点不动，状态栏“已改部件 part1 的 4 个点”）。

**第 3b-1 步（已完成）：双击边加中点 / Delete 删点。**
- `runtime/interpreters/fig-topo.ts`：`shapeEdges`、`insertPointOnEdge`（`pos=a+1`，所有环 / wire 一起后移并插索引）、`deletePoint`（remap 修环、破环面降级 wire）。
- 画布：编辑态双击 8px 内最近的边取两端中点；Delete / Backspace 删选中点；编辑态双击不再触发视图适配。
- 截图：`docs/shots/2026-12-12-paint-point-insert.png`（4→5 点，选中新点）、`2026-12-12-paint-point-delete.png`（删角点后 3 点、面变三角形）。

**第 3b-2a 步（已完成）：边 / 面选择与删除。**

- `fig-topo.ts`：`deleteEdges`（删边消失、点保留；外环引用它的面销毁、剩余边降级 wire；洞环边只解除洞标记）、`deleteFaces`（只删面，边界边留 wire，点不动）。
- 画布：编辑态子态 `点 / 边 / 面`（坞内按钮、键盘 1/2/3）；2 的边命中 8px、面的命中用 even-odd（洞翻回来）；选中的边压黄粗线、面半透明黄填充；Delete 按子态分派。
- 截图：`docs/shots/2026-12-12-paint-face-pick.png`（面选中）、`2026-12-12-paint-edge-pick.png`（边选中）、`2026-12-12-paint-edge-delete.png`（删边后面退成三条 wire、点保留）。

**第 3b-2b 步（已完成）：面内孤立点 + 边上中点 / 自由点。**

- `fig-topo.ts` 加 `addPoint`：只往点表末尾追加孤立点，不挂任何面环 / 洞环 / wire；后续"连接两点"再连线。
- 画布「加点」工具：点态「面内加点」单点落在面内（洞外）→ 孤立点；边态「增加中点 / 自由加点」靠近边单点 → 中点或点击位置。命中分流在 `paint-add.ts`，与选择共用 same even-odd / 8px 边命中。
- 截图：`docs/shots/2026-12-12-paint-add-inside.png`（面内第 5 点）、`...-paint-add-free.png`（上边自由点，6 点）。

**第 3b-2c 步（已完成）：连接两点 + 闭合环减面（洞 / 缺口 / 整圈删面）。**

- `fig-topo.ts` 加 `connectPoints`：两点都合法且之间还没有边（面环 / 洞环 / wire 一并查）就追加一条 wire；`fig-part` / `fig.ts` 分派，坞里「连接两点」需要主点 + Shift 第二点。
- `fig-cut.ts` 照 draw `topo.js:866-1060` 的 `meshCutFaceByLoop`：环边异或面边界求剩余边界、chainRings 成环、面积 + 嵌套深度分外层 / 洞、旧面边不在新面里的降级 wire；横穿边界 / 只在单点相接 / 没圈住任何面都明确拒。
- 画布边选择改为多条：普通点选替换，Shift 加减；选中边围成单一闭环后坞里「删除内面」才可用。
- 连接两点照 draw `edit.js:784-808`：先连 wire，再尝试 `splitFaceByChord`（`topo.js:729-793`）；同一面外环上的两点会把面切成两个，切不动（穿边界 / 穿洞 / 不同面）就只留 wire。
- 截图：`docs/shots/2026-12-12-paint-connect.png`（两个面内孤立点之间 wire）、`...-paint-hole-cut.png`（4 条环边 → 内面挖空，外边 4 点不动）、`...-paint-chord-split.png`（对角连线切成两面，坞“2 个面”）。

**第 3b-2 步余下（未做）：合并 / 分割、圆 / 多边形创建。**
- 这些都要先有 `topo` 的完整索引重排（draw 的 `doc/topo.js` 还有拆边、拆面、溶解、填充、连通、裁面），以及“编辑事务（草稿 → commit/cancel → 合成一步撤销）”；不能靠“一次操作一次落盘”硬拼。

**第 2 步：调色板 token、alpha/压暗/实色预览、fill/line 面板。**
- 这些挂在"面/环"和工程调色板上，等第 1 步的几何稳定后再做，避免面板先长在盒子上、之后又搬一次。

**第 3 步余下（3b）：边 / 面编辑、洞、合并/分割、圆/多边形创建。**
- 依赖第 1 步的点集与拓扑；3a 已经接上“点选择 + 拖点”，3b 才动索引环。

这样排的理由：第 0 步当天可见、零契约风险；第 1 步是几何主线的唯一入口；第 2、3 步都依赖它。若先做第 2 步，颜色会先长在 `box` 上，等第 1 步换点集时还得再搬一遍。
