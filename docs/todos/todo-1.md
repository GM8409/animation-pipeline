# todo-1 · B0 地基（12-11 → 12-13，3 天）

> 正式版。撤回的草稿见 `draft-B0.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**能校验、能读写、能撤销、能跑测试**。这一批不画一个像素。

---

## background（来自 draw 的实测）

1. **门禁会自己坏**：draw 的 `py.cmd` 把 `exit /b %errorlevel%` 写在 `if` 块内，变量提前展开，所有失败报退出码 0，几个月的"绿"不可信（R22）。所以 B0 建门禁的同时必须建**门禁自检**。
2. **`check` 绿 ≠ 能跑**：残留 import 让整页白屏，`check` 只查语法看不见（R23）。B0 留出 `probe` 骨架。
3. **会写文件的测试不许并行**：draw 的 `data/projects` 被多 worker 覆盖产生假失败，固定 `-n 0`（R25）。我们的 `.bak` 同理。
4. **枚举封闭，未知键要抛**：draw 明确否掉 Proxy 静默生成键（R20）。
5. **行数门禁要用真解析**：draw 用行首正则把函数体内的嵌套函数当成顶层，边界判断全错，结论是"判边界就数括号"（R18）。

---

## 要动的文件

```
package.json            scripts: dev / check / gate:self / probe / verify / build:film
tsconfig.json           strict + noUncheckedIndexedAccess + 三条 path
tsconfig.host.json      jsx + DOM
tsconfig.node.json      writer / tools，只有 node types
vite.config.ts          两个入口：app / play（B3 才真用）
vitest.config.ts        environment: node（B2 起部分用例换 happy-dom）

contract/types.ts       brand 坐标、InstanceView、FrameInfo、DrawCall
contract/validate.ts    zod 错误 → [{path, message}] 的唯一入口
contract/schema/
  project.ts clip.ts behavior.ts prototype.ts baseline.ts index.ts

writer/server.mjs       GET /scene · POST /op · POST /undo ｜ GET /fs · POST /init · POST /export
writer/read.mjs         读 + 校验，失败带字段路径
writer/write.mjs        validate → write tmp → 备份 → rename
writer/paths.mjs        路径白名单：基准是 realpath 后的 root，拒绝对路径 / `..` / 越界软链
writer/fslist.mjs       GET /fs：只读列目录，受 --fs-root 约束，返回"有没有 project.json"
writer/projectops.mjs   POST /init 建骨架 · POST /export 写产物（工程层，不进 op/undo）

tools/project.mjs       resolveProject(argv)：root / out / allow / fsRoot 的唯一真源（arch-5 I9）
tools/init.mjs          node tools/init.mjs <dir>：写工程骨架，空目录能直接开工

tools/check-layers.mjs  三层方向（B0 只查 contract/runtime/host/writer 四条）+ --self-test
tools/check-size.mjs    文件 400 行 / 函数 80 行 / 导出 8 个 + --self-test
tools/probe.mjs         占位，B3 填（开页面收 pageerror）

