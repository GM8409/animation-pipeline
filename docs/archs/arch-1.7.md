# arch-1.7 · 接口：渲染器只吃四个方法

> 状态：**初版，待对齐**（2026-12-11）。承 arch-1 的 B3 / B10、arch-1.5 的 C4。
> 这一份是**可执行的抽象**：写进 schema 之前，先把形状钉住。落地时搬进 `contract/`。

---

## D1 · 一条原则：没有就进不了片子

渲染器只调用下面列出的方法，**不存在"降级兼容"**。素材不实现，它就进不了片子——不报"部分支持"，也不存在"画个占位框顶上"。

唯一例外是 `measure`：不实现时由框架用"绘制期捕获的盒子"兜底。这是**框架兜底**，不是素材可选。

---

## D2 · 两个区：存盘的 / 每帧算的

| 区 | 例 | 能不能进文件 |
|---|---|---|
| 数据（doc） | `Clip`、`Behavior`、`Prototype.spec` 的键 | ✅ |
| 视图（view） | `InstanceView`（含 box、alpha、focus、z） | ❌ 每帧算 |

这条对应 A6：**`InstanceView` 永远不是权威，它是 `render(t)` 的中间产物。**

**两个 alpha 不打架（M3-07 定稿）**：素材里可以写 `Part.alpha`（draw 的 `shape.alpha`，素材自带多透），
剪辑里还有 `InstanceView.alpha`（这个实例此刻多可见）。二者是**乘法**：`render.ts` 先把
`view.alpha` 压进 `raster.alpha`，`drawFig` 再乘 `Part.alpha` × 层 `opacity` × 逐笔 `alpha`。
素材页只写 `Part.alpha`，剪辑只写 `opacity` 行为，谁都不回写对方——不是两个权威，是两个因子。

---

## D3 · 形状

```ts
// ── 坐标：brand 防混用（anim 里手算 camRect 的教训）
export type World = { readonly x: number; readonly y: number } & { readonly __world: unique symbol };
export type Screen = { readonly x: number; readonly y: number } & { readonly __screen: unique symbol };
export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

export type Secs = number;
export type InstanceId = string;   // 层级：'A' | 'A:cell:2' | 'A:head'
export type ClipId = string;

// ── 动作：冲突判定与盲转发都靠这两行
export type AttrGroup =
  | 'position' | 'shape' | 'opacity' | 'content'
  | 'attention' | 'structure' | 'relation';

export interface ActionSpec<P = unknown> {
  readonly name: string;                    // 'move' | 'highlight' | 'spin' | 'derive' …
  readonly writes: readonly AttrGroup[];    // 同轨同刻：交集非空即报错
  readonly params: ZodType<P>;              // 管线不认识 params，但必须有它才能校验
}

// ── 原型（素材）：只交四件，多一件都不认
export interface Prototype<S extends Record<string, unknown> = Record<string, unknown>> {
  readonly kind: string;                    // 'card' | 'fig' | 'code' | 'media'
  readonly spec: ZodType<S>;                // 构造参数 + 默认值（覆盖的基准）
  readonly actions: readonly ActionSpec<any>[] | (() => readonly ActionSpec<any>[]);
  draw(ctx: CanvasRenderingContext2D, view: InstanceView): void;
  measure?(view: InstanceView): Box;        // 缺省：框架用绘制期捕获的盒子
}

// ── 视图：每帧算，只读
export interface InstanceView {
  readonly id: InstanceId;
  readonly box: Box;                        // 世界坐标
  readonly alpha: number;                   // 0..1
  readonly focus: number;                   // 0..1，实现是全局的（B6）
  readonly z: number;
  readonly spec: Readonly<Record<string, unknown>>;  // 原型默认值 ⊕ 实例覆盖
}

// ── 编排：存盘的唯一形态（B8）
export interface Behavior {
  readonly bid: string;                     // 行为自己的 id：撤销粒度的一条、拖块的稳定 key
  readonly id: InstanceId;                  // 作用在谁身上
  readonly action: string;
  readonly at: Secs;
  readonly dur: Secs;
  readonly params: unknown;                 // 由该 action 的 schema 校验
}

export interface Clip {
  readonly id: ClipId;
  readonly duration: Secs;
  readonly entry: readonly InstanceId[];    // 从上一段接过来的（carry）
  readonly exit: Seam;                      // 出口缝（B8 第四成分），形状见 arch-2 E13
  readonly cam: CamTrack;                   // 取景轨，形状见 arch-2 E13 / arch-3 F4
  readonly behaviors: readonly Behavior[];
}

// ── 渲染器：素材只可能被这四个调用碰到
export interface Renderer {
  render(t: Secs): void;
  frameAt(t: Secs): FrameInfo;                     // 给调试与基线帧
  ledger(): ReadonlyMap<InstanceId, InstanceView>; // 给命中与面板
}
```

