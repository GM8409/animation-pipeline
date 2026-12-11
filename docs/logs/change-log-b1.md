# change.log · 拆分批（#011–#020，B1 后段 – B2c）

> 从 `change.log` 按 “超 400 行就按批拆” 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---
## #020 · 2026-12-11 · B2c：`drag.edge` 命令 + 刻度尺 + 零状态行为轨（happy-dom）

**做了什么**
- `host/commands.ts`（新）：`DragEdgeCommand = { type:'drag.edge', bid, dur }`——B2 只这一个命令，B3 的命令表在它上面长。
- `host/components/widgets/Scale.tsx`：`ticksOf(duration, step)`（整数步进，不吃浮点累加）+ `Scale`（刻度 + `beats` 竖线）。
- `host/components/widgets/BehaviorTrack.tsx`：块按 `at * pxPerSec` / `dur * pxPerSec` 定位；右端手柄 `pointerdown/move/up`。
- `tests/integration/track.test.tsx`（新，12 条，happy-dom）：渲染数 / 位置 / 宽度、拖右端算出的 `dur`、向左拖有下限、单向拖发多条、样式不变、`fetch` 没被调用、数组没被改；`ticksOf` 的 4 条与拍子定位。

**为什么**
- **零状态用 `dataset` 而不是 `useState`/`useRef`**（已知坑 3）：拖拽会话放在 DOM 上，React 不参与中间帧。好处是可验证——"拖 3 次发 3 条命令、块宽度没变"这条用例只有在组件不自己渲染中间态时才成立。
- **组件不发请求**：它不知道 op/writer 存在。测试里把 `fetch` 替换成"一调就炸"，谁以后往组件里塞写盘，这条立刻红。
- **`pxPerSec` 只有一个来源**：刻度与块共用，两处各算一次就会差一像素——那种错只在某些缩放看得见。
- **happy-dom 只给这一组**（风险 3）：全局仍是 `node`；代价是 `pnpm check` 从 3.5 s 涨到 10.4 s（happy-dom 每文件初始化 ~7 s），再加一个 dom 文件就会翻倍，记在 todo-3。

**怎么验的**

