# arch-6 · 门禁：让技术债可计数、不可增长

> 状态：**初版**（2026-12-11）。
> 承 arch-5 的五条结构规则、arch-0 A5/A8（纯度与无状态）、arch-1.7 D10（基线）。
> 这一份只定"什么在什么时候会被拦"，不定 lint 具体配置。

---

## J1 · 三条原则

**1. 门禁是脚本，不是清单。**
写在文档里的规矩等于没有。"不许跨模块 import"只有变成 `check-layers.mjs` 才有约束力（arch-4 G8 同一个道理：能跑才算数）。

**2. 门禁必须便宜。**
`npm run check` 的目标是 **20 秒内**跑完。超过这个数，人就会在本地跳过它、只等 CI，然后 CI 变成"每周看一次红"。

所以分层：

| 层 | 跑什么 | 预算 | 什么时候 |
|---|---|---|---|
| probe（探针） | 开一次页面，收 `pageerror` / `console.error` / `__perf` | 页面 ≤ 3 s（整轮 5–6 s：还要起 writer 与 vite） | 改完 import 或门面，**先跑它再跑测试** |
| check（本地/每次） | 类型 + 结构 + 尺寸 + 环境 + 单测 | ≤ 20 s | 每改一次 |
| verify（CI） | probe + check + 基线帧 + 产物冒烟 | ≤ 3 min | 每次 push |
| debt（每周） | 债务报告、最大文件 top10 | 随意 | 周五一次 |

`probe` 是一条实测来的经验（R24）：draw 里改完 import 后整页白屏，`npm run check` 只查语法看不见跨文件符号缺失，跑到 studio 第 3 分钟才报。**一个 3 秒的探针能省下三分钟。**

同理（R25）：**会写文件的集成测试按顺序跑**，不并行。draw 的 `data/projects` 被多 worker 互相覆盖产生假失败，我们的 `.bak` 会一模一样。

顺序跑与复用 worker 是两件事：`fileParallelism: false` 保证文件之间不并行，`isolate: false` 让所有文件共用同一个 worker。12 个文件时实测从 20.4 s 降到 4.6 s —— 每个文件省下的那 ~0.8 s 启动就是全部差距（`pnpm check` 的 20 s 预算靠这条）。
**代价要说清**：模块级可变状态会在文件之间串，门禁可能因此假绿。所以账本明确不许缓存（todo-2 已知坑 2）——哪天有人加了缓存，`isolate` 必须改回 `true`，否则那条缓存会跨文件生效。

**3. 失败信息必须给出修法。**
`line 412: 文件 512 行超过 400` 是废话；`已超 112 行 → 拆成 X（面板）与 Y（数据），参考 docks/PropsDock.tsx` 才是门禁该说的话。写不出修法的门禁，说明规则本身没想清楚。

---

## J2 · 门禁清单（六类 + 契约 + 自检）

### ① 结构（`tools/check-layers.mjs`）

扫 import 图，五条规则（arch-5 I2）加三条：

- 无循环依赖（任意两点之间不许双向）；
- `host/app` 与 `host/cam` 互不 import；
- **`.tsx` 白名单**：只许出现在 `host/components/`、`host/app/`、`host/cam/`、`host/play/`；`contract` / `runtime` / `writer` 里出现 `.tsx` 即红。

实现上不解析 TS 类型，只读 `from '...'` 字符串与文件扩展名，够用且快。第三条连 AST 都不用，`find` 一遍就行。

### ② 尺寸

| 量 | 软线 | 硬线 |
|---|---|---|
| 单文件行数 | 300 | **400** |
| 单函数行数 | 60 | **80** |
| 单文件导出数 | 6 | **8** |

硬线来自 anim 的教训：`player/instances.js` 631 行，改一处要读半篇。**400 行不是美学，是"一个人能在一次会话里读完"的上限。**

### ③ 类型

- `contract/` 与 `runtime/`：**零** `any`、零 `@ts-ignore`、零 `as unknown as`；
- `host/` 与 `writer/`：允许，但计入债务预算；
- `runtime/` 额外禁非空断言 `!`——那里每个 `!` 都是"我以为实例一定在账本里"。

### ④ 环境（纯度）

用 `no-restricted-globals` 而不是自定义 AST，规则少、够准：

| 层 | 禁止 |
|---|---|
| `contract` / `runtime` | `Date.now` `performance.now` `Math.random` `fetch` `localStorage` `window` `document` `process` |
| `runtime` | 额外禁 `console`（要调试就返回数据，不要 printf） |
| `host` 除 `writer` 外 | 禁 `fs` `path` `child_process` |
| `host/` 全域 | 禁 `showDirectoryPicker` `showOpenFilePicker` `webkitdirectory` `<input type="file">` 取路径——远程 Linux 上它们选的是**客户端**磁盘，不是服务器磁盘（arch-5 I9）。选目录只能走 `GET /fs` |
| 只有 `host/play` 与 `host/app` | 可用 `requestAnimationFrame` |