---

## D4 · 为什么是四个，不是六个

| 常见需求 | 为什么**不**进接口 |
|---|---|
| `ids()` 列出自己有哪些子盒子 | 由**一次 dry-run** 得到：`draw` 跑一遍空 ctx，登记到的就是全部。好处是一条硬保证：**能被点的东西，一定被画过。** |
| `hit(x, y)` | 命中读 `ledger()` 的盒子，不归素材。素材给盒子，不给判定。 |
| `z` / `depth()` | 顺序是账本的事（B2 第 6 件）。素材不知道自己在谁上面。 |
| `serialize()` | 存盘的是 `Behavior` 与 `spec`，不是素材。素材没有状态可存。 |
| `enter()` / `exit()` | 入场是"动作 + 属性组"，走 `appear`，不是素材的私有方法。 |

一句话：**素材只管"怎么画"和"能被怎么动"，其余全归账本与文档。** 接口每多一个方法，"没有就进不了片子"的判定面就多一处。

---

## D5 · 派生能力：`actions` 允许是函数

几何实例的能力表由结构派生（C4）：几根骨就长出几个 `pose`。所以 `actions` 的类型是"数组或返回数组的函数"。

派生规则写在哪，属于未决（C8）；但"能派生"这件事必须在类型上留口，否则骨架型素材只能手写一张会漂的表。

---

## D6 · 三条类型纪律

1. **brand 坐标。** `World` 与 `Screen` 不同型。anim 里 `camRect` 手算、屏幕空间与实例盒子混用，是同一类 bug 的温床，靠命名约定挡不住，只能靠类型。
2. **`InstanceView` 只读，且里面每个量各只有一条来源。** `at`（位置，`position` 组）、`structure`（结构量，现在只有"这根骨转多少度"）、`content`（内容量，现在只有文字，`type` 改它）、`focus`（注意力，`emphasize` 改它）、`spec`（构造参数，"它是什么"）。`box` 是**派生快照**（`at` + 本地 measure 的偏移），只给命中与选中框用——拿它反推位置，会让"转一下骨"把实例挪走。
   **姿态不进 `spec`**：`spec` 随实例固化，姿态被 `pose:<骨>` 逐帧改，两者生命周期不同；混一个通道，D8 的浅合并与 D7 的 `writes` 冲突检测都会失效。draw 的 `state.pose` 也是独立的编辑状态（`rig/pose.js:15` 的 `poseActive()` 只在姿态模式下成立），不是实例数据。
   **文字也不进 `spec`**（B2 补）：逐字揭示是同一实例的时间过程，而 `spec` 换一次就等于换一个实例；两者混一起，"改一句话"与"换一份素材"在撤销栈里会变成同一件事。`content` 是第四条通道，与 D7 的 `content` 组一一对应。
3. **素材不读环境。** 不得读 `Date.now / performance.now / Math.random`（未播种）。这一条 type 挡不住，只能靠评审与测试，但它属于**契约**而不是风格，所以写在这里。