```
npx vitest run tests/integration/track   → 12 passed
（撞红：去掉 `Math.max(minDur, …)` → "向左拖不会给出非正时长"红；改回即绿）
pnpm check                               → exit 0，202 passed（17 文件），10.4 s
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| 命令表 | 只有 `host/app/commands.ts` 的占位（B3a） | 加 `host/commands.ts`：组件级命令（`drag.edge`）；app 层命令 B3a 再议是否 re-export |
| `pnpm check` 预算 | J1 的 20 s，实际 3.5 s | 实际 10.4 s（dom 组）。余量仍在，但下一次加 dom 文件要先看这条 |

**下一步**：B2 收工——验收四条逐条跑（落盘生效 / 冲突可读 / 组件纯 / 落点可用）里，前两条与第四条已在 a/b 段有断言，"落盘生效"要 `POST /op`，那是 B3a；所以这一批的收尾反思只答五问，不假装跑了 op。

---

## #019 · 2026-12-11 · B2b：命名落点 + 同刻冲突检测（半开区间 / 细到骨）

**做了什么**
- `contract/schema/project.ts`：`SlotSchema`（`{id,x,y}`）+ `slots?`（含 id 唯一校验）+ `DEFAULT_SLOTS`（8 列 × 4 行 = 32 个，A1…H4，不写进文件）。
- `contract/schema/verbs.ts`：`move.params.to` 支持 `{ slot, dx?, dy? }`；`dx/dy` 必须成对且只跟 `slot` 一起用。
- `runtime/conflict.ts`（新）：`writesOf`（D7 表 + `pose:<骨>` 细到骨 + 未知能力 `judged:false`）、`conflictsOf`（分桶 + 按 `at` 排序扫描）、`ConflictError`（带 `conflicts`）、`assertNoConflicts`、`unjudgedActions`。
- `runtime/slots.ts`（新）：`slotsOf`（缺省 32 个）、`slotAt`、`resolveTo`（slot + 偏移，报错点名 bid）、`assertSlots`（加载期）。
- `runtime/evaluate.ts`：`evaluateAt` 收 `slots`，`applyMove` 走 `resolveTo`。
- `runtime/render.ts`：`buildStage` 每个 clip 调 `assertNoConflicts` + `assertSlots`；`frameAt` 把 `slotsOf(project)` 传给求值。
- `tests/unit/conflict.test.ts`（新，18 条）：writes 解析、该报的四类、**不该报的三类（端点相接 / 不同组并行 / 两只手不同骨）**、落点解析与偏移、换 slots 跟着变。

**为什么**
- **半开区间**：`appear` 结束在 0.4、`move` 从 0.4 开始是最常见的衔接，闭区间判会把所有自然衔接拒掉。
- **细到骨**：`structure` 整组判，"两只手同刻各转各的"会红——那是编舞的常态（todo-3 前置发现 3）。
- **加载期算一次**：冲突只跟 clip 有关、与 t 无关；放进每帧 `buildLedger` 就是 O(n²)×60fps，而且把"文档错了"报成"这一帧算不出来"。
- **`slots` 缺省不进文件**：32 个是编辑器的网格，不是作者的数据；作者真按 C4 排了才需要落盘（B3 的 op 决定）。
- **未知能力不判冲突也不静默**：`pulse` 这类名字的 writes 只有素材自己知道，进 `unjudgedActions` 列出来，免得"没报错"被当成"检查过了"。

**怎么验的**

```
npx vitest run tests/unit/conflict   → 18 passed
（撞红：把 `b.at >= end` 改成 `b.at > end`（闭区间）→ "端点相接不算冲突"红；改回即绿）
pnpm check                           → exit 0，190 passed（16 文件），3.5 s
node tools/probe.mjs                 → ok，frames=70，callHash=93049c60f24a3224（demo 无冲突，放映不受影响）
```

**第一次撞红没红，改完才红——这条比功能本身值得记**

第一版写了两条并列判据：扫描时 `if (b.at >= endsAt(a)) break`，另有一个 `overlaps(a, b)` 做半开判断。把 `overlaps` 改成闭区间，**18 条一条都没红**——宽的判据先挡住了。删掉 `overlaps()`、只留一条 `b.at < end` 之后，闭区间一改就红。已写进 arch-6 ⑩ 第 3 条。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `Project` 字段 | B0 明确"没有 slots"（"实例表"的担忧） | `slots?`：纯坐标常量表，不引用实例、不随实例动；改动见本条目 |
| `move.params.to` | `{x,y}` 或 `{slot}` | 加 `dx?/dy?`（成对，只跟 slot） |
| 冲突报错体 | 未定 | `{ a: bid, b: bid, group }`，`group` 对姿态细到 `structure:<骨id>` |
| 负例 7 的多余键 | `slots` | `instances`（`slots` 已合法） |

**下一步**：c 段——`Scale` + `BehaviorTrack`（零状态、只发命令），dom 环境只给这一组，验收 `npx vitest run tests/integration/track`。

---

## #018 · 2026-12-11 · B2a：`type` / `emphasize` 求值 + `content` 通道（第四条）

**做了什么**
- `contract/schema/verbs.ts`：`TypeParamsSchema`（只收 `text`）、`EmphasizeParamsSchema`（只收 `level` 0..1）；`IMPLEMENTED_VERBS` 扩到四个动词；`isImplementedVerb` 改成查表。
- `contract/types.ts`：`InstanceView` 加 `content`（`{ text?: string }`）；新增 `VERB_WRITES`（D7 的表，b 段冲突检测用）。
- `runtime/evaluate.ts`：`applyType`（按码点切、`edit` 完成态）、`applyEmphasize`（从当前 `focus` 插到 `level`）；`InstanceState` 与出口带 `content`。
- `runtime/render.ts`：`InstanceView` 构造与 `draw` 的 `args` 都带 `content`（进 `callHash`）。
- `runtime/interpreters/fig.ts`：`paintPart` 收 `label`；`text` 部件用 `view.content.text` 覆盖原型文案，`''` 是"明确画空"、`undefined` 是"不覆盖"。
- `tests/unit/evaluate.test.ts`（新，13 条）：type 的码点切分（含 emoji 不切半个代理对）、两条 type 串接、edit 完成态、emphasize 的插值与累进、`level` 范围、writes 表两处一致。
- `tests/unit/fig.test.ts` 加 2 条：`content.text` 覆盖与空串不画；`tests/unit/frame.test.ts` 加 1 条端到端：`render` 真的把"一条可"画上去了（不是只改 `instances`）。
- demo `clips/intro.json`：`type` 的 `at` 从 1.2 改 1.0。
- `tools/probe.mjs`：`--at` 模式下 `--min-frames` 默认改 1。

**为什么**
- **`type` 不收 `speed`**：速度 = 字数 / `dur`，是派生量。参数里再收一份就是两个时间来源——与 `appear.params` 不收 `dur` 同一条理由（#013）。
- **`emphasize` 不收 `from`**：起点就是"这一刻的 `focus`"，求值器已有；再收一个就有两个起点。todo-3 原写 `{ level?, from?, to? }`，`to` 与 `level` 重复。
- **新增 `content` 通道，而不是塞进 `spec`**：`spec` 换一次等于换一个实例，逐字揭示是同一实例的时间过程；混一起"改一句话"与"换素材"在撤销栈里会变成同一件事（D6 第 2 条已补）。
- **demo 的 0.2 s 空窗**：`type` 原来 1.2 才开始，1.0–1.2 之间 `content` 是空的 → 退回原型文案「示例文字」，然后突然变成「一」。这是数据问题不是代码问题，改 `at` 到 1.0。
- **探针的假红**：`--at` 只画一帧，默认却要求 30 帧。默认值必须跟着模式走，否则每次定格验收都要手写 `--min-frames 1`，迟早有人写错成"这个模式本来就红"。

**怎么验的**

```
npx vitest run tests/unit/evaluate   → 13 passed
npx vitest run tests/unit/fig        → 21 passed（含 content 覆盖 / 空串）
npx vitest run tests/unit/frame      → 17 passed（含 render 端到端文字）
pnpm check                           → exit 0，171 passed（15 文件），3.6 s
node tools/probe.mjs                 → ok，frames=82，callHash=c9f8e3baafebc08f（比 #017 的 fdc165… 变了：type/emphasize 开始真生效）
node tools/probe.mjs --at 1.3        → ok，callHash=8bb6f80c8f2065fd · 跨页面同 t 同 hash
node tools/probe.mjs --at 2.5        → ok，callHash=c22e924f7fb19994
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `InstanceView` 的通道数 | 三个（`at` / `structure` / `spec`） | 四个，加 `content`；`focus` 一直是字段但到 B2 才有写入者（`emphasize`） |
| `appear`→`type`/`emphasize` 的账本 pending | `type` / `emphasize` 列在 pending | 只列 `vanish` / `morph` / `derive` / `point` |
| `type.params` | todo-3 写 `{ text, speed? }` | `{ text }`，speed 是派生量 |
| `emphasize.params` | todo-3 写 `{ level?, from?, to? }` | `{ level? }`（0..1，默认 1） |
| `type` 对 `code` 原型 | （未涉及） | 只进账本与 hash，画面不变：`draw(ctx,box,spec)` 还没有 content 参数，B5 扩签名 |