`Math.random` 的例外只有一处：显式传入种子的 `rnd(seed)` 工具函数，它自己内部用。

**工程里的代码同规则**：`projects/*/prototypes/*/code.js`（arch-1.6 H5）受与 `runtime/` **完全相同**的限制——不许 `Date.now` / `performance.now` / `Math.random` / `document` / `fetch`。它是我们唯一允许进工程的代码，所以也是唯一需要单独扫的一处。

### ⑤ 产物（`verify` 层）

对 `dist/` 做文本级检查，三条：

1. 不含 `fetch(`——零 fetch 是双击能开的前提（E12.4）；
2. 不含 `Date.now` / `performance.now` / `Math.random`（未播种）；
3. 首帧 `callHash` 与 `tests/baseline/` 一致。

文本检查看着土，但它不依赖"产物代码长什么样"，改成什么构建工具都还能用。

### ⑥ 测试

- 每份 schema：≥1 正例、≥2 负例，负例必须指定打哪个字段；
- `runtime` 关键纯函数必须有测试：`cam` 插值、`fit`、`ledger` 重建；
- 基线帧 ≥20 帧（B5）；
- 一条"加载期校验"的集成测试：坏 clip 必须停在模型外，不进渲染（E5 第 1 条）。

### ⑦ 门禁自检（`npm run gate:self`）

这是最容易被忽略、代价最大的一类：

> **门禁自己坏了，但报绿。**

draw 出过一次真事（R22）：包装脚本里 `exit /b %errorlevel%` 写在 `if` 块内，变量在块解析时就展开了，于是**所有 pytest 失败都被报成退出码 0**——此前几个月的"门禁绿"全部不可信。

所以每个门禁脚本必须能证明自己会红。做法固定三条：

1. 每个 `check-*.mjs` 带一个 `--self-test` 分支：注入一条已知违规，断言它 exit 1；
2. `npm run gate:self` 依次跑全部自检，一周至少一次；
3. 新增门禁的那次提交**必须同时交自检**，否则这条门禁不算上线。

### ⑧ 契约（`tools/check-migrate.mjs`）

守 arch-0 A14（开发期迁移大于兼容）。三条，都是文本级或读一个小文件，便宜：

1. `contract/schema/version.ts` 的整数一旦提升，`tools/migrate/v{n}-to-v{n+1}.mjs` 必须存在；
2. 该版本在 `tests/migrate/` 必须有 golden 用例：旧样本 → 迁移 → **deep equal**；
3. **第二份 schema 不许存在**：`z.object(` 只允许出现在 `contract/schema/` 内；`meta` / `[k: string]: unknown` 出现在 schema 文件里也算红。

第 3 条是这一类的要害。它挡的不是"故意兼容"，是"顺手在 writer 里补一个宽松校验器"——那种东西一旦存在，就成了事实上的第二契约，而它永远不会被删。

### ⑨ 表达力（`tests/fixtures/docs/`，2026-12-11 补）

**每个 engine 一份形状样例文档**（`fig.json` / `code.json` / `host.json` / `card.json`），全部必须过 `validate`。它们不是负例的对照，是**正向的能力证明**：schema 说"能装下这种东西"，就有一份真文档在装。

加这一条的原因是 B0 的真事：`tests/schema` 16 条全绿、`pnpm check` 也绿，但 `arch-1.6` H2 写的 `FigProto` 被 `PrototypeSchema` 整份拒掉。绿的原因很朴素——**demo 只有 `card` 一种原型，schema 的盲区正好落在验收集之外**。任何"用已有数据验契约"的测试都有这个盲区，因为已有数据必然能过已有契约。

规则：

1. 一份样例只回答一件事："`arch` 里这个形状能被契约接受"；断言只有一条——`validate(...).ok === true`；
2. 新增一种原型引擎 / 一种画法 / 一类文档，**同一次提交**补一份样例，否则那种形状没有任何东西在守；
3. 样例从 `arch` 的形状手抄，**不许**从实现里反导——反导出来的样例只能证明"实现能读自己写的文件"。

### ⑩ 断言不许自证（2026-12-11 补，B1 收工反思）

B1 的真事：`frame.test.ts` 头注释写「`box` 相等 → measure 与 draw 没打架（风险 2）」，而 `InstanceView.box` **就是** `measureFig` 的输出。这条断言比的是同一段数学的两次调用，风险 2 要求的证明从头到尾不存在。

规则两条：

