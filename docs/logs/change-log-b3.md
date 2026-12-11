# change.log · 拆分批（#031–#038，B4b – B5 收工）

> 从 `change.log` 按 “超 400 行就按批拆” 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---
## #038 · 2026-12-11 · B5 收工：反思五问 + 验收五条 + `docs/第一部片.md`

**做了什么**
- `docs/todos/todo-6.md` 阶段三从五个空问题改成"验收证据表 + 五问逐条答 + 自评（撞红 11 次 / 看图改实现 2 处 / 迁就测试 0 次）"；同文件"验收怎么跑"的命令块修正为可执行版（`pnpm check:baseline`，不再手工传表路径——脚本要 `--experimental-strip-types`）。
- `docs/第一部片.md`：三段表、两种打开方式（`dist` 双击 + dev）、五条验收表、**这一版不做什么**（exit 不混合、point 不画、不 carry、media 为空）、债指针、素材怎么改（先看图再刷基线）。

**为什么这么做**
- 反思要能被下一次开工直接用：每条验收给"跑哪条命令 + 输出是什么"，不给"应该没问题"；自评只写数字与具体事件（哪次红了、哪张图改的），不写"整体顺利"。
- `第一部片.md` 是这一批的交付说明，读者是三个月后自己：先看这张表就知道"现在能看什么、哪些是边界"。

**怎么验的**
- 五条验收逐条有命令与输出（见 todo-6 阶段三表）：seam 9 条、基线 25 帧 + 红测 5 帧、`dist` file:// 无 pageerror 且 hash 与 dev 同、`fetch(` 0、七动词集合用例。
- 行数实测：`evaluate.ts` 362 / `render.ts` 286 / `verbs.ts` 239 → 结论"不拆"，触发条件写成 `>450 行或 apply* >12`。
- 新动词触点实测 5 处（verbs.ts / types.ts / evaluate.ts / conflict.ts / render.ts），"动词表不是单一真源"记进 `debt.json` 之外的反思（不新增代码）。

**下一步**
- B5 收工。下一批（B6）开口径未知，`todo-7` 尚未建；开工前先把 B6 的范围与段表写到 `docs/todos/todo-7.md`，别直接动手。
- 留给 B6 的候选（按 `debt.json` 与反思排序）：`render.ts` 8 导出先拆、`project.output` 11 处收敛成 `layoutOfStage`、`keys[0]` 两处非取景用途、`point` 的消费面（画不画）。

---

## #037 · 2026-12-11 · B5c：`dist` 产物 + 基线网 + `debt.json`（B5 只剩反思）

**做了什么**
- `tools/compile.mjs`（从占位改成实现）：只做四件事——读工程、过 schema、`vite.build({ build: { lib: { formats:['iife'], name:'Film' } } })`、写 `dist/index.html` + `dist/media/`。`code.js` 的源码读成字符串内联进 `window.__FILM__.codes`，产物里没有文件系统也没有网络。`--out` / 位置参数走 `tools/project.mjs` 的 `resolveProject`。
- `host/film/main.ts`：产物唯一入口（不引 React）。`startFilm(data)` → schema → `buildStage`（`loadCode` 从内联源码起 blob `import()`）→ 直接挂 `<canvas id="stage">` → `createClock` 连播 / `?t=` 定格 → 暴露 `__perf`。与 dev 的 `host/play/main.ts` 只差"数据从哪来、code.js 从哪来"。
- `package.json`：`build:film` = `node --experimental-strip-types tools/compile.mjs projects/demo --out dist`；新增 `check:baseline`、`baseline:write`；`verify` = `probe && check && check:baseline`。
- `tools/check-baseline.mjs`：按 `project.clips` 逐段建**单段** stage，取帧点 = 首帧 + 末帧 + 每个 `appear` 的完成时刻 + 4 个黄金比例固定的伪随机点；`edit` 恒为 false（R6/D11）。`--write` 生成 `tests/baseline/<clip>.json`，默认逐帧比 `callHash`，红时打印 `t / 表 / 算 / 当前 calls`（前 6 条）。
- `tests/baseline/{intro,body,outro}.json`：8 + 9 + 8 = **25 帧**（≥20 的判据）。
- `tests/schema/baseline.test.ts`：表本身的结构门禁（clip 与文件名一致、t 严格递增、hash 16 位 hex、至少 3 张表）。
- `debt.json`：7 条实数——`render.ts` 8 个值导出顶上限；`project.output` **11 处**（B4 复盘时是 5 处，film 入口与画布挂载各加了）；`keys[0]` 4 处其中 2 处合法（`cam.ts` 取景）；`point` 无渲染面；`carry` 未实现；`type` 对 code 原型画面不变；`MASK_COLOR` 无第二张"框外有亮物体"的压暗证据。
- `tools/probe.mjs`：`--page` 为 `dist/...` 或绝对 URL 时**直接 `file://`**，不起 writer / vite（`DIRECT_URL`）。
- `tests/projectops/fs-export.test.ts`：原来那条"compile 是占位、退出 0 没产物必须 500"前提消失，改成两条——正例（出 `index.html` + `film.js` + `media/`、内联 `__FILM__`、`fetch(` 0 处、无 `.bak`）与负例（删 `spark/code.js` 必须 500 且点名 code.js）。

