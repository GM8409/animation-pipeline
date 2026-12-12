# draw 的渲染与 mesh 调查（2026-12-12）

> 目的：在动手补"加部件 / 上色 / 网格"之前，先把 draw（`E:\github\anim` 的 `apps/paint`）
> 的渲染链路、mesh 数据、颜色规则查清，再决定从哪开始。
> 依据全部来自源码行号；不是文档转述。

## 0. 一句话结论

draw 的画面不是"盒子 + 纯色"，而是**点集 → 面（可带洞）→ 逐面 evenodd 填充/描边**的 mesh 渲染器；
网格与坐标轴是**视口装饰**（不进文档），颜色是**调色板 token 在渲染时解析**，圆角是**采样成折线**（不是 canvas 圆角），
"实色/压暗"是**渲染期 alpha 规则**。我们现在的 `Part = box + paint` 是架构刻意简化过的另一套模型，
所以差距首先是**几何表示**，其次才是颜色与视口。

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
- 对每个 `face`：`ringPoints` 取外环 → 若 `tension > 0`，用 `fillet(pts, closed, pct, 8, skip)` 采样成折线（`:378-386`）；`skip` 是**共享顶点**（被两个以上环引用），这些角保持尖角，否则相邻面各按自己的邻边内收会撕开一条缝（`:348-370`）。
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
| 几何 | points + faces(+holes) + wires + tension | `Part.box` 轴对齐矩形 + `paint.path` 可选（`contract/schema/fig.ts`） |
| 圆角 | 创建期 fillet 采样成折线；渲染期 tension 再采样 | `paint.radius` 交给 canvas `roundRect`（真圆弧，单一半径） |
| 填充 | 每个面 evenodd，支持洞 | 一个矩形 fill / 一条 path fill（`raster2d.ts`） |
| 描边 | 每面/线可描，宽度世界单位×scale，最小 .6px | rect **不支持描边**；只有 path 能描（`raster2d.ts:28-39`） |
| 颜色 | 调色板 token + 字面量，alpha 分层相乘 | 字面量颜色；**工程没有 palette 字段** |
| 压暗/实色 | dim + layerOpacity + alpha + solidView | 只有实例 alpha（`Raster.alpha`），没有图层/实色概念 |
| 测量 | 点集世界包围盒 | 部件盒经骨链后的并集（`measureFig`），对矩形是等价的 |

## 7. 差距的本质：不是"多加几个色"，是几何模型

我们的 `Part` 是 **box + paint**（`arch-1.6` H2.2 明确"尺寸只认 `part.box`，没有第二个 w/h"），
draw 的实例是 **points + faces**。这决定了：

- 没有点/边/面，就没有"编辑态"可编辑的对象（F11 第 4 步只能空着）；
- 没有面/洞，就画不出真正的中空形状、组合形状；
- 没有 tension/fillet 采样，圆角只能是一个 canvas `roundRect` 半径，和 draw 的"多段折线圆角"在接缝、洞、共享顶点上都不一样；
- 没有调色板，`fill: 'navy'` 这种素材数据就没法表达（现在只能存字面量）。

**好消息**：单骨刚体不需要蒙皮——mesh 点集按骨帧做一次刚体变换，`measure` 就是变换后点集的包围盒，成本与现在的盒变换同阶。也就是说，**升级到 mesh 不会破坏 `arch-1.6` H1-3 的"刚体挂骨"取舍**，只是把"盒"换成"点集"。

## 8. 三条路线与建议起点

**路线 A：只补视口与外观（不动契约）**
- 背景色、双档网格、坐标轴、适配 padding、实例/图层压暗与"实色预览"、rect 描边。
- 成本低、当天可见；但画面仍是矩形，点/边/面依旧没有数据模型。

**路线 B：把 `Part.paint.shape` 升级为 mesh（推荐的主线）**
- 契约：`points + faces(+holes) + tension` 替代/包住 `box`；`box` 退化为派生包围盒（或直接删掉，避免两个尺寸来源）。
- 运行时：`measureFig` 按点集算；`drawFig` 按面 evenodd + 描边 + fillet 采样；单骨刚体变换逐点应用。
- 数据迁移：现有 `box` 部件 → 4 点 + 一个 face；`radius` → 创建期 fillet 采样或继续作为便捷字段。
- 之后才有"点/边/面"工具与真正的创建工具（矩形/圆/多边形）。
- 代价：改 `arch-1.6` H2.2 与 fig schema、`measure`、编译产物、全部 demo 数据；但这是唯一能对齐 draw 几何的路。

**路线 C：只把 `path` 做厚（fill+stroke+palette）**
- 能把矢量形状画得像，但 `path` 是"死的字符串"，没有点/边/面可选、可拖、可绑权重；等于绕开 mesh 而不是拥有它。

**建议顺序（按依赖，不按观感）**
1. **先定路线 B 的契约**（`points/faces/tension` 与 `box` 的关系），因为颜色、描边、圆角、编辑工具全挂在"面/环"上；路线 A 的视口装饰可以并行，但它不解决几何。
2. 契约落地后，第一批只做 **矩形四点一面** 的最小闭环：创建（拖框）→ 渲染（evenodd + 描边）→ measure → 选中/拖角；圆角先按创建期 fillet 采样，不做 tension 滑杆。
3. 第二批补 **调色板 token**（工程 `palette`）与 fill/line/alpha 面板、网格/坐标轴、压暗/实色。
4. 第三批才是点/边/面编辑、洞、合并/分割（`topo` 那套），以及圆/多边形创建。

## 9. 待拍板

- 路线 B 是否作为主线？（它会改 `arch-1.6` H2.2 的"尺寸只认 box"，需要你确认口径。）
- `box` 保留为"派生包围盒/便捷字段"，还是彻底删掉、只认 `points`？（我倾向前者：现有数据和 UI 都能平滑迁移，但必须写明"box 由 points 派生、不是第二权威"。）
- 圆角：`paint.radius` 保留为便捷字段（渲染时采样成折线），还是只保留创建期 fillet、实例上不再有 radius？