**下一步**：a 段的余下部分——`appear` 从 B1 的形态收进"一个动词一条函数"（已完成，形态即 `apply*`），以及把 `move` 的 `{slot}` 留到 b 段；b 段做 `slots` + 冲突检测 + 报错体。

---


---

## #017 · 2026-12-11 · B2 前置三件：出生初值收表 / 同刻次序 / 冲突粒度定案

**做了什么**
- `contract/schema/verbs.ts` 新增 `SEED_PAIRS`（`x↔y` 落 `at`、`w↔h` 落 `size`）。schema 的 `superRefine` 与 `runtime/evaluate.ts` 的初值写入都遍历这张表，不再各判一遍。
- `runtime/ledger.ts` 桶内排序加二级键 `VERB_RANK`（`appear` = 0，其余 = 1）：出生永远排在同刻的 `move` 之前。
- `contract/schema/fig.ts` `assertFig` 增第五条：骨 id 不许含 `:`。
- `tests/unit/verbs.test.ts`（新，4 条）：表与 schema shape 双向一致 + 成对缺失报到缺的那一个。
- `tests/unit/ledger.test.ts` 加 3 条：同刻 `appear`/`move` 两种文件顺序结果相同、账本把 `appear` 排前、同刻两条 `move` 仍按文件顺序（真冲突留给 b 段）。
- `tests/schema/negative.test.ts` 加 1 条：骨 id 含 `:` 报到 `bones[0].id`。
- `docs/todos/todo-3.md` 写前置发现 1–4，四条待验假设标注"要等 b 段"。

