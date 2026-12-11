# draft-B5 · 最小片（2027-01-05 → 01-08）

> 只依据 arch-0/1/1.5/1.6/1.7/2/3/4 与 todo-0。本批交付按 T2-B5：3 个 clip（只有卡和字、七动词各用一次）、缝（cut/fade）、基线帧 md5 表（≥20 帧）、编译产物（零 fetch，双击可跑）。

## 要动的文件

- `clips/` 下 3 个 clip 文件，形状按 D3 的 `Clip`（E3 目录、D3）。
- `project.json`（E3）：信息不足：缺 `project.json` 的字段形状与 3 个 clip 的顺序、缝清单挂在哪（E12.2 单片/多片本身未决），卡住 Film 组装第 1 步。
- 基线帧 md5 表：信息不足：缺表文件的位置与字段形状（A5 只给"逐像素 md5"判据，未给表格式），卡住基线网落盘第 2 步。
- 编译产物 `dist/index.html`（T2-B5 验收；E4/E12.4 零 fetch）。信息不足：缺编译命令名与编译脚本由谁提供，E4 只描述"内联/拼接"的原则，未给可执行入口。
- 不动：B1 的 `card` 原型与 runtime、B2 的动词与冲突检测、B3 的壳、B4 的视口（依赖链 T5：B5 在 B1/B2/B3/B4 之后）。

## 数据结构形状

- 单 clip（D3）：`Clip = { id: ClipId, duration: Secs, entry: readonly InstanceId[], behaviors: readonly Behavior[] }`；`Behavior = { id, action, at: Secs, dur: Secs, params: unknown }`（B8、D3）。`entry` 是从上一段 `carry` 过来的 id 集合（B8、D3）。
- 缝：信息不足：缺缝的存盘形状——cut/fade 写在 clip 的哪个字段、fade 有无时长与曲线参数。B8 把"出口缝"列为切片四成分之一，D3 的 `Clip` 却没有缝字段，卡住连放第 1 步。
- 片级（Film）：信息不足：缺 Film 的形状。B0 要落 Film/Clip/Instance/Action/Snapshot 五份 schema（T2-B0、A0§七），arch 只展开了 Clip/Behavior，Film 的字段无出处，3 个 clip 的顺序无处可挂。
- 基线表：信息不足：缺 ≥20 帧的取帧规则（t 列表怎么定、等间隔还是关键拍）与记录字段；D8 的 `FrameInfo` 形状未决（盒子快照还是绘制调用序列，基线网需要后者），卡住基线表第 2 步。
- 七动词：`appear/vanish`、`move`、`morph`、`derive`、`point`、`emphasize`、`type`（A12、B5），各自 `writes` 见 D7。信息不足：缺剩余动词的实现归属——B2 只交付 `appear/move/emphasize` 三动词（T2-B2），`vanish/morph/derive/point/type` 无批次承诺，本批是否现写未定。
- "字"：信息不足：缺 text 的承载形状——A11 分 shape/text/media 三型，B1 只交付一个 `card`（矩形+圆角+文字，T2-B1），`type` 动词落在 card 文字还是独立 text 原型未定，卡住 type 第 3 步。

## 验收怎么跑

1. 三段连放无跳变：播放入口 `play.html`（E2，只读）。信息不足：缺"无跳变"的可断言手段——连放时 t 如何跨 clip 累计、缝怎么过渡，文档未给，卡住验收第 1 步。
2. md5 表全绿：判据按 A5（同一 t、新进程新页面逐像素 md5 相同）。冲突见待确定点第 3 条。
3. 双击 `dist/index.html` 能跑、画面与开发态一致（T2-B5）：E12.3 只要求产物跑一次首帧冒烟；信息不足：缺"与开发态一致"的比对方式（逐帧比对还是首帧），卡住验收第 3 步。
4. 批末硬规矩：`npm run check` 绿、一个能打开的东西、写进 todo 的验收结论（T3）；一批一次 commit，格式 `batch5: 交付 · 验收结果`（T3）。

## 风险

- 七动词缺口：B2 落三动词，B5 要七动词各用一次（T2-B5、A0§七），其余四动词无批次，4 天内现写 schema+实现+入片，工期风险最高。
- `FrameInfo` 未决（D8）：基线网要的是绘制调用序列还是盒子快照没定，先写表结构会返工。
- 编译链未定：是否打产物 T4 标"B5 前、未定，默认本地 dist"；E12.4 单文件/目录产物阈值未决。
- E9.3 规定确定性门禁跑冻结态、活工程只跑结构断言，与本批在活工程上直接跑 md5 全绿冲突（见待确定点 3）。

## 待确定点

1. fade 是缝还是动作：A3 把"硬切/淡"列为缝，T2-B5 交付"缝（cut/fade）"；D7 把 `fade` 列为动作（`writes: opacity`）。两处出处：arch-0 A3、arch-1.7 D7、todo-0 T2-B5。
2. `Clip` 有无缝字段：B8 说切片四成分含"出口缝"，D3 的 `Clip` 只有 `id/duration/entry/behaviors`。出处：arch-1 B8、arch-1.7 D3。
3. 门禁跑冻结态 vs 本批活工程跑 md5：E9.3"确定性门禁跑冻结态；活工程只跑结构断言"，T7 明确冻结态一个月内不做，T2-B5 要求活工程 md5 表全绿。出处：arch-2 E9.3、todo-0 T7、todo-0 T2-B5。
4. Film 形状缺失：T2-B0/A0§七列了 Film schema，arch 未给字段。出处：arch-0 §七、todo-0 T2-B0。
5. 剩余四动词的实现批次：T2-B2 三动词 vs A12 七动词。出处：todo-0 T2-B2、arch-0 A12。

## 已知坑

- E12.4/E4：产物里不许出现 `fetch`，数据编译成 JS 常量，图片音频走相对路径；别按 json + fetch 思路写产物。
- E7：构建期按源码切片搬代码，`play` 入口只拉 runtime + 契约，编辑器代码不进产物。
- A5/C6/D6：随机必须带固定种子，素材/脚本不得读 `Date.now()`、`performance.now()`、未播种的 `Math.random()`，否则基线帧失效。
- T6 砍单顺序第 3 条：clip 3→2→1，"连放无跳变"改两段；不可砍项含基线帧 md5、产物零 fetch。
- B1 风险句仍有效：任何跨帧缓存都会让 `render(t)` 不纯，md5 必然红（T2-B1、A5）。