**为什么这么做**
- 产物验收**不许 dev server 参与**：`node tools/probe.mjs --page dist/index.html` 经 vite 时报 `Cannot use import statement outside a module`（4 条 pageerror）。真因没继续追——dev server 把产物当源码再走一遍 transform，这条链本身就不该出现在"产物能不能双击打开"的验收里。改成 `file://` 后反而更接近用户场景（双击），且 25 帧基线 + 同 hash 已能证明"同 runtime"。
- 基线按段存、不按连放累计 t：`BaselineSchema.clip` 是段名；按段存，改一段不会连带另一段的 t 偏移。
- `debt.json` 只写"现在这样会怎样"，不写"以后再说"；数字全部当场 grep 复核（output 从 5→11、keys[0] 4 处、render 8 导出）。

**怎么验的**
- `pnpm check` → 37 文件 / **371 passed**（B5b 是 36/366：+`baseline.test` 4 条、fs-export 净 +1）。
- `pnpm build:film` → `[compile] demo → dist：3 段 / 8s / 4 原型 / film.js 263.2 KB / index.html 5.8 KB`。
- `fetch(` 在 `dist/film.js` + `dist/index.html` 里 **0 命中**。
- `node tools/probe.mjs dist/index.html --at 5.9 --shot docs/shots/b5c-dist-t59.png` → `callHash=1132c8d8d36d8e96`，与 dev 同 t **逐位相同**（todo-6 假设 2 的判据：dev 与 dist 同一份 runtime → 同 hash）。截图 `b5c-dist-t59.png` 与 `b5b-body-t59.png` 画面一致。
- `node tools/probe.mjs dist/index.html --duration 3000` → `frames=136 mounts=1`（连播真的在跑）。
- 基线能绿：`pnpm check:baseline` → `intro 8 / body 9 / outro 8 帧一致`。
- 基线能红（故意改坏，用副本 `projects/.probe-bl`，不脏 demo）：`morph.to.w` 280→300 → `5 处不一致`，第一处 `body t=1.416：表 de33c6b452a3009b / 算 e3c2bac50bf82d8b`，morph 之前的帧（t=0/0.4/0.9）不红。副本已删。
- `fs-export` 负例实测：删 `spark/code.js` → `500` + message 含 `code.js`。

**下一步**
- B5 反思（阶段三五问逐条答 + 五条验收逐条给证据 + `docs/第一部片.md`），然后 B5 收工。
- 已知：产物 263 KB 主要是 zod；要不要把"校验"拆出产物（产物只带 runtime）留到反思段决定——不拆也满足 E12.4 的"目录产物、零 fetch、不设阈值"。

---

## #036 · 2026-12-11 · B5b：三段 clip + `cut`/`fade` 缝 + 连放断言