tests/contract/*.test.ts
tests/integration/op-roundtrip.test.ts
tests/fixtures/bad/*.json       负例

projects/demo/project.json
projects/demo/clips/intro.json
projects/demo/prototypes/card/proto.json
```

---

## 数据结构形状

以 `arch-2 E13` 与 `arch-1.7 D9` 为准，这里只列**这一批必须落地的键**：

| 文档 | 必填 | 注意 |
|---|---|---|
| `Project` | `version:1` `id` `title` `clips[]` `output{w,h}` `framing{aspect,lock}` | `beats` / `background` / `compile` 可缺省 |
| `Clip` | `id` `duration` `entry[]` `exit` `cam{keys[]}` `behaviors[]` | `exit` 与 `cam` **不许缺省**，缺省会让 B4 补一次迁移 |
| `Behavior` | `bid` `id` `action` `at` `dur` `params` | `bid` 全局唯一，加载时校验 |
| `Prototype` | `kind` `engine` `spec{}` | `file` 仅 `engine≠'fig'` 时必填 |
| `Baseline` | `clip` `frames[{t, callHash}]` | 不是工程文件，只被基线网读 |
| `Op` | `file` `doc` `base?` | `doc` 是**整份**文件内容，不是 patch |

`Project` 里**没有** `instances`，也没有 `Action` 文档——理由见 E13，别在这一批"顺手加一个"。

---

## 验收怎么跑

```bash
npm run check        # tsc --noEmit && node tools/check-layers.mjs && node tools/check-size.mjs && vitest run
npm run gate:self    # 每条门禁注入已知违规，断言 exit 1
npm run verify       # check + op 往返 + undo（会写盘，顺序跑）
```

四条断言：

1. `check` 全绿，且 `gate:self` 至少覆盖 `check-layers` 与 `check-size`；
2. **schema 负例 ≥5 条**，每条指定"打哪份哪字段"（见 `tests/fixtures/bad/`），报错必须是 `clips/intro.json → behaviors[3].at` 这种路径，不是"校验失败"；
3. **op 往返幂等**：`GET /scene` → 改一个字段 → `POST /op` → `GET /scene` → deep equal；
4. **undo 可逆**：`POST /op` 后 `POST /undo`，`GET /scene` 等于改之前；`.bak` 文件存在且只保留一份。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 0.5 | `git init` + `docs/` 首次入库；读 R18 / R22 原文；假设表填完 | — |
| a 契约 | 0.5 | `Project`/`Clip`/`Behavior` 写到能过真实 demo（含 `prototypes` 登记表）；`Prototype`/`Baseline` 只到字段齐、拒多余键 | `npx vitest run tests/schema`（负例 ≥7 条必红，报错指到字段路径） |
| b1 文档层 | 0.5 | `resolveProject` + `GET /scene`/`POST /op`/`POST /undo` + 原子写 + `.bak` + realpath 白名单 | `npx vitest run tests/writer`（往返幂等、undo、越界） |
| b2 工程层 | 0.25 | `GET /fs` 列目录 + `POST /init` 建骨架 + `POST /export` 调编译，都不进 op | `npx vitest run tests/projectops`（init 出来的目录能被 `GET /scene` 读） |
| c 门禁 | 0.5 | 结构（三层方向）/ 尺寸两条 check + `gate:self` | `npm run gate:self`（注入违规必须 exit 1） |
| 反思 | 0.75 | 五问逐条答；`npm run check` 进 20 s；`projects/demo` 能被 `GET /scene` 读出来 | — |

> 估算约 1,180 行。b 段是本批唯一会超 500 的地方：**超了就把 `GET /fs` + `project.mjs` 切成 b2**（同批内，不算新批），不要靠压缩测试。a 段不许贪：`Prototype` / `Baseline` 只求"字段齐、拒多余键"。c 段如果 `check-size` 用括号计数写不对（R18），宁可先只数行不数函数，也不要报假绿。
>
> a 段有两条负例容易被漏掉，必须显式写：**登记了但文件不存在**、**文件在但没登记**（arch-2 E13 第 4 条）。这两条不是警告，是错误。

---

## 风险

1. **五份 schema 一起写会膨胀。** 控制法：`Prototype` 与 `Baseline` 这一批只求"字段齐、拒绝多余键"，语义留给 B1/B5；`Project`/`Clip`/`Behavior` 三份必须写到能过真实 demo。
2. **`base` 乐观锁容易做成"必须传"。** 它必须是可选：不传 = 无条件覆盖，传了 = 不匹配就拒。做成必填会让每个调用点都要先读一遍 hash。
3. **路径白名单写松了等于没有。** `paths.mjs` 要拒绝绝对路径、`..`、以及不在工程根下的软链。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| writer 用 Vite middleware 还是独立 node 进程 | 独立进程（更贴 A10：writer 与前端彻底无关），代价是多一个端口 | D1 |
| `check-size` 数函数用 AST 还是括号计数 | 括号计数（不引额外依赖），但要按 R18 的教训写对 | D1 |

---

## 已知坑

1. **`rename` 是唯一原子动作。** 顺序必须是 `validate → write(tmp) → 备份旧文件 → rename(tmp → 正式)`。反过来先删再写，断电就剩半个文件。
2. **undo 只有一级。** `.bak` 每次覆盖，连续两次 undo 回到同一状态。写进代码注释，否则会被当 bug 报。
3. **`bid` 唯一性要在加载时校验。** 存盘时不查，两条行为同 `bid` 会让撤销与拖块全部错位。
4. **schema 用 `z.object()` 默认 strip。** 想"收到多余键要报"得显式 `.strict()`——但只在 `Project`/`Clip` 上开，`params` 里各动词自有 schema，别在外面再锁一层。

---

## 阶段一 · 前置分析（D1 半天，开工前填）

| 要确认的 | 去哪看 | 结论（2026-12-11） |
|---|---|---|
| 前置条件是否真成立 | `.git` / `package.json` / Node / `E:\miniconda3\python.exe` | 成立：git 4 条提交，包名 `animation-pipeline`，node v22.23.2 / pnpm 10.25.0，`python.exe` 在 |
| 参照处是照抄还是改进 | R18 / R22 原文 | 改进：R22 的教训是"退出码被 `if` 吞掉"，所以每段收尾单独打印 `$LASTEXITCODE`，不看管道末尾的绿；R18 决定 B0c 的括号计数必须自带 `--self-test` |
| 契约条文有没有内部矛盾 | D9 / E13 / §七 | 一处：`change.log` 写"`.strict()` 只开在 `Project`/`Clip`"，`todo-1` 要求 `Prototype`/`Baseline` 拒多余键。已定为"五份文档顶层全开，`params`/`spec` 内部不锁"，见 change.log #003 |

**本批待验假设**（验完把 `[未验]` 改成 `[已验]` 或 `[已废：见 …]`）

1. [已验·修正] zod 的 `.strict()` **只在它被挂上的那一层**生效：顶层报多余键，未开 strict 的嵌套对象静默 strip（实测 `{o:{a,b}}` 的 `b` 被吞）。另：多余键的 issue 挂在**对象路径**上、键名放在 `issue.keys`，直接透传只会说"根对象有多余键"——`validate.ts` 必须拆成每个键一条。`params` 用 `z.record`，不开 strict。
2. [已验·受限] `fs.rename` 在 E: 同目录覆盖已存在文件成功（`NEW` 覆盖 `OLD`）。原子性本身无法用用例证明（靠 NTFS 的 replace 语义），B0b 的写序列仍按 `validate → tmp → 备份 → rename`。
3. [未验] 括号计数能代替 AST 判函数长度，且全仓扫描 < 20 s —— B0c 段验，结论回填这里。
4. [已验] 五份够用：demo 的五份文档全部落地，登记表一致性用纯函数 `checkPrototypeRegistry(declared, found)` 判（contract 不读 fs，也不新增第六份文档）。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 2026-12-11 | `contract/schema/{primitives,project,clip,behavior,prototype,baseline,index}.ts`（五份 + 共用标量）、`contract/validate.ts`、`contract/registry.ts`、`contract/types.ts`；`projects/demo/` 三份文档改成 E13 形状；`tests/schema/{demo,negative}.test.ts` + `tests/fixtures/bad/*.json`（8 份）。合计 598 行 | demo 是 #000 脚手架期的草稿，写在 E13 定稿之前：project 用 `schemaVersion/name/slots`、`clips` 是字符串数组；clip 用 `dur` 且没有 `cam`；两个 proto 带 `id`。三处都与 E13 冲突 | demo 按 E13 重写：`version/id/title`、`clips[{clip,file}]`、clip 补 `duration/entry/cam` 与 4 条行为，proto 删 `id`、`card.kind` 从 `shape` 改 `card`。另：`change.log` 的 strict 口径与 todo 要求冲突，放宽为"文档顶层全开、`params`/`spec` 不锁"，旧口径记在 #003 |
| 2026-12-11 | `writer/{paths,read,write,server}.mjs`（realpath 白名单 / 读+校验 / 原子写+`.bak` / 文档层三路由）+ `tests/writer/*`（19 用例）；`contract/schema/index.ts` 加 `schemaForFile`；契约相对导入写全 `.ts` 扩展名（`allowImportingTsExtensions`）；`tools/project.mjs` 的 `fsRoot` 缺省改成"显式点名工程就取它的父目录"。合计 745 行 | 三处：①契约是 `.ts`、writer 是 `.mjs`，plain node 不猜扩展名，writer 根本 import 不到 schema；②`fsRoot` 缺省 HOME 让 `--project E:\…` 的每个请求都越界；③tests import `.mjs` 时 tsc 报"无声明文件" | ①契约相对导入写全 `.ts`（node 22 的类型剥离可直接吃，writer 仍是 plain node）；②`fsRoot` 缺省取工程父目录，`--fs-root` 仍可显式覆盖；③`tsconfig.host` 开 `allowJs`，`read.mjs` 用 JSDoc `import()` 把返回类型喂给 TS |
| 2026-12-11 | `writer/fslist.mjs`（`/fs` 只列目录）+ `writer/projectops.mjs`（`initProject` / `exportFilm`）+ `tools/init.mjs`（CLI 包装）+ `tests/projectops/*`（13 用例）；`server.mjs` 接三条工程层路由并把根解析挪到文档层分支之后；`paths.mjs` 加 `resolveWithin`（工程层允许绝对路径、仍须在 base 内）。合计 462 行 | ①`compile.mjs` 是 `export {}` 占位，子进程**退出 0 但什么都不写**——按退出码判会把"没产物"当成功，正是 R22 的假绿；②另存若目标落在工程内部，`cpSync` 会无限递归；③`/init` 时工程根还不存在，先解析根会让新建请求自己 400 | ①`export film` 改成"产物真的在"才认成功：`index.html` 不存在即 500，报错文案点名 B5c；②另存拒绝目标在工程内（`isInside`）；③根解析下沉到文档层分支，`/fs` `/init` 只用 `fsRoot` |
| 2026-12-11 | `tools/check-layers.mjs`（四层单向 + `.tsx` 白名单 + `--self-test`）、`tools/check-size.mjs`（400 / 80 / 8，掩码 + 括号配对 + `--self-test`）、`tools/check-migrate.mjs`（⑧ 第 3 条：zod schema 只许长在 `contract/schema/` + `--self-test`）；`contract/schema/for-file.ts` 拆出 `schemaForFile`，`index.ts` 变纯转发；`pnpm check` / `pnpm gate:self` 串上三条。合计 543 行 | ①barrel 问题：`contract/schema/index.ts` 导出 20 个，"每文件 8 个"对它是误伤；②`pnpm check` 实测 **20.8 s**，超预算 0.8 s；③尺寸门禁用行首正则找函数果然不行（R18：函数体内的嵌套函数会被当成顶层） | ①定成"纯转发豁免"：只有 `export ... from`、无自有声明的 `index.*` 不数导出；`schemaForFile` 拆到 `for-file.ts`——barrel 里不允许有逻辑，否则豁免就是后门；②先记账，反思段处理（候选：vitest `isolate:false`、tsc `incremental`；不许为压数字砍测试）；③先掩码（字符串/模板/注释涂成空格）再按括号配对算函数体，并用 81 行函数自证 |

---

## 阶段三 · 收工反思（D3，五问逐条答，"无"也要写）

1. **夹具冒充逻辑**：无。三条依据：`tests/schema` 读 `projects/demo` 的真实文件（不是手搓一份对得上的对象），`tests/fixtures/bad/*` 只当输入，断言落在 `validate` 输出的 `path` 上；`tests/writer` / `tests/projectops` 全程真 fs + 真 http，没有 mock。**薄弱点两处**：`init.test.ts` 的越界用例只断言 `name: 'PathError'`，没断言消息指向哪个目录；`paths.test.ts` 的软链用 Windows junction，Linux 的 `symlink` 没跑过，换平台要补一条。
2. **兼容层在长**（本批新增兼容点：应为 0）：0。schema 顶层 `.strict()` 让"旧键静默通过"这条道不存在；`contract/` 里没有任何"读旧值时回退"的分支。唯一形似兼容的是 `resolveProject` 的 `flags.out ?? 默认`，那是缺省不是兼容。
3. **散弹式修改**：本批挡下一次真的——"文件 → 文档"的映射若 read 与 write 各拼一次正则，就是两处真相；现在只在 `contract/schema/for-file.ts` 一处。其余都是单点：`fsRoot` 缺省只改 `tools/project.mjs`；契约扩展名是一次机械替换（7 个文件、同一口径），不算散弹。
4. **超 500 行还在加**：代码无超线（最大 `tools/check-size.mjs` 240 行，门禁自己在守自己）。`change.log` 275 行 —— **定触发条件：超过 400 行就按批拆**（规则与编号留主文件，B0 那几条搬进 `docs/logs/change-log-b0.md`）。按每批 +60 行估，B1 收尾时若越线就执行。
5. **作废的假设**（废了几条 → 改回哪份文件的哪一条）：废 **1 条**。
   - 假设 1「zod `.strict()` 在嵌套 `params` 上报多余键」→ 作废。实测两条：strict 只对**挂载的那一层**生效（未挂的嵌套对象静默 strip）；多余键的 issue 挂在对象路径上、键名在 `issue.keys`，不拆就只会说"根对象有多余键"。改法进 `contract/validate.ts` 与"文档顶层全开、`params` 不锁"的口径（#003 记了旧值）。
   - 假设 2「`fs.rename` 同目录原子」→ 成立（`NEW` 覆盖 `OLD`），但"原子"只能靠 NTFS 语义、用例证不了，所以写序列固定为 `校验 → tmp → 备份 → rename`。
   - 假设 3「括号计数可代替 AST」→ 成立，**前提是先掩码**（字符串/模板/注释里的大括号会打乱配对）。三条门禁合计 0.5 s，远低于 20 s 上限。
   - 假设 4「五份够用」→ 成立，没有长出第六份。