---

## D7 · 通用动作的 `writes` 表（**已定**）

| 动作 | writes |
|---|---|
| `appear` / `vanish` | `position`, `opacity` |
| `move` | `position` |
| `morph` | `shape` |
| `type` | `content` |
| `emphasize` | `attention` |
| `derive` | `structure` |
| `point` | `relation` |

**没有独立的 `fade`。** 淡入淡出是 `appear` / `vanish` 的一个参数（`opacity: 0→1` 的缓动），不是第八个动词。上一版表里那行 `fade` 与 A12 的七个动词冲突，已删——`fade` 这个词只属于缝（`Seam`），不属于动作。

`focus` 也并进 `emphasize`：两者都只写 `attention`，同时出现必然被判成冲突，那正是 B6 想要的结果（同一刻只能有一个"谁最重要"）。

判据就是 B9：同轨同刻两条行为，`writes` 交集非空即报错。`derive` 与 `point` 单列一组，是为了让"同时派生两次""一条线接两个源"也能被判成冲突。

**"同刻"是半开区间相交：`[at, at+dur)`。** 端点相接是最常见的自然衔接（`appear` 结束在 0.4、`move` 从 0.4 开始），闭区间判会把它们全部拒掉。

**`structure` 的判据粒度细到骨（B2 定）。** 表里写的是组，判的时候展开成 `structure:<骨id>`（骨名从 `pose:<骨>` 解析）：整组判会让"两只手同刻各转各的"——编舞里最常见的并行——直接报冲突。报错体因此是 `{ a, b, group: 'structure:root' }`。

**素材自定义能力不参与冲突判定。** `pulse` 这类名字的 `writes` 只有素材自己知道，账本判不了；它们进 `unjudgedActions`，不假装"检查过了"。

---

## D8 · 未决（已从七项收到两项）

已决，理由是"再不定就没法开工"，不是"想好了"：

| 原来挂着的 | 现在的定法 | 一句话理由 |
|---|---|---|
| `FrameInfo` 形状 | 见 D10：盒子快照 + 绘制调用序列 | 基线网要能跨机比，只比像素不行 |
| `ZodType` 绑定 | zod | A9 已写死，再犹豫就是摇摆 |
| dry-run 代价 | 每帧一次，不做缓存 | 一个月内素材规模小；缓存要判"结构变没变"，那是新的不稳定源 |
| `Spec` 覆盖合并 | 浅合并；数组型键整份替换 | 深合并会让 `cells` 这种数组"改一格"变成改不动 |

仍挂着：

| 事项 | 待定什么 |
|---|---|
| 派生能力的粒度 | 每根骨一条 `pose(bone, deg)`，还是一条通用 `pose` 带骨名参数（C8） |
| 混合实例 | 骨架来自绘画台、内容来自程序，允不允许（C8） |

---

## D9 · 写入路径：op 只承载"一整份文档"

这是所有批次共同踩的那块地基，先钉死。

```ts
// 写：唯一入口。粒度是"一份文件"，不是"一个字段"
export interface Op {
  readonly file: RelPath;        // 'project.json' | 'clips/intro.json' | 'prototypes/card/proto.json'
  readonly doc: unknown;         // 该文件的**完整**新内容
  readonly base?: string;        // 可选乐观锁：期望的当前内容 hash，不匹配就拒
}

// POST /op  →  { ok: true, hash } | { ok: false, errors: [{ path, message }] }
// GET /scene →  { project: Project, clips: Clip[], prototypes: ProtoMeta[] }   // 全量
// POST /undo →  { file?: RelPath } → { ok, restored: RelPath }
```

四件事因此一次解决：

1. **幂等天然成立**（A6 判据）：同一份 doc 写两次，结果相同，不需要理解文档内部结构。
2. **撤销天然成立**（A8）：`.bak` 就是"上一份文件"，一级撤销，后端重启也不断链。多级留给 git，一个月不做。
3. **后端不需要懂文档**（A8）：它只做 `validate(doc) → write(tmp) → rename → 备份`。
4. **并发有话说**：`base` 是乐观锁，两个坞同时写同一份 clip 时后者被拒，而不是静默覆盖。

