# draft-B1 · runtime（12-14 → 12-19）TODO 草案

> 只依据 arch-0/1/1.5/1.6/1.7/2/3/4 与 todo-0。凡文档未给的形状、文件名、命令，一律写成信息不足。

## 要动的文件

- `runtime/`：时间（自然时间，秒，E11）、实例账本、素材契约、`render(t)`（A10；E2；T2 B1）。
- `contract/`（B0 已建五份 zod，zod 单真源，A0；D3"落地时搬进 contract/"）：本批补 card 原型的 `spec`/`actions` 声明。
  - 信息不足：缺 card 的 spec 键表（矩形尺寸、圆角半径、文字内容的参数名与默认值），卡住 card 原型注册（D3 `Prototype.spec`；T2 B1"一个 card 原型（矩形+圆角+文字）"；B4 spec 为构造参数）。
- `prototypes/`：card 原型包（E3）。具体放法未定，见待确定点 5（E12.1）。
- `clips/`：本批自造的最小测试 clip（E3；B8 行为表形状）。
- 验收测试：vitest（B0 已装，T2 B0）。
  - 信息不足：缺"新开页面跑到同一 t 逐像素 md5"的浏览器/无头运行方式；B0 只交 vite+ts+vitest+zod，未给浏览器测试件（T2 B0；A5 判据）。
- 不碰：writer 路由与写盘（B0）；任何 React/host 界面（B1 无界面交付，T2）；`behaviors` 解析与动词实现（B2，T2 B2）。

## 数据结构形状

- 复用 D3 已钉的声明，不另造：`Renderer { render(t): void; frameAt(t): FrameInfo; ledger(): ReadonlyMap<InstanceId, InstanceView> }`（D3）。
- `InstanceView { id, box(世界坐标), alpha, focus, z, spec }`，只读、每帧算，永不落盘（D2；D3；D6.2）。
- `Clip { id, duration: Secs, entry: readonly InstanceId[], behaviors: readonly Behavior[] }`（D3；B8）；`clip.json` 里不设 `instances: []` 层，数据里只有 id（B8）。
- `Behavior { id, action, at, dur, params }`（D3；B8）。
- `Prototype { kind, spec: ZodType<S>, actions, draw(ctx, view), measure? }`（D3；D1：`measure` 缺省由框架用绘制期捕获盒子兜底）。
- 账本：只从 `clip.json` 重建，纯内存可丢弃，不存第二真源（A6；B8；T2 B1）。
- 坐标 brand：`World`/`Screen` 分型，素材 `draw` 只认世界（D3；D6.1；F2.3）；本批是否做世界→屏幕换算，见待确定点 2（F2；F3）。

## 验收怎么跑

1. 同一 t 连续两次 `render(t)`，帧 hash 相同（T2 B1；A5）。
2. 新开页面跑到同一 t，逐像素 md5 相同（T2 B1；A5）。信息不足：缺帧 hash 的计算入口（像素 md5 还是绘制记录），卡在 FrameInfo 形状（D8）。
3. `ledger()` dump 出本帧实例 id 集合与各自世界盒子（T2 B1；D3；D4"素材给盒子，不给判定"）。
4. 批末 `npm run check` 绿（T3.1）。
5. 信息不足：A6 的"写盘→load→画面不变"往返幂等含写路由，写盘属 B0/writer；B1 是否只验"从 clip.json 重建即得同一账本"，文档未界定（A6；T2 B1）。

## 风险

- t 不是唯一自变量：任何跨帧缓存、帧内自增、未播种随机 → B1 返工，后面全拖（T2 B1 风险；A5；C6）。
- arch-1.6 为空占位，几何实例抽象未写，T4 死线 B1 前；到点未定，card 只能写死（T4；arch-1.6）。
- `FrameInfo` 形状未决，帧 hash 载体可能返工（D8）。
- 视口 F3 五问未答，世界→屏幕换算悬空（F2；F3）。

## 待确定点

1. card 来源：arch-1.6 空（骨/部件/蒙皮最小模型未写），card 走绘画台解释器还是本批写死（arch-1.6；T4；C1；C7）。
2. `FrameInfo`：仅盒子快照，还是连绘制调用序列（基线帧网需要后者）（D8）；B1 像素 hash 走哪条未定。
3. 文字：字幕走 DOM 还是画布层，死线 B1 内，倾向 DOM + 进实例层管时间与身份（arch-0 §八；T4）；但若文字走 DOM，它就不在 `Prototype.draw(ctx: CanvasRenderingContext2D, view)` 内，与 D3 画法接口如何衔接未定（D3；D6）。
4. Instance schema：B0 交付五份含 Instance（T2 B0），B8 说 `clip.json` 不该有 instances 层、数据里只有 id（B8）——两处口径需对齐，不自调和。
5. 原型目录放法：同目录平铺 + `proto.json.engine` 字段 vs 按解释方式分目录（E12.1，建议平铺，未定稿）。
6. spec 覆盖合并：深合并 vs 浅合并（D8；B10 原型默认值 ⊕ 个体覆盖）。
7. 目录名 `schema/`（arch-0 §七）vs `contract/`（A10；D3）。

## 已知坑

- 禁止 `tick(dt)`、帧内累积、读 `Date.now()`/`performance.now()`/未播种 `Math.random()`（A5；C6；D6.3）。
- `InstanceView` 是 `render(t)` 的中间产物，不许当权威改，改就发动作（D2；D6.2；A6）。
- 账本不许长第二真源：任何时刻必须能从 `clip.json` 重建（A6；T2 B1）。
- brand 坐标：`World`/`Screen` 不同型，素材不许自己乘缩放（D6.1；F2.3）。
- 静态构图也必须是一条 `appear` 行为带初值（B8 推论4）；但行为解析属 B2，B1 测试夹具如何让一个静态 card 进画面，文档未给（B8；T2 B2）。
- `measure` 缺省是框架兜底，不是素材可选（D1）。
- dry-run 代价未评：每帧多跑一次绘制是否可接受、是否缓存到结构变了才重跑（D8）。