**做了什么**
- 新增 `projects/demo/prototypes/badge/proto.json`：demo 里第一个**双骨** fig 原型（`root` 无父、`flag` 挂 root 的 `at:[70,0]`）；部件 `body`（80×80 蓝方块）挂 root、`leaf`（60×12 黄条）挂 flag。理由：B5a 结尾留下的"card/text 都只有一根 root 骨 → derive 写不出合法参数"，用素材数据补，不动架构。
- 新增 `projects/demo/clips/body.json`（3s，`exit:{kind:'cut'}`）：A（card）在 `{-160,-100,320,200}` appear 接 intro 末帧；S（spark）做 `morph` 120→280；B（badge）做 `pose:flag 40°` → `pose:root 20°` → `derive root→flag`（flag 从 40° 收到 20°）；A 做 `point → "S"`（只进账本与 hash）。
- 新增 `projects/demo/clips/outro.json`（2s，`exit:{kind:'cut'}`）：A 同坐标 appear 接 body 末帧 + `emphasize`；`T:end` 逐字出"第一部片"。
- `projects/demo/project.json`：`clips` 1→3（intro/body/outro）、`prototypes` 3→4（+badge）。连放顺序就是数组顺序（`read.mjs` 按 `project.clips` 顺序读）。
- 新增 `tests/integration/seam.test.ts` 9 条：顺序（0.5/3.5/6.5 各在哪段）、边界归属（t=3 属 body 的 local 0、t=6 属 outro 的 local 0）、**不跨段延续**（outro 首帧只有 A，body 的 S/B 没跟过来）、`cut` 盒子逐个 deep equal（`frameAt(6-1e-6)` vs `frameAt(6)`，A 都是 `{-160,-100,320,200}`）、`cut` 只接盒子不接 alpha（1 vs 0）、`fade` alpha 两端（intro 末 1 → body 首 0 → 3.4s 回到 1）、exit 表 `['fade','cut','cut']`、七动词覆盖、每段 bid 唯一。
- 六处"段数=1"的旧断言改成数据事实：`dispatch.test`（clips 的 id 序列 + prototypes 4）、`open-flow.test.tsx`、`server.test.ts`（clips 三段 + prototypes 四路径）、`demo.test.ts`（clips 三段、prototypes 4、found 4，另加一条 badge 双骨单测）、`fs-export.test.ts`（原断言 `readdirSync(clips)==['intro.json']` 的意图是"没有 .bak"，改成只筛 `.bak`）。

**为什么这么做**
- 缝不靠"改 intro 的既有坐标 + 让 body 引用槽位"：demo 用默认 `DEFAULT_SLOTS`，x 步长 240，落不到 intro 已定的 `-160`；与其回头改已交付的 intro（旧截图全废），不如 body/outro 手写同值、由 seam 测试的"两端 deep equal"来守——哪天 intro 改坐标，测试先红。
- `badge` 的新骨只为让 `derive` 有合法的 `from≠to`，没有引入共享模块或新引擎。
- 三段之间**不放 carry**：`evaluate.ts` 里 carried 实例没 appear 定 proto 会抛（carry 属 B8），所以每段各自 appear。

**怎么验的**
- `pnpm check` → 36 文件 / 366 passed（B5a 是 35/356；+seam 9 条、+badge 1 条）。
- 撞红 6 处，全是"数据变了、断言没跟上"，没有一处改实现迁就测试：`demo.test` 3（段数/原型数/登记表数）、`dispatch.test` 1、`open-flow` 1、`server.test` 2、`fs-export` 1。`spark.measure` 那条不是松动断言，是这次真改了素材语义（见下）。
- 看图（`docs/shots/`，probe 每帧都报"跨页面同 t 同 hash"）：
  - `b5b-intro-t26.png` t=2.6 hash `0693b69317f808d1`——与 B5a 基线**逐位相同**，三段连放没有污染第一段。
  - `b5b-body-t42.png` t=4.2（morph 进行中，尖刺直径约 152）vs `b5b-body-t51.png` t=5.1（morph 完成，约 260）：spark 真的长大了。
  - `b5b-body-t51.png` vs `b5b-body-t59.png` t=5.9（flag 20°、蓝方块也转 20°）：`derive` 把 root 的 20° 压给 flag，40°→20° 肉眼可辨。
  - `b5b-outro-t72.png` t=7.2：卡片 + 下方"第一部片"，白卡片与文字不再叠在一起。
- **看图抓出的两个真问题（数据层断言看不见）**：
  1. `morph` 原本在 demo 里**没有任何可见面**：fig 的 card 不吃实例 size；`spark/code.js` 的 `draw` 只读盒子中心、尖刺长写死 `len:28`，`measure` 还把盒子外扩 28。处置：`measure` 改恒等、`draw` 用 `Math.min(box.w, box.h)/2 - width` 当尖刺半径、删掉 `spec.len`；`demo.test` 的 measure 断言改 `{x:0,y:0,w:100,h:40}`。语义变更：**spark 的盒子从此就是盒子，尖刺不出界**（旧值：外扩 `spec.len`，默认 28）。
  2. outro 的 4 字文字整块落在白卡片里，`#e8e8ef` 白字白底 → 完全隐形（t=7.2 第一版截图上只有一个白块）。处置：文字 y 从 40 挪到 130（卡片底边 100 之下）。这条是 `frameAt` 数据全对、图上什么都看不见，**只能靠截图抓**。

**下一步**
- B5c：`tools/compile.mjs`（vite lib → IIFE，写 `dist/index.html` + `dist/film.js` + `dist/media/`）、`tools/check-baseline.mjs`、`tests/baseline/demo.json`（≥20 帧、`edit:false` 生成）、`debt.json`。
- 已知未做：`point` 仍无渲染面（只有 `relation` 进账本/hash）；intro 的文字 y=40 同样压在卡片上（长句溢出到卡片外才看得见），是否统一挪到卡片下沿留到反思段决定；badge 在 body 右侧偏小，观感一般，不影响验收。