**粒度为什么不是"字段级 patch"**：patch 要求后端读懂 clip 内部结构，那正好是 A8 禁止的；而且"写一半失败"会留下既不是旧版也不是新版的文件。整份替换的代价只是每次多写几 KB——教学片的 clip 不会超过几百条行为。

**冲突检测不归 op。** 属性集相交（B9）在**发 op 之前**由前端判，判完才写；writer 只校验 schema。这样后端永远不知道"属性组"这个概念。

### D9.1 · 二进制资产（M3-09 参考图）：op 只承载文档，字节另走 `/asset`

`/op` 收的是"一整份 JSON 文档"，图片塞进去要 base64（体积 +33%）还要自己管边界，所以参考图单独三条路由：

```
POST   /asset?dir=media/ref   (body = 字节, content-type = 图片类型) → { path }
GET    /asset?path=...        → 字节 + 类型（`?root=` 可选：<img> 发不了请求头）
DELETE /asset?path=...        → { ok }
```

落盘 `media/ref/<sha256 前 16 位>.<ext>`：同一张图重复上传不涨文件、`project.json` 里只留相对路径（换机器 / 搬目录仍可读）。**资产不进撤销**——换参考图不是文档编辑；撤销栈只认 `project.json` 那份 `ref` 元数据。

**参考图的 meta 存"换算结果"而不是 draw 的 `bh / cx / hip`**：draw 的世界单位 = 头高，这三个数在那里成立；本工程世界单位是像素（`unit` 全 1、盒就是像素），照抄会得到一两像素大的图。改存 `world = (imagePx - (x0, y0)) * scale`，定标时 `scale = 素材包围盒高 / 身高`，中线贴包围盒中线、脚底贴底边。

---

## D10 · 确定性怎么比：两层 hash

A5 的判据"逐像素 md5 相同"有个隐含前提：**同一台机器、同一个浏览器**。换了显卡和字体渲染，抗锯齿差异会让 md5 必然不同。所以拆两层：

| 层 | 算什么 | 跨机可比 | 用在哪 |
|---|---|---|---|
| `callHash` | 本帧绘制调用序列 + 实例盒子快照，序列化后 sha256 | ✅ | 基线帧网（CI、换机器都能跑） |
| `pixelHash` | 画布像素 md5 | ❌ 仅同机同浏览器 | 本地回归、肉眼争议时用 |

`frameAt(t)` 返回：

```ts
interface FrameInfo {
  readonly t: Secs;
  readonly callHash: string;
  readonly calls: readonly DrawCall[];          // 可读，基线失败时能 diff 出"哪一条多了"
  readonly instances: readonly InstanceView[];  // 盒子快照
}
```

`DrawCall` 只记"调了哪个原型的哪个入口 + 入参的规范化快照"，不记函数引用。**基线网存 `callHash`，不存像素**——这不是降级，是把确定性边界画在我们能控制的一侧（A13 同一条道理）。

---

## D11 · 编辑态不是 `render(t)`（draw 的实测，R6）

draw 的舞台上有一条硬规矩：**编辑（暂停）时按"入场已完成"的完成态绘制**，否则摆东西时东西会被 `at` 藏起来；点播放才真按 `at/dur` 播入场淡出。

这条对我们是必须的——否则编排一张 0.5 秒才出现的卡，你在 t=0 时根本选不中它。

定法：**同一个渲染函数，一个开关。**

```ts
render(t: Secs, opts?: { edit?: boolean }): void
frameAt(t: Secs, opts?: { edit?: boolean }): FrameInfo
```

