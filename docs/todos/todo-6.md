# todo-6 · B5 最小片（01-05 → 01-08，4 天）

> 正式版。草稿见 `draft-B5.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**三段连放 + 基线网 + 双击可跑**。这一批之后，anim 那边的逻辑才算有了落点。

---

## background（来自 draw 的实测）

1. **基线必须在 `edit:false` 下生成**：draw 编辑时按"入场已完成"画（R6 / arch-1.7 D11）。用编辑态出基线，基线永远全构图，片子播出来缺入场，而门禁是绿的。
2. **构图靠落点，不靠像素**：draw 用 32 个落点 + 一行指令摆位（R12）。落点表已经在 `project.slots`（B2 落地）。
3. **编译是"把 fetch 变内联"**：draw 的 `import_svg.py` 早在做同一件事——构建期生成 `.js`，"同步加载、无 fetch、`file://` 也能跑"（`docs/骨架与图形.md` §2.2）。
4. **产物是目录，不设内联阈值**（arch-2 E12.4）。

---

## 要动的文件

```
projects/demo/project.json         3 个 clips 的顺序 + output + framing + slots + background
projects/demo/clips/{intro,body,outro}.json
projects/demo/prototypes/card/proto.json
projects/demo/prototypes/text/proto.json   （kind:'text'，仍是 engine:'fig'）

runtime/evaluate.ts                补 morph / derive / point 三个动词
runtime/render.ts                  七动词全通

tools/compile.mjs                  读工程 → 校验 → 生成 dist/film.js + dist/index.html
tools/check-baseline.mjs           跑基线表，逐帧比 callHash，失败打印首处差异的 DrawCall
tests/baseline/demo.json           基线表（≥20 帧）
debt.json                          首次落数

package.json                       "build:film": "node tools/compile.mjs projects/demo --out dist"
```

---

## 数据结构形状

```ts
// 剩余三个动词
//   morph  { to: { w?, h?, r? }, ease? }        // 写 shape
//   derive { from: 'cell:2', to: 'cell:3' }     // 写 structure
//   point  { target: string | {x,y}, style? }   // 写 relation

// 缝（E13）
Clip.exit = { kind:'cut' } | { kind:'fade', dur: Secs }

// 基线
Baseline = { clip: ClipId, frames: [{ t: Secs, callHash: string }] }
```

`dist/` 产物：`index.html`（零 `fetch`）+ `film.js`（文档编译成 `const`）+ `media/`（相对路径）。

---

## 验收怎么跑

```bash
npm run build:film
npx vitest run tests/unit
node tools/check-baseline.mjs tests/baseline/demo.json
node tools/probe.mjs dist/index.html
```

1. **连放无跳变**：上一段末帧与下一段首帧，在缝为 `cut` 时实例盒子逐个 deep equal（`fade` 时比 alpha 端点）；
2. **基线全绿**：≥20 帧 `callHash` 与表一致，且表是在 `edit:false` 下生成的；
3. **双击能开**：`dist/index.html` 直接 `file://` 打开无 pageerror，首帧 `callHash` 与开发态一致；
4. **零 fetch**：`grep -c "fetch(" dist/` 为 0；
5. **七动词覆盖**：`grep` 一遍三个 clip，七个 `action` 各出现 ≥1 次。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 0.5 | 核 `framing` 是否依赖 DOM 尺寸；读 R6/R12 原文；假设表填完 | — |
| a 三动词 | 0.5 | `morph` / `derive` / `point` | `npx vitest run tests/unit/verbs` |
| b 片子与缝 | 0.5 | 3 个 clip + `exit: cut/fade` + 连放断言 | `npx vitest run tests/integration/seam` |
| c 编译与基线 | 1 | `compile.mjs` 产出可开的 `dist/` + `check-baseline` 能红能绿 + `debt` 落数 | `npm run build:film && node tools/check-baseline.mjs` |
| 反思 | 1.5 | 五条验收；`docs/第一部片.md`；五问逐条答 | — |

> 估算约 900 行。b 段若 D2 结束还差一段 clip，**只拍 2 段**（intro→outro），不要砍 c 段——基线网砍掉，这一批就只剩"能播"，那 B1 已经有了。

---

## 风险

1. **4 天要交三件（片子 + 编译 + 基线网），最容易砍的是片子质量。** 按 T6 的顺序砍：先砍成 2 段，不要砍基线网。
2. **`check-baseline` 只会绿不会红。** 必须做一次"故意改坏一帧"的验证，否则又一个 R22。
3. **`compile.mjs` 容易变成第二个渲染器。** 它只做四件事（读、校验、内联、写），任何"顺手在那算点东西"都是把两份实现塞进产物。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| 基线帧取哪 20 帧 | 每段首帧、末帧、每个 `appear` 完成时刻、加 4 个随机 t（种子固定） | D3 |
| `dist/film.js` 用 ESM 还是 IIFE | ESM + `<script type="module">`（`file://` 下 module 有 CORS 限制 → 若被拦，退回单文件 IIFE） | D2 |
| `dist` 里 `media/` 什么时候出现 | B5 只用文字与卡，没有媒体；先留空目录与相对路径规则 | D2 |