---

## #035 · 2026-12-11 · B5a：`morph` / `derive` / `point` + 一个前提 `pose:<骨>`（七动词全通）

**做了什么**
- `contract/schema/verbs.ts`：新增 `MorphParamsSchema`（`{ to: { w?, h? }, ease? }`，`to` 至少给一个分量）、`DeriveParamsSchema`（`{ from, to }`，同一根骨拒）、`PointParamsSchema`（`{ target: string | {x,y} }`），三个都 `.strict()`；`IMPLEMENTED_VERBS` 从 4 项到 7 项。表外只剩 `vanish`。
- `contract/schema/verbs.ts` + `contract/schema/fig.ts`：`PoseActionParamsSchema` 从 fig.ts **搬到 verbs.ts 改名 `PoseParamsSchema`**。原因是 check-layers 当场拦了 `runtime/evaluate.ts` 读 `contract/schema/fig.ts`（引擎私有区只许 `contract/` 与 `runtime/interpreters/` 读）。fig 解释器反过来引它。
- `contract/types.ts`：`InstanceView` 末尾加可选 `relation?`（有 `point` 才有这个键）。
- `runtime/evaluate.ts`：`InstanceState` / `Acc` 加 `structure: Record<骨id, 度>` 与 `relation: Relation | null`；新增 `applyMorph`（尺寸插值，未点名的分量不动）、`applyDerive`（把 `from` 的**当前**角度快照给 `to`）、`applyPoint`（无渐变，`at` 起生效）、`applyPose`（`pose:<骨>` 前缀分派，写 `structure[骨]` 增量）；出口 `structure` 统一过 `round4`。
- `runtime/render.ts`：`measureInstance` 把 `state.structure` 传给 `view`（此前硬写 `{}`，fig 的姿态一直空转），measure 的 args 加 `structure`；draw args 在有 `relation` 时加键（没有就不写，不塞 `null`）；`buildStage` 新增骨名校验——`pose:<骨>` 与 `derive.from/to` 必须在原型的 `pose:<骨>` 能力表里，写错一个骨名当场报错并点名骨与原型。
- `runtime/conflict.ts`：`writesOf(action, params?)` —— `derive` 的冲突键细到 `structure:<to>`（此前是整组 `structure`，与 `pose:<骨>` 的键不相交，**同刻派生+转骨会漏报**）；`conflictsOf` 两处调用带上 `params`。
- 测试：新增 `tests/unit/verbs-extra.test.ts` 22 条（schema 5 / morph 3 / pose 2 / derive 2 / point 2 / 冲突 3 / 加载期 3 / 画布 2）；`ledger.test` 两条 `toEqual` 补 `structure/relation`，`pending` 用例从 `morph/derive` 换成 `vanish/pulse`（前者已实现，后者仍是表外）。

**为什么**
- todo-6 要"七动词覆盖"。但 `derive` 的来源是 `structure` 里的当前角度，而唯一能写出非零角度的动作是 `pose:<骨>`——**不接 pose，derive 只能派生 0**，是个永远空转的动词。所以 pose 是 B5a 的前提，不是范围外。
- `point` 没有任何渲染面（arch-1.6：relation 归 B8）。所以口径定成"进账本 + 进 `callHash`"，`style` 不收——收了没人读就是"校验通过但没生效"。
- `morph` 对 `engine:'fig'` 的原型**画面不变**：`measureFig` 只吃原型几何，不吃实例尺寸。有可见效果的是程序化原型（`measure(box)`，如 `spark`）。这条写清是为了不让人在 B5b 用 card 演示 morph 然后怀疑实现坏了。

**怎么验的**

```
npx vitest run tests/unit/verbs-extra.test.ts  → 22 passed
pnpm check                                      → 35 文件 / 356 passed，exit 0
node tools/probe.mjs --at 2.6 --shot docs/shots/b5a-base-t26.png
    → callHash=0693b69317f808d1
node tools/probe.mjs --project projects/.probe-verbs --at 2.6 --shot docs/shots/b5a-pose-t26.png
    → callHash=282896ebb6f4f7f5（副本给 A 加了 pose:root 30°/1s）
```

撞红一次（两处同改）：`applyDerive` 的 `source = 0`（不读来源骨）+ `measureInstance` 的 `structure: {}`（不传求值结果）→ 3 条红：`来源已经是 90`、`edit 视为已完成`、`pose 改变盒子`。第一条证明"派生真的读了 structure"，第三条证明"structure 真的走到了画布的盒子上"。