`edit: true` 时只改一件事：`appear` 视为已完成（`at` 移到 −∞）、`vanish` 视为未发生（`at` 移到 +∞）。其余动作照 t 求值——编辑时要看见"这一段的完整构图"，但不该冻结所有运动。

三条随之而来的规矩：

1. **`render(t, {edit:false})` 仍是唯一出片路径**（A5 不变）。编辑态是同一函数的参数，不是第二套渲染器。
2. **基线帧必须在 `edit:false` 下生成。** 用编辑态出基线，基线永远是全构图，片子播出来缺入场——这是"基线绿、片子错"的典型来源。
3. **冲突检测仍按真实时间。** 编辑态只是"看得见"，不改"算得准"：两条行为在真实时间里相交，照样报错。

## D12 · 本批（M0–M4）不做的事，与理由

补全清单第 5 节列了三条"只写文档、不占工时"的项。这里把它们记成正式口径，免得以后有人翻 draw 的能力面清单，发现我们"少了一块"又去补。

**1. 手动保存（draw 的 A7）——不做。** 我们的写盘边界是**事务**：编辑态「完成」提交一次、对象态一次操作一次 POST、取消就什么都不写。draw 那种"改了半天可能全丢"的二级草稿层在这里没有对应需求；再加一个手动保存，只会让"到底哪份是权威"多一个答案。文档里说清楚：**没有手动保存，完成/取消就是事务边界。**

**2. `assets/characters/chars.js` 导出（draw 的 A8）——不做。** draw 把角色导成一份脚本产物，是因为它的舞台直接吃脚本；我们的产物是工程 + compile 出来的 html 片（`compile` 字段 / `tools/compile.mjs`）。保留一份"能跑的 char 脚本"等于维护第二个产物格式，而且那份产物没有 undo、没有 schema、没有 hash 校验。

**3. `socket` / 骨 `mirror` 的 UI——不做，只做导入兼容。** 理由分两层：

- **镜像骨**是"写左半边、右半边自动生成"的省事写法，落盘后就是两根普通骨。既然 `writer/draw-import.mjs` 在导入时已经展开（`y`/`ang` 取反、`limit` 换序、`keepAng` 不动），编辑器里再放一个 `mirror` 开关，等于允许"落盘形状"里出现未展开的骨——那会让求解、绑定、导出的每个读侧都要多认一种形态。
- **挂点（socket）**在 arch-1.6 H2.1 里是"别的实例的根挂上来"的坐标系，只读；draw 也没有挂点编辑器（挂点靠手写 / 导入）。所以这一批只保证 **schema 认它、导入不丢字段**（`expandDrawSockets`），画布不画挂点、坞里不给编辑入口。
- **镜像复制含骨——保持禁用**（M0-06）。带骨复制要连带改 `parts.bone` / `binds` / `wts` 的引用，而"镜像"在几何上是 x 取反：一条 L 骨镜像成 R 骨，它绑的部件要跟着改名、权重表要重排。draw 自己也没做（它的镜像只作用于 shape），我们不做不是欠账。

## D13 · 素材级工程动作与"片子"的分界（M4-01～03）

draw 的"工程"是**一个角色**，落盘是 `projects/<id>/`；我们的 `project.json` 是**片子**（多份素材 + clip + 输出 + 参考图）。这两层的动作不能混：

| 动作 | 作用对象 | 落盘 | 谁负责 |
| --- | --- | --- | --- |
| 新建 / 打开工程 | 片子 | `project.json` | `PaintSide` 的「所属工程」区 |
| 新建 / 复制 / 重命名 / 删除素材 | 一份原型 | `prototypes/<kind>/` + 登记表 | 「选择素材」列表下的按钮 |
| 新建 / 打开工程（draw 语义） | —— | 不存在这一层 | 不提供 |

配套的三条纪律：改名必须**目录 / `proto.json.kind` / 登记表**三处同名；删除**至少留一份**（清空请新建工程）；每个动作完成后**整份重读 `/scene`**，不出现"只改了登记表"的半状态。