**为什么**
- **同刻 `move` 会被静默吃掉**：`applyMove` 第一句是 `if (!state.exists) return`，`exists` 只有 `appear` 设。文件里 `move` 写在 `appear` 前面时，那条行为整条消失，`pending` 里也不会有它。**冲突检测兜不住**——`appear` 的区间是 `[0.4,0.41)`、`move` 是 `[0.4,0.8)`，半开相邻不算相交。所以必须在账本层定次序，不能等 b 段。
- 同刻两条 `move` 不许靠排序掩盖：那是真冲突，要 b 段报出两条 `bid`。`VERB_RANK` 只给 `appear` 定 0，其余同权。
- 冲突粒度定 `structure:<骨id>`：整组判会把"两只手同刻各转各的"判成冲突，那是编舞最常见的并行。骨名从 `pose:<骨>` 的 action 名解析，所以骨 id 必须禁止 `:`——这条约束不等 b 段，现在就得在加载期拒。
- 字段表：B1 收工反思点名的唯一真散弹。加第五个字段（本批 `rotate0`、B4 `z`）只改一处。

**怎么验的**

```
npx vitest run tests/unit/verbs        → 4 passed
npx vitest run tests/unit/ledger       → 20 passed
（撞红：VERB_RANK 置空 → 20 条里红 2 条；改回即绿）
（撞红：SEED_PAIRS 加一个 schema 没有的字段 → 表/形状一致性那条红）
npx vitest run tests/schema            → 37 passed
pnpm check                             → exit 0，156 passed（14 文件），3.5 s
node tools/probe.mjs                   → ok，frames=86，callHash=fdc165fb641500a8（与改动前一致：这三件没动任何一帧）
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `buildLedger` 桶内排序 | 只按 `at`，同刻按文件顺序 | `at` → 动词次序（`appear` 先）→ 文件顺序 |
| 冲突粒度（B1 留的口） | `structure` 整组 | `structure:<骨id>`，报错体 `group: 'structure:root'` |
| `assertFig` 校验 | 四条（单根 / 父先出现 / `part.bone` 存在 / id 唯一） | 五条，加"骨 id 不许含 `:`" |
| 出生初值 | schema 与 evaluate 各判一次 | `SEED_PAIRS` 一份，测试守双向一致 |

**下一步**：a 段——`type` / `emphasize` 两个动词 + 求值接口收成"一个动词一条函数"的形态，`appear` 从 B1 迁入（迁完 B1 的断言会红一次，那是应该红）。

---

## #016 · 2026-12-11 · B1 收工反思：五问逐条自评；抓出一条自证断言并修掉；台账按批拆

**做了什么**
- `docs/todos/todo-2.md` 阶段三五问全部答完（逐条带证据、带提交号、带实测数），并补了"本轮顺带发现、未修"三条。
- `fig.test.ts` 加 `extentRecorder`（带仿射栈的 `Raster`：`rect` 时把四角过当前矩阵，算 draw 真发出去的像素范围）+ 三条用例：静止 / 根骨 90° / 子骨 90°，与 `measureFig` 比。
- 删掉 `fig.test.ts` 里 `drawFig` 的死 import（从 a 段留到现在，没人报）。
- `arch-6.md` 新增 ⑩「断言不许自证」、⑪「未启用的编译器开关」。
- `change.log` 按既定规则拆批：#000–#010 整段搬 `docs/logs/change-log-b0.md`（逐字未改），本文留 #011 起。

**为什么**
- **五问里第 1 问抓到了真问题。** `frame.test.ts` 头注释一直写着「`box` 相等 → measure 与 draw 没打架（风险 2）」，但 `InstanceView.box` **就是** `measureFig` 的输出——这条断言比的是同一段数学的两次调用。风险 2 要的证明，B1 从头到尾不存在。原来那条只是"确定性"，被当成了"一致性"。
- 夹具反推这件事**不成立**，证据是提交史：`intro.json` 里的两条 `appear`、`opacity:[0,1]`、`move` 落点在 `0495da6`（B0a）就写好了，那时 `evaluate.ts` 还不存在。c 段只补了 `proto`。但反向污染成立：`opacity` 是 demo 先这么写、契约跟着改（#013），所以是"文档 → 手写示意 → 契约"，不是"契约先行"。
- 散弹找到一处真的：出生初值四个字段在 `verbs.ts` 与 `evaluate.ts:58-59` 各判一次，加第五个字段就要改两处。已写进 B2 前置（收成字段表）。
- `evaluate.ts` 151 行、不产生 `Raster` 调用、不读 `proto` 内容 → 不是第二个渲染器；但 `focus`/`size` 两个占位字段和 B2 的 `type` 按字数改宽，是它变成渲染器的入口，已钉边界（量尺寸只许在 `render` 里）。

**怎么验的**

```
npx vitest run tests/unit/fig          → 19 passed
（撞红：把 fig.ts 的 raster.rect(box.x,…) 挪 1px → 19 条里红 4 条；改回即绿）
pnpm check                             → exit 0，148 passed（13 文件），3.6 s
单帧预算（临时用例，跑完删）            → frameAt 0.152 ms/帧；buildStage 0.005 ms/次
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `frame.test.ts` 头注释 | 「`box` 相等 → measure 与 draw 没打架」 | 删掉这句。`box` 只能证明"同一 t 同结果"；measure↔draw 的一致性由 `extentRecorder` 守 |
| `todo-2` 假设 4 | `pixelHash` 在 happy-dom 与 dev 一致 | **作废**：没有 `pixelHash`，`callHash` 哈希指令序列、不碰像素；像素级一致归 B5 基线图 |
| `change.log` 结构 | 单文件 599 行 | 拆两块：本文（#011 起）+ `docs/logs/change-log-b0.md`（#000–#010） |