图：`b5a-base-t26.png`（卡片正放）vs `b5a-pose-t26.png`（绕 root 转 30°，文字不动）——同一 t、同一份 clip，只多一条 `pose:root`。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `pose` 参数 schema 住哪 | `contract/schema/fig.ts` 的 `PoseActionParamsSchema` | `contract/schema/verbs.ts` 的 `PoseParamsSchema`（check-layers：fig.ts 是引擎私有区，求值器读不到） |
| `morph` 收哪些分量 | 草案 `{ w?, h?, r? }` | 只收 `w/h`；`r` 不接（实例级 shape 的 schema 不存在，圆角归原型 `paint.radius`） |
| `point` 的 `style` | 草案有 `style?` | 不收（无消费方，收=静默忽略） |
| `derive` 的 from/to | 草案 `cell:2` / `cell:3` | **骨 id**（`structure` 本来就是 `骨id → 增量度`，没有"格子"这个命名空间） |
| `derive` 的冲突键 | 整组 `structure` | `structure:<to>`，与 `pose:<骨>` 同键 |
| measure 的 args | `{ box, spec }` | `{ box, structure, spec }` |
| `InstanceView.structure` 的来源 | 硬写 `{}`（B1 的债） | `state.structure`（求值结果） |

**下一步**：B5b——三段 clip（`intro` / `body` / `outro`）+ `exit: cut | fade` 的连放断言。**注意**：card/text 各只有一根骨（`root`），要拍 `derive` 的可见效果得先给某个原型加第二根骨（素材数据，不是架构改动）。

---

## #034 · 2026-12-11 · B4 收工反思：五条验收逐条给证据 + 五问自评（含 3 条待办）

**做了什么**
- `docs/todos/todo-5.md` 阶段三从五个空问题改成"验收证据表 + 五问自评 + 统计"；阶段一待验假设 4（单 key 直接返回）标为已验（`cam.test` 用 `toBe` 钉引用同一性），假设 3（depth）同步标为 B4d 已验。
- 五问的答案落到可核的数上：`host/cam` 的跨区 import 只 `sceneStore`（字段 `scene/root/loading/error`，无选中态）+ `useSceneLoad/useStage/readRoot/targetOf`；全 `host/cam` grep `timelineStore|drawStore|rigStore` **零命中**。
- 行数实测：`framing` 64 / `render` 242 / `cam` 47 / `mask` 54 / `fit` 39 / `CamDock` 98 / `CamShell` 164 / `WorldView` 107 / `world` 119 / `commands` 44 / `state` 19。
- 记下 3 条待办（不是本批范围）：① `render.ts` 已有 **8 个导出**，等于 `check-size` 上限，再加一个函数就红；② 输出尺寸被 **5 处** `layoutOf(..., stage.project.output)` 各读一次（`render` 3、`CamShell` 84、`WorldView` 43），做"预览低分辨率"要一起改，建议收敛成 `layoutOfStage`；③ `keys[0]` 还有 2 处非取景用途（`patchCam.ts:75` 判至少留一个 key、`CamShell.tsx:84` 初始视口 fallback）。

**为什么**
- 收工条件写在 todo-5 段表：五条验收 + 五问逐条答。没有证据的"过"不算过，所以每条验收都指到具体的 `it` 名或实测 hash/图。
- 五问里第 1、3、4 问的答案会直接决定下一批的改法（手算常量的风险面、`layoutOf` 的 5 个点、`render.ts` 的导出上限），不写下来下一批会重新踩。

**怎么验的**

```
pnpm check   → 34 文件 / 333 passed，exit 0（B4d 提交后复跑，文档未改代码）
git log --oneline -6
  f9591f7 feat(runtime): depth 视差…
  b3c1dbd feat(runtime): B4c…
  0ebf789 feat(runtime): B4b…
  e966ac9 feat(runtime): B4a…
  2f3deb7 docs: B4 前置…
  bca28e7 docs: B3 反思…
```

**口径**：无变更。

**自评（不看过程看数）**：B4 全程撞红 6 次（B4a 2 / B4b 2 / B4c 1 / B4d 1），我自己算错期望值 3 次，看图后改数值口径 2 处。0 次"测试不过就改实现"。**最差的一处**：`worldOf` 留白 0.05 与蒙版 0.72 是先写数再看图，两个数都没有推导，返工一次。**最有价值的一处**：B4 前置发现 `callHash` 不含 cam，否则验收 2 会一直假绿。