1. **断言的两边必须来自不同的代码路径。** 拿 `A(算出来的值)` 和 `A(同一个函数的结果)` 比，比的是确定性，不是正确性。要验绘制与测量一致，就得读"draw 真发出去的那几个像素"（`extentRecorder`：带仿射栈的 `Raster`，`rect` 时把四角过矩阵算范围），而不是读 `draw` 的入参。
2. **新断言的第一次提交必须撞一次红。** 把实现挪 1px、把符号改反、把顺序对调，看它红，再改回。没撞过红的断言和注释没有区别；`gate:self` 管的是门禁脚本，管不到用例本体。

### ⑪ 未启用的编译器开关（已知缺口）

`tsconfig` 目前**没开** `noUnusedLocals` / `noUnusedParameters`。代价已经付过一次：`fig.test.ts` 里 `drawFig` 是死 import，从 a 段一直留到 B1 收尾才被删——期间没人报，因为 `tsc --noEmit` 不查这个。

不立刻开的理由：B3+ 的 host 骨架里有大量"形状先立住"的占位参数，开了会一次性 100+ 红。处置：B3 开工前单独一次提交开 `noUnusedLocals` 并清干净，`noUnusedParameters` 留到骨架全部接上之后。


---

## J3 · 债务预算：这一份的核心

技术债不是"有或没有"，是"有没有在增长"。所以不做零容忍，做**额度**：

```json
// debt.json —— 提交进仓库
{ "any": 0, "tsIgnore": 0, "todo": 4, "maxFileLines": 214 }
```

规则三条：

1. 每次 `check` 重新统计，**任何一项超过 `debt.json` 就红**；
2. 改好了必须**同步下调** `debt.json`——不降就是浪费了一次还债；
3. 门禁本身可以临时关，但要用 `// gate-disable: <原因>` 并计入 `debt.json`，**关一次就欠一笔**。

这条机制解决的正是 anim 那种"越接越脏"：脏不是一天变脏的，是每天加 3 行 `any`、每周加一个 `if (legacy)`。预算把"悄悄变脏"变成"每次都要签字"。

`maxFileLines` 也进预算：它只会被下调。哪天某个文件瘦了 40 行，那个数就该变成新的上限——**上限是记录，不是许可**。

---

## J4 · 什么不算债（别把门禁做成枷锁）

- 为了可读而多写几行（显式 `return`、拆中间变量）；
- 一个文件只导出一个类型；
- 测试夹具里的重复；
- `tools/` 里的粗糙脚本；
- 为了过门禁而**拆出无意义的函数**——那是另一种债，而且门禁查不出来，只能靠 review 时说"这拆得没意义"。

门禁能挡的是"结构性腐烂"，挡不住"设计得不好"。后者只有 review 能管，别指望脚本。

---

## J5 · 门禁也要排期

一次全上，第一天全红，然后所有人学会 `--no-verify`。所以分批：

| 批次 | 上哪些 |
|---|---|
| B0 | 结构 ①（先只查三层方向，不查跨模块） + 尺寸 ② + 类型 ③ + **⑧ 契约（只上第 3 条：第二份 schema 不许存在）** + `check` 串起来 + **⑦ 自检（从第一天就要）** |
| B1 | 环境 ④（纯度，同时用它在 `render(t)` 上找跨帧缓存） |
| B3 | 结构 ① 补跨模块那条（那时 `cam/` 才存在） + `probe` |
| B5 | 产物 ⑤ + 基线 ⑥ + `debt.json` 首次落数 |
| 首次 `SCHEMA_VERSION` 提升时 | ⑧ 契约补前两条（迁移脚本 + golden 用例） |

**门禁与结构同版本**（R26）：draw 里表化改完结构，`test_drag_kinds` 断言旧 if 链，四条必红。所以规矩是——**改结构的那次提交必须同批改门禁口径**，不许"先改代码，门禁下周再说"。

`debt.json` 第一次落数的时机很关键：**必须在有真实代码之后**。B0 就落，会落成全 0，然后第一次加 `any` 就红——那会把预算变成禁令，反而逼人去关它。

---

## J6 · 不做的门禁

- 覆盖率阈值（数字游戏，会诱导写无断言测试）；
- 提交信息格式校验（一个人开发，没有收益）；
- 依赖体积检查（一个月内的依赖是固定的）；
- 复杂度圈数（`maxFileLines` 已经覆盖了八成场景）。

---

## J7 · 未决

| 事项 | 待定什么 |
|---|---|
| 结构检查要不要解析 TS AST | 只读 import 字符串够用，但 `import('./x')` 动态导入会漏。建议先漏着，真出现再加 |
| `debt.json` 的粒度 | 全局一个数，还是按层各一个。建议全局（一个人开发，按层会让账算不清） |