**下一步**：B2 开工前置三件——① 出生初值收成字段表；② 同实例同刻两条行为的顺序用例（假设 1 只半验）；③ 定 `structure` 冲突粒度（整组 vs `structure:<骨id>`）。

---

## #015 · 2026-12-11 · c 段（二）：`play.html` + 画布宿主 + 时钟 + 真探针

**做了什么**
- `host/components/canvas/raster2d.ts`（新）：`Raster` → `CanvasRenderingContext2D` 的适配器。**host 层唯一知道 canvas 的地方。**
- `host/components/canvas/CanvasHost.tsx`：从占位变实现。画布元素只建一次（A7），`paint(raster)` 交给外部；`paintToken` 变了才重画。
- `host/play/clock.ts`：`createClock`——真实秒累加（不按"第几帧 × 1/60"），`now` / `requestFrame` 可注入，空格暂停。
- `host/play/main.ts`：`GET /scene` → 过三份 schema → `buildStage`（code.js 走 `/@fs` + blob 动态 import）→ 连播；`?t=` 是定格模式（只算一帧的 hash，给跨页面验收用）。页面只暴露 `__perf`。
- `host/play/index.html`：`#cv` 改成 `#root`（`createRoot(document.body)` 会把 `#cv` 一起清掉）；加 `data:` 图标，否则浏览器要 `/favicon.ico`，那个 404 会被探针记成 console.error。
- `tools/probe.mjs`：从占位变实现。writer + vite + 真浏览器（CDP over WebSocket，Node 22 自带 `WebSocket`），收 `Runtime.exceptionThrown` / `Log.entryAdded` / `__perf`。两种模式：连播（frames/mounts/报错）、`--at <t>`（两份独立文档同 t 比 hash）。**找不到浏览器就显式失败**，不许静默 exit 0。
- `vite.config.ts`：`define.__PROJECT_ROOT__`（放映页要按工程相对路径 import 工程里的 code.js）。
- `tools/project.mjs`：`resolveProject` 新增 `ignorePositionals`。
- `package.json` 的 `verify` 不变；探针两个模式分别跑。

**为什么**
- **探针一上来就抓到一个真 bug**：`vite --port 5188` 的 `5188` 被 `resolveProject` 当成位置参数（工程名），于是 `project.root` 变成 `<cwd>/5188`，`/@fs` 路径与 `fs.allow` 全错。这个 bug **单元测试永远抓不到**（测试从不经过 vite 的 argv），正是 R24 说的那类。修法是给 `resolveProject` 加 `ignorePositionals`，vite 侧显式传。
- **判据用"服务答了 HTTP"而不是"日志里出现 Local:"**：vite 的启动行带 ANSI 颜色，按词匹配会挂（第一版就挂在这里）。这是 R18 的同一条：判边界不能靠"看着一样"。
- **定格模式**：跨页面同 t 同 hash 这条验收，靠墙钟时间永远对不齐，所以给了 `?t=`。

**怎么验的**