**下一步**：`change.log` 已 900+ 行，按规则 7 拆批（#000–#010 已在 `docs/logs/change-log-b0.md`，本次该搬 #011–#024 左右）→ 再开 B5。

---

## #033 · 2026-12-11 · B4d（补段，todo-5 段表未列）：`depth` 视差 —— 一个实例一层取景

**做了什么**
- `contract/schema/verbs.ts`：`AppearParamsSchema` 加 `depth: z.number().min(0).max(1).optional()`（单值，不成对，不进 `SEED_PAIRS`）。
- `runtime/evaluate.ts`：`InstanceState` / `Acc` 加 `depth`，`applyAppear` 写 `params.depth ?? 1`，carry 进来的实例默认 1，出口 push。
- `contract/types.ts`：`InstanceView` 加 `depth`（排在 `focus` 与 `z` 之间）。
- `runtime/framing.ts`：新增 `parallaxCam(base, cam, depth)`——`depth=1` 原样返回 `cam`（同引用），`0` 原样返回 `base`，中间逐分量线性，越界抛。用"取景插值"而不是 R5 的 `z = 1 + (zoom−1)*depth`：两端等价、`toScreen` 一行不改、缩放与位移同一个数。
- `runtime/render.ts`：`render` 从"一次 setTransform"改成**逐实例** `save → translate → scale → alpha → draw → restore`，每个实例取 `parallaxCam(该段起始 key, 当前取景, view.depth)` 再各自 `layoutOf`；`measureInstance` 与 draw args 带上 `depth`；`screenBoxOf` 加第 5 参 `depth = 1` 走同一条 `parallaxCam`。
- `host/app/canvas/island.ts`：命中测试传 `view.depth`（屏幕盒必须与画出来的那一份取景一致）。
- 测试：新增 `tests/unit/parallax.test.ts` 12 条；`ledger` 3 处 `toEqual` 补 `depth: 1`；`verbs` 的"schema 没有表外数值字段"把 `depth` 记进 known（并注明它是单值、由 `applyAppear` 直接读）；`fig` / `code-engine` / `schema/demo` 的手写 View 夹具补 `depth: 1`。

**为什么**
- arch-3 F2 第 4 条：`depth` 属实例属性、默认 1、**不进世界盒、不进 z 序**。所以它只能改 world→screen 的最后一步，不能进 `box`、不能改绘制顺序。
- 逐实例变换是这条口径的直接后果：两个实例在同一帧可以看不同的取景，就不能再有一份共享的变换。`depth=1` 时每个实例算出的取景都等于整体取景，数值与 B4c 完全一致——旧的单实例画面不受影响。

**怎么验的**

```
npx vitest run tests/unit/parallax.test.ts   → 12 passed
pnpm check                                   → 333 passed / 34 文件，exit 0
node tools/probe.mjs --at 1 --shot docs/shots/b4d-play-t1.png
    → frames=1 t=1.000 callHash=dc998c7c34cfe204 · 跨页面同 t 同 hash ✓
node tools/probe.mjs --project projects/.probe-depth --at 2.6 --shot docs/shots/b4d-depth-t26.png
    → callHash=57335c6ff3ef97e6（卡片 depth 0）
node tools/probe.mjs --project projects/.probe-depth --at 2.6 --shot docs/shots/b4d-depthoff-t26.png
    → callHash=9583f3ed69485cc3（同 clip 去掉 depth）
```

撞红一次（两处同时改，一次跑）：`render` 里 `pCam = camRect`（不乘 depth）+ `evaluate` 里 `state.depth = 1`（不读 params）→ 3 条红：`写 0 → 0`、`同一 t 只改 depth…callHash 必须不同`、`A 不跟（translate 960,540 / scale 1）`。两条 `screenBoxOf` 用例仍绿——它们只证换算公式，不证 `render` 的接线，这一点由第三条 ops 断言覆盖。