---

## 已知坑

1. **"三段连放无跳变"要可断言。** 定义成"末帧/首帧在缝处相同"，不是"看起来不闪"。
2. **基线表在 clip 定稿后生成。** 先出表后改片，等于让基线追着代码跑——那是"改断言让测试过"的变体。
3. **缝不改任何一段的行为。** 一旦有人往缝里塞"跨段位移补偿"，它就不再是缝，是隐形的一段。
4. **七动词各用一次不是形式。** 少一个，那条求值路径就没被任何片子走过，它会在剪辑阶段炸。
5. **`file://` 下 ESM 可能被 CORS 拦。** 先试 module，被拦就换单文件 IIFE——这是产物形态问题，不是架构问题，别在这上面纠结一整天。

---

## 阶段一 · 前置分析（D1 半天）

**结论（2026-12-11，B4 收工后做）**

1. **`runtime/` 能在无 DOM 的进程里跑全**。`grep 'window\.|document\.|navigator\.|devicePixelRatio|CanvasRenderingContext2D|requestAnimationFrame'` 在 `runtime/**` **零命中**；跨目录 import 只有 `../contract/*` 与 `./round.ts`。所以基线脚本可以直接用 runtime，不需要浏览器，也不需要再写一份"服务器侧渲染"。
2. **Node 22.23 能直接 import `.ts`，不必引 tsx/ts-node、也不必先 tsc 出 js**。实测 `node --experimental-strip-types` 下：`import('./runtime/render.ts')` 拿到 8 个导出（`buildStage,camOf,clipAt,frameAt,layoutFor,ledgerOf,render,screenBoxOf`），`import('./contract/schema/index.ts')` 的 `ProjectSchema.safeParse` 可用，`layoutOf` 直接算出 `scale: 2`。**约束**：脚本要带 `--experimental-strip-types`（写进 npm script）；不能用 enum / namespace / 参数属性（项目现在没有）；这是 experimental API，Node 大版本升级要复测。
3. **假设 3 当场推翻：`file://` 下外部 `type="module"` 被 CORS 拦，不执行。** 实测三态（Edge headless，`--virtual-time-budget=3000 --dump-dom`，同一 HTML）：
   - 内联 `<script type="module">` → **执行**（`inline-ok`）
   - 外部 `<script type="module" src="./mod.js">` → **不执行**（`ext-no`）
   - 外部 classic `<script src="./classic.js">` → **执行**（`classic-ok`）

   所以 todo-6 待确定点里"ESM + `<script type="module">`，被拦退 IIFE"的默认建议**不成立**，直接定：`dist/film.js` 是 **classic IIFE**（无 `import`/`export`），`index.html` 用 `<script src="./film.js">` 加载。产物形态仍是 E12.4 的目录（`index.html` + `film.js` + `media/`），只换加载方式，不引入"单文件模式"。
4. **打包器不新增依赖**：仓库没有 esbuild/rollup 的直接依赖，但 `vite` 是直依赖 → `tools/compile.mjs` 用 `vite.build({ build: { lib: { entry, formats: ['iife'], name }, outDir } })` 出 `film.js`。**`compile.mjs` 只做四件事（读、校验、打包、写）**，任何"顺手算点东西"都会变成第二个渲染器（风险 3）。
5. **素材现状与一条语义修正**：demo 现在只有 `intro` 一个 clip、四个动词（`appear/move/type/emphasize`）。要补的是 `morph/derive/point` + `body/outro` 两段。但 **`derive` 写 `structure`、`point` 写 `relation`，当前没有任何渲染面读 `relation`**（`fig` 只读 `structure` 里的骨 id）。因此本批"七动词覆盖"只能定成：**七个 `action` 都过求值、都进账本（不进 `pending`）、都进 `callHash`**；`derive` 的可见效果是"后续姿态可引用该骨"，`point` 的可见效果是**没有**。验收 5 若只 `grep` 到动词就算过，是假绿——必须同时断言"该动词不出现在 `ledger.pending`"。

| 要确认的 | 去哪看 |
|---|---|
| `framing` 能不能在无 DOM 的进程里跑 | 已查：`runtime/framing.ts` 无 `window`/`devicePixelRatio`，纯函数（结论 1） |
| 前五批实际交了什么 | 已查：contract 五份 schema + `runtime`（求值/取景/渲染/蒙版/fit）+ `writer` + `host`（app/play/cam）+ 34 文件 333 测试 |
| 参照处照抄还是改进 | `refs/draw-facts.md` R6（基线必须 `edit:false`，已由 D11 实现）、R12（命名落点，已在 `project.slots`）、`arch-2` E12.4（目录产物、零 fetch、不设阈值） |
| 编译入口与产物形态 | `arch-2` E15 第 4 条（生成 `dist/index.html`：零 fetch、媒体相对路径）；形态见结论 3 |

**本批待验假设**