```
node tools/probe.mjs                                    → ok：6 s，frames=65 mounts=1 t=1.092 callHash=89afdbdcf96e244b
node tools/probe.mjs --at 1.2 --duration 300             → ok：5 s，t=1.200 callHash=cd9ca16d48727e46 · 跨页面同 t 同 hash ✓
pnpm check                                              → exit 0，145 passed（13 文件），3.8 s
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `tools/probe.mjs` | 占位（`export {}`，静默 exit 0） | 真浏览器探针；**没浏览器就 exit 1** |
| J1 的 probe 预算 3 s | 3 s（指"开一次页面"） | 整轮 5–6 s（起 writer + vite + 浏览器）；页面观察窗口由 `--duration` 定，仍按秒级 |
| `host/play/index.html` | `<canvas id="cv">` | `<div id="root">`（React 挂载点）+ `data:` 图标 |

**下一步**：B1 的反思段（todo-2 阶段三五问逐条答 + `todo-2.md` 排期内节点收尾），然后进 B2。

---

## #014 · 2026-12-11 · c 段（一）：`frameAt` / `render` / `callHash` / 取景 + 实例与原型终于绑上了

**做了什么**
- **`appear.params.proto`（必填）+ `w`/`h`（可选）**：实例与原型之间第一次有了绑定点。没有它，`id` 只是个字符串，渲染时无从知道调哪份素材——B0 的 demo 里 `A` 与 `T:line1` 谁也找不到自己的原型，这是**文档层的真缺口**（todo-2 的 `appear.params` 表与 E13 的 Clip 形状都没写这件事）。
- `runtime/render.ts`：`buildStage`（原型 → 素材，加载期校验 `proto` 存在 / 多关键帧取景拒）、`clipAt`、`ledgerOf`、`frameAt`、`layoutFor`、`render`、`screenBoxOf`。顺序固定为 **measure → 换世界盒 → draw**。
- `runtime/hash.ts`：`canonical`（键排序的序列化）+ `hash64`（FNV-1a 64）+ `callHashOf`。
- `runtime/framing.ts`：`layoutOf`（letterbox，一条 `scale`）+ `toScreen`。
- `contract/types.ts`：`InstanceView.proto`、`Raster.alpha(value)`。
- demo 的 `clips/intro.json` 重写：两个实例都补 `appear`（card 从 -360 滑到 -160，text 在 1.0 入场），行为 4 → 5 条。
- `tests/unit/frame.test.ts` 16 条（盒子 / 纯度 / 编辑态 / render 指令 / hash / letterbox）。

**为什么**
- **先量后画**：盒子是位置的派生量。反过来（先画再量）会出现"画在 A、盒子在 B"，而选中框只在特定缩放下偏 2 px（todo-2 风险 2）。
- **`Raster` 加 `alpha`**：淡入靠整层不透明度，不靠改每个 paint 的颜色——否则每个画法都要自己实现一遍"半透明"。
- **`proto` 只能由 `appear` 给**：E13 明确"没有 Instance 文档"（B8 推论 1），实例在文件里的全部痕迹是 `Behavior.id`。所以"这是谁生出来的"必须写在出生那一条上；另造一张实例表就等于给可丢弃缓存发权威证书。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `callHash` 算法 | sha256（D10 原文） | FNV-1a 64（16 位 hex）：`crypto.subtle` 是异步的，而 `frameAt` 必须同步；哈希输入按 UTF-16 码元，不走 UTF-8 字节（`TextEncoder` 在 `lib: ES2022` 里没有声明） |
| `appear.params` | 无 `proto` | `proto` 必填；`w`/`h` 可选（fig 忽略，程序化原型当"给定的盒子") |
| `Raster` | 无 alpha | 增 `alpha(value)` |
| `InstanceView` | 无 proto | 增 `proto`（渲染时按它找素材） |

**怎么验的**

```
npx vitest run tests/unit/frame   → 16 passed
pnpm check                        → exit 0，145 passed（13 文件），3.7 s
```

**下一步**：c 段（二）：`host/components/CanvasHost.tsx`（`Raster` → 2D context 适配）+ `host/play/clock.ts` + `play.html` + 真 `tools/probe.mjs`，验收 `node tools/probe.mjs play.html`。

---

## #013 · 2026-12-11 · b 段：账本（只从 clip 重建）+ `appear` / `move` 求值 + `isolate:false`

**做了什么**
- `contract/schema/verbs.ts`（新）：`AppearParamsSchema`（`x`/`y` 要么都给；`opacity: [from,to]`）、`MoveParamsSchema`（`to: 坐标 | {slot}`，`ease: linear|inOut`）、`IMPLEMENTED_VERBS` 表 + `isImplementedVerb`。
- `runtime/ledger.ts`：`buildLedger(clip)` 派生轨道（出现过的 id ∪ `clip.entry` 的 carry）、桶内按 `at` 稳定排序、`pending` 列出本批不求值的动词；`assertVerbParams` 在建账本时就校验参数。
- `runtime/time.ts`（新）：`clamp01` / `progressOf` / `eased`（`linear`、`inOut` smoothstep）/ `lerp`。
- `runtime/evaluate.ts`：`evaluateAt(ledger, t, {edit})` 实现 `appear`（出生 + 初值 + 透明度从→到）与 `move`（从当前落点到 `to`，按 `ease`）；出口处所有数过 `round4`。
- `runtime/round.ts`（新）：把 fig / code / evaluate 三处重复的 `round4` 收成一个 3 行模块。
- `vitest.config.ts`：加 `isolate: false`（`fileParallelism: false` 保留）。
- `tests/unit/ledger.test.ts` 16 条：两种 appear（即时入场 / 延迟入场 + `edit:true`）、`move` 线性与 `inOut`、轨道排序、carry、pending、五条加载期拒绝、纯度。

**为什么**
- 账本是**索引**不是状态：缓存一加，结构回退后账本里还留着上一版实例，`callHash` 会不规律地漂（todo-2 已知坑 2）。
- `dur` 只属于 `Behavior`，参数里不收：todo-2 的数据形状表在 `appear.params` 里写了 `dur?`，那是第二个时间来源——和"尺寸只认 `part.box`"同一类。
- 参数里收 `effect` 就等于声明一个画不出来的动画：schema 直接不收，写了在加载期报错，不静默忽略（"画面上少一个动作而没人知道"）。
- `isolate: false` 的动机是 J1 的 20 s：12 个文件时 20.4 s，每个文件 ~0.8 s 是纯启动开销。改后 4.6 s，`test files 12 passed / 128 passed`。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `appear.params` | `{ x, y, effect?, dur?, alpha? }`（todo-2 表） | `{ x?, y?, opacity?: [from,to] }`——`dur` 归行为、`effect` 未实现故不收、`alpha` 改为 `opacity` 对（demo 的 `intro.json` 本来就用对） |
| vitest | 每文件独立 worker | `isolate: false`，所有文件共用 worker（真出模块级状态就必须还原） |

**怎么验的**

```
npx vitest run tests/unit/ledger   → 16 passed
pnpm check                         → exit 0，128 passed（12 文件），3.6 s
pnpm gate:self                     → 三条自检全 ok
```

**下一步**：c 段（`frameAt` + `callHash` + `framing` + `render` + `play.html` + 编辑态开关），验收 `node tools/probe.mjs play.html`。

---

## #012 · 2026-12-11 · a2 段：`engine:"code"` 加载器（导出形状 / 能力表 / 源码门禁）

**做了什么**
- 新增 `runtime/interpreters/code.ts`（约 250 行）：`assertCodeExport`（导出只许 `spec·draw·measure·actions`；`draw` 必须有；`measure` 要么没有要么是函数）、`assertPlainData`（参数只能是纯数据树，循环引用拒）、`assertCodeSource`（去注释后扫 `Math.random / Date.now / new Date / performance.now / document / window / import / require`）、`assertBox`（measure 输出必须有限、非负、过 `round4`）、`createCode`、`loadCode`。
- 新增 `contract/schema/params.ts`：`recordOf(keys)`——键集合由数据决定的 strict 对象 schema。放 contract 是因为 `check-migrate` 不许 runtime 手写 zod。
- `contract/schema/prototype.ts`：`ScriptProtoShape` 拆成 `CodeProtoShape` / `HostProtoShape`；**code 的 `spec` 改为 `z.object({}).strict()`**。
- `contract/types.ts`：`ATTR_GROUPS`（运行时数组，`AttrGroup` 由它推导）、`GENERAL_VERBS`。
- `runtime/interpreters/registry.ts`：`createMaterial(proto, deps)` 改 **async**，`code` 走注入的 `CodeLoader`，没给加载器就点名说明"文件系统归 writer"。
- demo 落地一只真原型：`projects/demo/prototypes/spark/{proto.json,code.js}`（7 根尖刺，`measure` 外扩 `len`，能力表一条 `flare`），登记进 `project.json`。
- 用例：`tests/unit/code-engine.test.ts` 27 条；`tests/schema/proto.test.ts` +1（code 的 spec 非空要拒）；`tests/schema/demo.test.ts` +1（spark 真能加载并量出 `{-28,-28,156,96}`）；`tests/writer/server.test.ts` 与 demo 的三处断言同步。

**为什么**
- `actions` 坏掉不许拖到渲染期：一个坏能力表会让整份工程的账本变脏，报错点飘到"某一帧画到一半"（B11 / D1）。
- 源码门禁的动机是 `callHash`：读时钟或随机的素材会让"同 t 同 hash"在某些 t 上漂，而且漂得不规律。注释里提到不算违规，所以扫描前先去掉注释。
- `measure` 缺省返回给定盒子（H5）：作者不写就不该报错，但写错（`NaN` / 负宽高）必须当场抛，否则选中框整块消失且不报错。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| H5 `draw` 签名 | `draw(ctx, box, spec, t)` | `draw(ctx, box, spec)`：`t` 是一条 `writes` 覆盖不到的通道，随时间变的东西走行为（`pose:<骨>` 写 structure、`move` 写 position） |
| code 的 `spec` | `proto.json.spec` 写默认值 | `proto.json.spec` 必须为空；默认值只在 `code.js` 里一份 |
| `createMaterial` | 同步 | async（dev 加载 `code.js` 是动态 import） |
| demo 原型数 | 2（card / text） | 3（+ spark，engine:'code'） |

**怎么验的**

```
npx vitest run tests/unit/code-engine   → 27 passed
pnpm check                              → exit 0，112 passed（11 文件），17.7 s
```

**下一步**：b 段（账本：`ledger` 从 clip 重建 + `appear` 两种写法 + `move`），验收 `npx vitest run tests/unit/ledger`。

---

## #011 · 2026-12-11 · 姿态从 `spec` 挪进 `structure`；位置只认 `at`

**做了什么**
- `contract/types.ts`：`InstanceView` 增加 `at: World` 与 `structure: Readonly<Record<string, number>>`；`box` 注释改成"派生快照，只给命中与选中框"；新增 `world(x, y)` 构造器（省掉各处的 `as World`）。
- `contract/schema/fig.ts`：`FigSpecSchema` 从 `{pose?}` 改成 `z.object({}).strict()`（fig 没有构造参数）；新增 `PoseSchema`（`Record<骨id, 度>`）。
- `runtime/interpreters/fig.ts`：姿态读 `view.structure`；`drawFig` 的入参从"偏移"改成 `at: World`，绘制直接在原点，不再用 `view.box − measure` 反推。
- `tests/unit/fig.test.ts`：新增三条隔离断言——① 姿态变、原点不动（`translate 0,0` 不变、`rotate` 变）；② 位置变、姿态不变（两次 `translate` 不同、`rotate` 相同）；③ **给一个错位的 `box`，画出来的位置不变**（证明 `box` 不是位置真源）。

**为什么**
- draw 的做法：姿态是 `state.pose`（增量、度、`round4`、**不落盘**），且 `poseActive()` 只在 `mode==='skeleton' && subMode==='pose'` 时成立（`rig/pose.js:15`）——退出姿态模式骨回静息。实例位置是 `R.draw` 的 `env.x/y`，与姿态无关。三样各自独立。
- 我们上一版有两个耦合：① 姿态塞在 `spec` 里，与"构造参数/实例覆盖"共用一个通道，D8 的浅合并与 D7 的 `writes` 冲突检测都咬不上；② 定位写成 `view.box − 本地 measure`，而 `box` 由姿态派生——**转一下骨，实例就挪走了**。
- 隔离不是靠自觉，现在有三条可测的线：类型只读（`InstanceView`）、位置只认 `at`、姿态只认 `structure`；`box` 只是快照，用例里专门给了一个错位 `box` 来钉死这一点。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| fig 实例姿态 | `spec: { pose: {骨id: 度} }` | `InstanceView.structure`（`structure` 属性组） |
| 实例定位 | `view.box − 本地 measure` | `view.at`（原点，position 组） |
| fig 的 `spec` | 承载姿态 | 空对象（fig 没有构造参数） |

**怎么验的**

```
npx vitest run tests/unit/fig.test.ts   → 16 passed
pnpm check                              → exit 0，83 passed，16.3 s
```

**下一步**：a2 段（`engine:'code'` 加载器 + 导出形状/actions 校验），验收 `npx vitest run tests/unit/code-engine`。

---