图（三张同 t=2.6 / t=1 对照）：
- `b4d-play-t1.png`：没写 `depth` 的 demo，构图与 `b4c-play-t1.png` 一致（逐实例变换没改画面）。
- `b4d-depth-t26.png`：`.probe-depth` 副本（cam at0 1920×1080 → at1.5 960×540，卡片 `depth: 0`）。卡片保持 320×200 留在原位，文字（默认 depth 1）放大到满宽——**同一帧两种取景**。
- `b4d-depthoff-t26.png`：同副本删掉 `depth`，卡片跟着推镜变成 640×400 并压住文字——证明上一张的"不动"不是画面本来如此。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `depth` 存在哪 | 无 | `appear.params.depth`（0..1，可选，默认 1）→ `InstanceState.depth` → `InstanceView.depth` → draw args |
| world→screen | 一次整体 `setTransform`，全部实例共用 | **逐实例**：`parallaxCam(该段起始 key, 当前取景, depth)` + 各自 `layoutOf`；`depth=1` 数值等价旧路径 |
| 视差公式 | R5 `z = 1 + (zoom−1)*depth`（draw 侧） | 取景插值 `parallaxCam`（runtime 侧）；depth 0/1 两端与 R5 等价，中间不再有第二份缩放公式 |
| `callHash` | 不含 `depth` | draw args 多 `depth`。demo t=1 的 hash `873c9ef67672e6b4` → `dc998c7c34cfe204`：**画面逐像素相同，只是入参多了一个字段** |
| `screenBoxOf` | 4 参 | 第 5 参 `depth = 1`；`island.hit` 传 `view.depth` |
| Clip 层负例 | — | `Behavior.params` 不锁结构（B1 决定），`depth` 越界由**求值期** `AppearParamsSchema` 抛（`parallax.test` 有对应用例），不在 `negative.test` 加 fixture |

**下一步**：B4 收工反思（todo-5 阶段三的五问 + 五条验收逐条给证据）→ 台账按规则 7 拆批（已 700+ 行）。

---

## #032 · 2026-12-11 · B4c：锁定比例 + 越界露工程底色（`render` 从"不清屏"改成"先铺底"）

**做了什么**
- `runtime/render.ts`：`render` 在 translate 之前铺一层整块输出底色（`opts.fill ?? project.background`）。屏幕坐标、整块 `layout.out`，所以它永远是"整块画面"。
- `host/cam/world.ts`：`resizeRect` 第四参从 `min: number` 换成 `ResizeOpts { min?, aspect? }`。给了 `aspect` 就**只等比**：先自由算 w/h，取相对变化更大的一边为准反推另一边，再按 handle 贴回对角；`dx=dy=0` 时原样返回（锁定 ≠ 强制矫正一个本来不是该比例的框）。
- `host/cam/{useViewportDrag.ts,WorldView.tsx}` 透传 `aspect`；`CamShell.tsx` 从 `project.framing.lock` 决定给不给（demo 是 `lock: true, aspect: 16/9`，所以摄像页默认拖角等比）。
- 测试：`frame` 21（新增"越界时底色照铺、世界原点被推到 −100000"）、`cam-world` 17（新增 3 条锁定）、`cam-drag` 5（新增一条"锁定 + 拖 se 角，左上角不动、比例 16/9"）。

**为什么**
- 验收 5 要的是"露工程底色而不是白"：以前 `render` 根本不清屏，成片底色 = 宿主背景（play 页是 body、app 页是 `.stage` 的 `#0b0b0f`）。底色是画面的一部分，归 runtime。
- 验收 4 要的是"lock 时拖角只等比，误差 < 1e-6"：只有一次除法，`toBeCloseTo(16/9, 9)` 能过。
- `resizeRect` 的 `min` 改成对象是因为第三个约束（aspect）迟早要来；先加参数再加第五个参数会让调用点读不懂。

**怎么验的**

```
pnpm check                              → 322 passed / 33 文件，exit 0
node tools/probe.mjs --at 1 --shot docs/shots/b4c-play-t1.png
                                        → frames=1 t=1.000 callHash=873c9ef67672e6b4 · 跨页面同 t 同 hash ✓
```

撞红一次：`resizeRect` 里把 aspect 分支改成 `if (false)` → "锁了宽高比…左上角不动" 1 failed。

图：`b4c-play-t1.png` 整屏 `#101014`（工程底色），卡片位置与 `b4-play-after.png` 一致——**铺底没改构图**。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `render` 是否清屏 | 不清，底色 = 宿主/浏览器背景（app 页 `.stage` 的 `#0b0b0f`） | **先铺 `project.background` 整块**；app 页画面底色因此从 `#0b0b0f` 变成 `#101014`（demo 的值） |
| `resizeRect` 第 4 参 | `min = 1`（数字） | `ResizeOpts { min?, aspect? }`；`aspect` 是 `w/h` |

**下一步**：`depth` 视差（R5，todo-5 段表没列，作为 B4c 之后的补段）→ 然后 B4 收工反思（五条验收 + 五问）。

---

## #031 · 2026-12-11 · B4b：蒙版四块 + 摄像页能开能拖能落盘（`host/cam` 从占位变成一页）

