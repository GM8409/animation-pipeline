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

| 要确认的 | 去哪看 |
|---|---|
| `framing` 能不能在无 DOM 的进程里跑 | `runtime/framing.ts` 有没有读 `window` / `devicePixelRatio` |
| 前五批实际交了什么 | `todo-1.md` … `todo-5.md` 的阶段二记录 |
| 参照处照抄还是改进 | `refs/draw-facts.md` R6（基线必须在 `edit:false` 下生成）、R12（落点）、`E:\github\anim\docs\骨架与图形.md` §2.2（构建期生成、零 fetch） |
| 编译入口与产物形态 | `arch-2.md` E12.4（不设内联阈值）、E13、E15 |

**本批待验假设**

1. [未验] 3 段 clip 能在本批写完（D1 结束只有 1 段 → 立刻切 2 段方案）；
2. [未验] `callHash` 在 dev 与 dist 下一致（没有 dev-only 的浮点或字体差异）；
3. [未验] `file://` + `<script type="module">` 不被 CORS 拦。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| | | | |

---

## 阶段三 · 收工反思（D3-D4，五问逐条答）

1. **夹具冒充逻辑**：基线表是不是"跑一遍存下来"当下限用的？`check-baseline` 做过一次"故意改坏 → 必须红"的验证吗？
2. **兼容层在长**（应为 0；`compile.mjs` 里若出现"开发态走 A、产物走 B"的分支，就是第二条渲染路径）：
3. **散弹式修改**：加一个新动词要动几处？（>4 处说明动词表不是单一真源）
4. **超 500 行还在加**：`evaluate.ts` 全量多长？要不要按动能拆成 `evaluate/{shape,time,text}.ts`。
5. **作废的假设**：