1. [改判 · 可写但要改验收口径] 3 段 clip 能在本批写完——可行：三段共用 `card` / `text` 两个原型，只换落点与文案，不新增素材格式。但"七动词各用一次"里 `derive`/`point` 没有视觉消费方（结论 5），所以三段能写 ≠ 七个动词都有画面。D1 结束若只写完 1 段，按风险 1 切 2 段。
2. [未验] `callHash` 在 dev 与 dist 下一致——结构上成立（同一份 runtime、IIFE 不改数值、无 dev-only 分支），但**没有证据**。c 段判据：同一份 `tests/baseline/demo.json` 分别对 dev stage 与 `dist/index.html` 的首帧跑，两边的 hash 必须逐帧相等。
3. [已推翻 · 2026-12-11] `file://` + `<script type="module">` 不被 CORS 拦——**被拦**，见结论 3 的三态实测。产物改 classic IIFE。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 12-11 | a 段：`morph` / `derive` / `point` 三个 schema（strict，`morph` 不收 `r`、`point` 不收 `style`、`derive` 用骨 id）；`PoseParamsSchema` 从 fig.ts 搬到 verbs.ts；`evaluate` 加 `structure` / `relation` + 四个 apply（含 `pose:<骨>`）；`render` 传 structure 到 measure/draw args；`buildStage` 查骨名；`conflict` 的 `writesOf` 细到骨 | ① `derive` 的来源只有 `structure`，而唯一写 `structure` 的 `pose:<骨>` 没实现 → **derive 只能派生 0**；② check-layers 拦下 `evaluate.ts` 读 `contract/schema/fig.ts`；③ card/text 各只有一根 `root` 骨 → demo 里 `derive` 写不出合法参数 | ① 把 `pose:<骨>` 一起接上（B5a 的前提，不是范围外）；② `PoseActionParamsSchema` 搬进 `verbs.ts` 改名 `PoseParamsSchema`，fig 反过来引它；③ 记进待办：B5b 用 derive 前要先给一个原型加第二根骨（素材数据） |
| 12-11 | b 段：新增 `prototypes/badge`（唯一双骨原型：`root`+`flag`，`leaf` 挂 flag）、`clips/body.json`（3s/`cut`）、`clips/outro.json`（2s/`cut`），`project.json` 的 `clips`/`prototypes` 各扩一行；`tests/integration/seam.test.ts` 9 条（顺序 / 边界归属 / 不跨段延续 / cut 盒子相等 / fade alpha 两端 / 七动词覆盖 / bid 唯一）；六处"段数=1"的旧断言跟着改成数据事实 | ① fig 的 `card` 不吃实例 size，`spark` 的 `draw` 原先也只读中心点、尖刺长写死 28 → **morph 在 demo 里没有任何可见面**（画面纹丝不动，只有 hash 变）；② outro 的文字（4 字）整块落在白卡片里，`#e8e8ef` 白字白底 → **看不见** | ① 改 `spark/code.js`：`measure` 恒等、尖刺直径由盒子短边推导（`spec.len` 删掉），morph 变成可见的 120→280；`demo.test` 对应断言改 `{x:0,y:0,w:100,h:40}`；② outro 的文字 y 从 40 挪到 130（卡片底边之下），重拍确认 |
| 12-11 | c 段：`tools/compile.mjs`（读→校验→vite lib IIFE→写 `dist/index.html`+`film.js`+`media/`，`code.js` 内联进 `window.__FILM__.codes`）、`host/film/main.ts`（产物入口，不引 React，blob import 内联源码、`?t=` 定格、暴露 `__perf`）、`tools/check-baseline.mjs`（`--write` 生成 / 默认比对，红时打印 t 与当前 calls）、`tests/baseline/{intro,body,outro}.json` 共 25 帧、`tests/schema/baseline.test.ts`、`debt.json` 7 条；`probe` 对 `dist/` 与绝对 URL 走 `file://`、不起 writer/vite；`build:film` 带 `--experimental-strip-types`；`fs-export` 的"占位必须红"换成"正例出产物 + 缺 code.js 必须 500" | ① `node tools/probe.mjs --page dist/index.html` 经 vite 时报 `Cannot use import statement outside a module`（4 条 pageerror）；② `project.output` 从 5 处涨到 11 处、`render.ts` 值导出已是 8；③ 编译 263 KB（zod 打进产物） | ① 不让 dev server 参与产物验收——`dist/` 直接 `file://`，反而更贴"双击可开"；② debt 按实数落（output 11 处、render 8 导出、`keys[0]` 4 处其中 2 处合法）；③ 先接受，是否把校验拆出产物留到反思段 |

---

## 阶段三 · 收工反思（D3-D4，五问逐条答）

1. **夹具冒充逻辑**：基线表是不是"跑一遍存下来"当下限用的？`check-baseline` 做过一次"故意改坏 → 必须红"的验证吗？
2. **兼容层在长**（应为 0；`compile.mjs` 里若出现"开发态走 A、产物走 B"的分支，就是第二条渲染路径）：
3. **散弹式修改**：加一个新动词要动几处？（>4 处说明动词表不是单一真源）
4. **超 500 行还在加**：`evaluate.ts` 全量多长？要不要按动能拆成 `evaluate/{shape,time,text}.ts`。
5. **作废的假设**：