**做了什么**
- `runtime/mask.ts`：`maskRects(world, view)` —— 世界 − 视口 = 上/下/左/右四块，零尺寸丢、无交集返回 `[world]`、世界非正抛错。
- `runtime/fit.ts`：`fit(boxes, pad)`（`pad` 是**世界单位**）+ `union` 别名；空输入与负 pad 都抛。
- `runtime/render.ts`：`camOf / frameAt / layoutFor / render / screenBoxOf` 加可选 `cam` 覆盖——拖视口时的编辑预览，不写盘、不进 clip，hash 照样吃这个覆盖值。
- `host/cam/patchCam.ts`：`patchCamKey / addCamKey / delCamKey / keyAtOf`。键用 `at`（下标加删会错位）；改矩形不动 `at`；至少留一个 key。
- `host/cam/{commit.ts,hooks/useEditCam.ts}`：`applyCamEdit → postDoc → validate → 换 store`，与 B3c 同一条链，但**不复用 `host/app/commit.ts`**（可拆性）。
- `host/cam/{state.ts,commands.ts}`：`camStore`（t / playing / keyAt / drag）+ 4 条会话命令；`CamEdit` 只立类型，写盘在 hook。
- `host/cam/world.ts`：`worldOf`（实例 ∪ 视口 + 留白）、`handleAt`（角优先）、`resizeRect`（对角固定、钳 min）、`moveRect`、`worldDelta`（像素→世界只此一处）。
- `host/cam/{mask.ts,useWorldPaint.ts,useViewportDrag.ts,WorldView.tsx}`：世界层走上屏同一条 `render`；蒙版层四块压暗 + 描边；4 个角手柄是 DOM（命中不自己实现）；拖动只预览、松手才提交。
- `host/cam/{CamDock.tsx,CamShell.tsx,main.tsx,index.html}` + `host/components/widgets/KeyTrack.tsx`；`vite.config.ts` 的 build input 加 `cam`。
- `tools/probe.mjs`：`IS_CAM`——cam 页也带 `?root=`，帧数地板从 30 降到 1（这一页默认暂停，只画挂载那一帧）。

**为什么**
- 蒙版不用 `destination-out`：世界与视口都是矩形，差集就是四块，四数 `fillRect` 且能单测（todo-5 假设 1）。
- **`overview` 只在 stage 变时算**：拖动中重算会让画面"边拖边缩放"，拖 10 px 画面跳一段。
- **编辑单位是 key**：暂停时视口框 = 选中关键帧的矩形（拖动所见即所得），播放时框随 `t` 插值只作预览。否则 `t` 落在两 key 之间时，拖完松手画面会跳到"新 key 的插值"，等于白拖。
- 摄像页自己的 `camStore`，不 import `timelineStore`：arch-5 I2 第 5 条（删 cam 绘画区仍能跑）靠这条守住。

**怎么验的**

```
pnpm check                          → 317 passed / 33 文件，exit 0
node tools/probe.mjs --page host/cam/index.html --at 1 --shot docs/shots/b4b-cam-t1.png
                                    → frames=1 mounts=1 t=1.000 callHash=1f4ee12ccc05a515 · 跨页面同 t 同 hash ✓
```

撞红两次（真红，改回即绿）：
1. `patchCamKey` 忽略新 rect（`rect: key.rect`）→ `cam-to-file` 1 failed + `patch-cam` 1 failed。
2. `useViewportDrag` 的 pointerup 去掉 `onPreview(null)` → `cam-drag` 2 failed（"松手不收预览"、"只按不拖"）。

看图（`docs/shots/b4b-cam-t1.png`）：左侧世界视图里视口框是青色描边 + 四角手柄，框外压暗、框内正常，卡片在框内；右侧是关键帧列表 + x/y/w/h 四个数；底部关键帧轨 0s 一个块 + 播放头在 1s。
单测：`mask` 6 / `fit` 8 / `cam-world` 14 / `patch-cam` 11 / `cam-drag` 4 / `cam-to-file` 5。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| 世界视图留白（`worldOf` 默认 ratio） | 0.05 | **0.2**。0.05 时视口框贴着画面边，"框外压暗"看着像一条描边，首张截图里蒙版等于没画 |
| `MASK_COLOR` | `rgba(6,6,10,0.72)` | `rgba(0,0,0,0.78)`。同一条：成片底色 `#0b0b0f` 在 0.72 下只暗 8/255，肉眼分不出 |
| 摄像页探针帧数地板 | 30（放映页口径） | **1**（cam 页默认暂停，只画挂载那一帧） |

**下一步**：B4c——锁定比例（拖角只等比）、越界露 `project.background`、`depth` 视差（R5），然后反思五问。

---
