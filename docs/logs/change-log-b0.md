# change.log · 拆分批（#000–#010，B0 与 B1 前期）

> 从 `change.log` 按 "超 400 行就按批拆" 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---

## #010 · 2026-12-11 · fig 解释器：骨链变换、measure、绘制指令、能力派生

**做了什么**
- `runtime/interpreters/fig.ts`（新，约 230 行）：`framesOf`（静息角 + 姿态增量，沿父链累积，`at` 乘 `unit`）、`cornersOf`、`measureFig`（全部部件变换后四角的外接盒）、`paintPart`（shape / text 分派）、`drawFig`、`createFig`。
- `runtime/interpreters/registry.ts`：`createMaterial(proto)` 按 `engine` 分派；`code` / `host` 加载期抛错并点名批次（B2 / B6）。
- `contract/types.ts`：新增 `Raster`（最小画布面：save/restore/translate/rotate/scale/rect/path/text）、`ActionSpec`、`Material`。不引用 `CanvasRenderingContext2D`——contract / runtime 的 tsconfig 是 `lib: ES2022`，没有 DOM，这一条顺手把"runtime 碰不到 document"挡在类型层。
- `contract/schema/fig.ts`：新增 `FigSpecSchema`（`{ pose?: Record<骨id, 度> }`）与 `PoseActionParamsSchema`（`{ deg }`）。schema 必须住在 contract——`check-migrate` 不许 runtime 里出现 `z.object(`。
- `tests/unit/fig.test.ts`（新，15 条）：几何 5 条（含 unit 缩放、子骨不在原点）、绘制指令 5 条（含"绘制与盒子共用同一份姿态"）、能力表 2 条、加载期拒绝 3 条。

**为什么**
- **姿态走 `spec.pose`**：arch-1.7 D3 的 `draw(ctx, view)` 只有 `view` 一条入参，`InstanceView` 里能带实例差异的只有 `spec`（原型默认 ⊕ 实例覆盖，D8）。所以 fig 的"参数面"就是姿态增量。位置仍然不在里面（H3），由 `appear` 给。
- **`measure` 一定过 `round4`**：`cos(90°)` 给 6.12e-17，盒子变成 `w: 200.00000000000003`。这个数会进 B1c 的 `callHash`，于是同一帧在不同累加顺序下 hash 不同、人眼看不出——最难查的一类漂。`round4` 照抄 draw 的 `core.js`，同时把 `-0` 归一成 `0`。
- **绘制偏移 = `view.box` − 本地 measure**：这样"画在哪里"与"盒子在哪里"是同一个姿态算出来的，不存在两个来源。副作用是 `view.box` 一变，绘制整体跟走，不需要第二套定位。
- **media 在 `createFig` 就抛**：B1 没有素材加载器，画不出像素；按 D1 不许"画个占位框顶上"，否则片子看起来是好的。
- **一骨一条 `pose:<id>`**：arch-1.6 H2 / arch-1.7 D5 的派生规则；作者手写不出别的能力。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `ShapePaint` 的尺寸 | `rect: { w, h, r? }`（与 `part.box` 重复） | 尺寸只认 `part.box`；`radius` 只表达圆角，与 `path` 互斥 |
| `Material` 的 `spec` 类型 | 无此类型 | `ZodType<unknown>`（只要 `parse`），fig 传 `FigSpecSchema` |

**怎么验的**

```
npx vitest run tests/unit/fig.test.ts   → 15 passed
pnpm check                              → exit 0，82 passed，15.9 s，三条门禁 ok
```

手算过的两个数（写进用例，不是抄输出）：
- card 根骨转 90°：四角 `(0,0)(320,0)(320,200)(0,200)` → `(0,0)(0,320)(-200,320)(-200,0)`，盒子 `{x:-200,y:0,w:200,h:320}`；
- 两骨样例，子骨在 `(100,0)` 转 90°：部件盒 `{x:0,y:-10,w:20,h:20}` → 盒子 `{x:90,y:0,w:20,h:20}`。

**下一步**：a2 段（`engine:'code'`：加载 `code.js` → 校验导出形状与 `actions` → 调 `draw` / `measure`），验收 `npx vitest run tests/unit/code-engine`；坏 `actions` 必须在加载期被拒。

---

## #009 · 2026-12-11 · 原型契约按 engine 分联合；⑨ 表达力门禁与引擎私有区上线

**做了什么**
- `contract/schema/fig.ts`（新，214 行）：`Bone` / `Part` / `Paint`（shape·text·media 三型）/ `Socket` / `FigProtoShape` + `assertFig`（H2.2 四条：单根、父先出现、`part.bone`/`socket.bone` 存在、三类 id 各自唯一）。
- `contract/schema/prototype.ts`（重写）：`z.discriminatedUnion('engine', [fig, code, host])`，跨字段一致性集中在联合外层的 `superRefine`。
- `index.ts` 增 `FigProto / Bone / Part / Socket / Paint` 类型出口；`prototype.ts` 不再有扁平 `spec`。
- `projects/demo/prototypes/{card,text}/proto.json`：改成真 fig（一根 `root` 骨 + 一个部件），card 的 `w/h/r/fill` 落进 `paint.rect`，text 落进 `paint.type:'text'`。
- `tests/fixtures/docs/{fig,card,code,host}.json`（新）：每个 engine 一份**从 arch 手抄**的形状样例，即 J2 ⑨。
- `tests/schema/proto.test.ts`（新，18 条）：⑨ 四份样例全过 + 分联合不串支 + 四条校验 + 画法三型。
- `tools/check-layers.mjs`：新增**引擎私有区**规则——`contract/schema/fig.ts` 只许被 `contract/` 与 `runtime/interpreters/` 读；`--self-test` 加了"账本偷读 fig 被抓、解释器读 fig 放行"两条断言。

**为什么**
- 旧 `PrototypeSchema` 是单一体 `{kind, engine, spec, file?}`，装不下 H2 的 `FigProto`（见 #008 与 `todo-2` 前置发现 1）。改联合而不是"加可选字段"，是因为可选字段会让"engine 说 fig、字段却是 code 的"静默通过。
- ⑨ 是这次事件（schema 全绿但装不下骨架）的永久补丁。它把"我记不记得回头核对 arch"换成"样例会不会红"；样例从 arch 手抄、不从实现反导，于是它证的是"契约装得下 arch 的形状"，不是"实现能读自己写的文件"。
- 引擎私有区把"骨架语义错了"的代价钉在三个文件上（`fig.ts` / `interpreters/fig.ts` / 样例）。它用门禁写死，因为这类边界靠评审记不住。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `Prototype` 文档 | `{ kind, engine, spec, file? }`，`spec` 是 record | 按 `engine` 的三支联合；`spec` 只在 `code` / `host` 分支 |
| fig 原型 | 不存在（没有 bones/parts 的位置） | `{ kind, engine:'fig', unit?, bones[], parts[], sockets? }` |
| `card` 的参数 | 顶层 `spec: { w, h, r, fill }` | `parts[].paint`（`shape.rect` / `text`） |
| `engine` 字段 | 有，但没有判别作用 | 是判别键，必须写在文件里（zod 按分支字面量选路） |

**怎么验的**

```
npx vitest run tests/schema   → 34 passed（proto 18 + negative 11 + demo 5）
pnpm check                    → exit 0，67 passed，三条门禁 ok，14.6 s
node tools/check-layers.mjs --self-test
  → ok：contract→host / runtime→node:fs / 越界 .tsx / 账本偷读 fig，四条都被抓到；解释器读 fig 放行
```

踩到的坑：zod v4 的 `discriminatedUnion` 要求每个分支**自带判别键**的字面量，光靠"外层联合会补"不行（报 `Invalid discriminated union option at index 0`）。所以 `FigProtoShape` 里有 `engine: z.literal('fig')`——顺带也让文件里的人一眼看出引擎。

**下一步**：a 段剩下的就是 `runtime/interpreters/fig.ts`（读 `proto.json` → 骨链变换 → part 绘制 → `measure` → `pose` 派生），验收 `npx vitest run tests/unit/fig`。

---

## #008 · 2026-12-11 · 绑定不是 skin 对象；`Part.paint` 三型；补第 ⑨ 条门禁

**做了什么**
- `docs/archs/arch-1.6.md` H2：`Part.shape: ShapeSpec` → `Part.paint: ShapePaint | TextPaint | MediaPaint`；新增 **H2.1 绑定与挂接**（两条关系分开命名 + draw 三层实测 + 导入期拒收规则）、**H2.2 四条校验**；H1-4 补一句 `spec` 只对参数化原型有意义（fig 没有 `spec`）。
- `docs/refs/draw-facts.md`：R2 加"skin 未落地"，新增 R2.1 / R2.2 / R2.3（代码行号），末尾汇总同步。
- `docs/archs/arch-6.md` J2：新增 **⑨ 表达力**（`tests/fixtures/docs/` 每个 engine 一份形状样例必须过 `validate`）。
- `docs/todos/todo-2.md`：新增"前置发现 2"，把 a 段的 schema 改动从一处扩成三处。

**为什么**
- 全 `apps/` 树搜 `.skins|skins:|skins[` **只有 1 处命中**，是 `lib/rig.js:16` 的注释；`R.draw` 只遍历 `sockets`；旧 `kind:'skin'` 已在 `doc/normalize.js:15` 降级成 `geo`。所以"骨绑素材"在参照物里**只有意图、没有实现**，我们这层形状只能自己定。
- draw 的真实绑定是三层：`shape.binds`（对称多对多，`binding.js:1-3` 明说无主从）+ `bone.wtR`（范围半径）+ `shape.wts[i]`（点级权重，`normalize.js:200` 归一化）；变形是 `p' = Σ wᵢ·rigidAt(...)`（`pose.js:101`）。它不是"一个 skin 对象"能表达的。
- 口径裁决：我们只取 `binds` 的单边 → `Part.bone`（实例内、多对一）；`multi` 状态的点在导入期拒收（把 H1-3 的"不做蒙皮"变成可判定规则）；跨实例只有**变换父级**（实例根 → 另一实例的 `Socket`），不产生形变，B8 实现。**"一根骨绑两个实例"不成立**。
- 第 ⑨ 条门禁是这次事件的永久补丁：它把"我记不记得回头核对另一份文档"换成"样例文档会不会红"。

**改掉的旧口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `Part` 的画法字段 | `shape: ShapeSpec`（注释写"矩形/圆/折线/文本，A11 的 shape 型"） | `paint: ShapePaint \| TextPaint \| MediaPaint` |
| `box` 与固有尺寸 | 未写 | 按 `paint.type` 分支：`path` 自带坐标、`media` 由 `box` 缩放、`text` 由 `box` 定排版区 |
| 骨的作用范围 | 未写 | 只作用于本实例的 parts |
| 单根 / 父先出现 | 只在 H2 注释里 | H2.2 的四条 superRefine |
| `spec` | "`proto.json` 里的 `spec` 是这一份原型的默认值"（对所有原型） | 只对 `card` / `code`；`fig` 没有 `spec` |

**怎么验的**

```
npx vitest run tests/schema   → 16 passed（本次只改文档，未动契约）
```

> 这次没有改代码：schema 的联合类型与四条校验留到 a 段，与 `fig.ts` 同一次提交，避免"文档一份、实现一份"两处口径。

**下一步**：a 段 = `Prototype` 按 engine 分联合 + `Part.paint` 三型 + 四条校验 + `tests/fixtures/docs/{fig,code,host}.json`（第 ⑨ 条门禁）+ demo 两份 `proto.json` 补 `engine`，验收 `npx vitest run tests/schema`；然后才是 `fig.ts`。

---

## #007 · 2026-12-11 · B0 收尾：五问答完，`check` 进 20 s

**做了什么**
- `tests`：无新增。B0 的验收对象是"已有四段能不能自洽"，这一段只答五问、修时长。
- `tsconfig.json` / `tsconfig.host.json`：开 `incremental`，两套各存一份 `tsBuildInfoFile` 到 `node_modules/.cache/ts/`（已在 `.gitignore` 里，不污染仓库，也不共用缓存）。
- `.gitignore`：加 `!change.log`。**发现一件真事**：这份台账从 #000 起就没被跟踪——`*.log` 把它一起忽略了，所以 518ed7e 那条"新增 change.log 交接台账"的提交里其实没有它。换台机器 `clone` 下来根本看不到这份文件，交接机制从第一天就是空的。
- `todo-1.md` 阶段三：五问逐条填，含两处明确写下的薄弱点与一条触发条件。

**为什么**
- 20 s 预算不是好看的数：J1 说超过它人就会本地跳过、只等 CI，然后 CI 变成"每周看一次红"。冷启动里两套 tsc 占 9 s，增量缓存是唯一不牺牲测试的减法。
- 五问里"夹具冒充逻辑"最容易糊过去，所以每条都指到具体文件：`tests/schema` 读真文件、`tests/writer` 走真 fs 与真 http、fixture 只当输入。

**五问的结论（明细在 `todo-1.md` 阶段三）**
| 问 | 结论 |
|---|---|
| 夹具冒充逻辑 | 无；两处薄弱点已写明（`init.test.ts` 只断言错误类型；软链用例只在 Windows 跑过） |
| 兼容层在长 | 0。strict 让"旧键静默通过"这条道不存在 |
| 散弹式修改 | 挡下 1 次真散弹（文件→文档的映射收在 `for-file.ts` 一处） |
| 超 500 行还在加 | 代码无超线（最大 240 行）；`change.log` 275 行，定"超 400 行按批拆" |
| 作废的假设 | 1 条（嵌套 strict）；另 3 条成立，其中"括号计数"附前提"先掩码" |

**怎么验的**

```
pnpm gate:self   → 三条自检 ok
pnpm check（热）  → exit 0，49 tests passed，19.4 s
pnpm check（冷）  → exit 0，49 tests passed，20.5 s（首次要建 tsbuildinfo）
```

冷跑 20.5 s 仍在预算外 0.5 s，所以这条口径写成"**热跑 19.4 s 达标，冷跑 20.5 s**"，不写成"约 19 秒"。

**下一步**：B0 四段 + 反思全部完成。下一批 B1（runtime：时间 / 实例账本 / 素材契约 / `render(t)`），开工前读 `todo-2.md` 与 `arch-1.5`、`arch-1.6`；`check` 的冷跑预算、`change.log` 的 400 行拆分触发条件都带进 B1。

---

## #006 · 2026-12-11 · B0c：三条门禁上线，各自能证明自己会红

**做了什么**
- `tools/check-layers.mjs`：读 `from '...'` / `import('...')` 字符串，判四层单向（contract ← runtime/writer ← host）+ 内置包白名单 + `.tsx` 只在 `host/{components,app,cam,play}`。
- `tools/check-size.mjs`：单文件 400 行 / 单函数 80 行 / 单文件导出 8 个。先掩码（字符串、模板、注释的内容涂成空格，保留换行）再按 `{` `}` 配对算函数体——不走行首正则（R18）。
- `tools/check-migrate.mjs`：⑧ 第 3 条，`z.object(` / `z.strictObject(` 只允许出现在 `contract/schema/` 下（A14.2：第二份契约不许存在）。迁移脚本与 golden 用例那两条按 J5 等第一次 `SCHEMA_VERSION` 提升再上。
- 三条各带 `--self-test`：造一棵临时树，注入已知违规，断言"抓到了"；抓不到就自己 exit 1。
- `contract/schema/for-file.ts`：把 `schemaForFile` 从 barrel 里拆出去，`index.ts` 变成只有 `export ... from` 的纯转发。
- `package.json`：`check` 串上三条（并去掉 `npm run check:types` 这一层多余 spawn），`gate:self` 跑三条自检。

**为什么**
- 门禁写在文档里等于没有（J1）；门禁自己坏了却报绿，是 R22 里最贵的那种失败。所以三条都从第一天带自检。
- **barrel 的豁免不能是后门**：判据定成"文件名是 `index.*` 且文件里没有 `export function|const|class|default`"。只要有人往 barrel 里加一行逻辑，它就立刻失去豁免、按普通文件数导出。所以 `schemaForFile` 被搬到 `for-file.ts`，不是为了让数字好看，是为了让豁免规则可判定。
- 导出只数**值**导出：`export type` / `export interface` 不算（J4：一个文件只导出一个类型不是债）。

**口径**
- `.tsx` 白名单四条路径写死在 `TSX_ROOTS`，与 arch-5/arch-6 的表述一致；将来 `host/cam` 真正长出来时不用改门禁。
- `check-layers` 放行 `writer → tools`（只有 `tools/project.mjs` 这一条实线，I9 点名 server 是它的消费者）。其余方向一律拒。

**怎么验的**

```
pnpm gate:self   → 三条自检全 ok（exit 0）
pnpm check       → exit 0，49 tests passed，实测 20.8 s
```

不只跑自检，还往真文件里注入过一次，确认"扫的是仓库、不是临时树"：

```
contract/types.ts 加 `import fs from 'node:fs'` → check-layers exit 1（contract 层不许碰 Node 内置）
  报错指到 contract/types.ts，附修法；git checkout 复原 → exit 0
writer/write.mjs 加一个 83 行函数 → check-size exit 1（"函数 tooLong 共 83 行"）
  复原 → exit 0
```

**没做到的一条**：`pnpm check` 20.8 s，硬预算 20 s（J1）。不压数字去砍测试，留到反思段处理；候选是 vitest `isolate:false`（会牺牲测试间隔离）与 tsc `incremental`（要看 TS 7 的行为）。在这之前，预算这条是**已知超线**，不是"大约 20 秒"。

**下一步**：#007 起 B0 收尾，见文末「下一步」。

---

## #005 · 2026-12-11 · B0b2：工程层三条（`/fs` `/init` `/export`），编译的假绿被堵住

**做了什么**
- `writer/fslist.mjs`：`listDir(path, fsRoot)` 只返 `{ path, parent, isProject, canInit, entries:[{name, hasProject}] }`——只列**目录**、只答"有没有 project.json"，不返任何文件内容（I9 第 7 条三条约束）。
- `writer/projectops.mjs`：`initProject`（空目录 → `project.json` + `clips/intro.json` + `prototypes/` + `media/`，骨架先过自己的 schema 再落盘）；`exportFilm`（`mode:'project'` 另存整份工程、`mode:'film'` 调 `tools/compile.mjs`）。两者都**不走 `writeDoc`**，所以不造 `.bak`、不进撤销。
- `writer/server.mjs`：接上 `/fs` `/init` `/export`；根解析下沉到文档层分支之后（新建时根还不存在）；404 文案改成两层六条。
- `writer/paths.mjs`：加 `resolveWithin(base, target)`（工程层收绝对路径——界面选的目录就是绝对的——但仍须 realpath 后落在 `fsRoot` 内），导出 `isInside`。
- `tools/init.mjs`：CLI 包装，失败打印字段路径并 `exitCode = 1`。
- `tests/projectops/*`：13 条（init 骨架 4 / 经 http 走一遍 1 / `/fs` 3 / 另存 2 / 编译 2 / 两层不混 1）。

**为什么**
- 两层的分界是"**进不进撤销**"，不是"读还是写"：`/fs` 只读也不进撤销，`/export` 写盘也不进撤销。
- `init` 的骨架先过一遍 schema：写出一份 `GET /scene` 读不回来的工程，比 init 直接失败贵得多（下一次有人报"打开就白屏"）。
- `export film` 的判据从"退出码 0"改成"**`index.html` 真的在**"：`tools/compile.mjs` 现在是 `export {}`，子进程退出 0 却什么都不写——照退出码判就把 R22 的假绿原样搬进来了。

**口径补记（原先没定，这次定下来）**
1. `GET /fs` 的响应形状：`{ path, parent, isProject, canInit, entries:[{name,hasProject}] }`。`parent` 到盘根为 `null`（界面据此禁掉"上一级"，而不是造一个必然 400 的路径）。不列文件——面板只选目录。
2. `init` 的骨架内容：一个 `intro` clip（3 秒、`cut` 出口、一条覆盖 1920×1080 的取景 key），`id` 由目录名去掉空白得来，`title` 可传。这样"新建即能播放"，B3 不用再补一份默认值。

**怎么验的**

```
npx vitest run tests/projectops      → 2 files / 13 tests passed
npx vitest run                       → 8 files / 49 tests passed
tsc -p tsconfig.json --noEmit        → 0
tsc -p tsconfig.host.json --noEmit   → 0
node tools/init.mjs <临时目录>        → init ok: …\init-cli-…  id=init-cli-…  clips=intro
node -e 'readProject(<临时目录>)'     → scene ok: init-cli-… 1 clip(s)
```

**下一步**：#006 起 B0c，见文末「下一步」。

---

## #004 · 2026-12-11 · B0b1：文档层三路由跑通（writer 是 plain node，直接吃同一份 schema）

**做了什么**
- `writer/paths.mjs`：`resolveInside(root, rel)` 拒四种越界（绝对路径 / `..` / 工程根本身 / 经软链跳出），判据是**最近的已存在祖先**的 realpath，所以"还没落盘的新文件"也会被判它将要写进哪个目录；`resolveRootWithin(root, fsRoot)` 每请求过一遍边界；`toRel` 给报错用。
- `writer/read.mjs`：`readProject(root)` 一次读出 `{ project, clips, prototypes: [{ path, proto }] }`。顺序：project → 登记表 ↔ 磁盘 → 各 clip → 各原型（先验登记表，否则删掉的原型会在半边读完后才炸）。表里 `clip` 名与文件内 `id` 不一致、clip id 重复，都报错。
- `writer/write.mjs`：`writeDoc(root, file, doc, { base })` = schema 校验 → 写 tmp → 复制 `.bak` → rename；`undo(root, file)` 把 `.bak` 盖回去，**`.bak` 不删**；`hashFile` 给 `base` 乐观锁用；`op` 只认 `schemaForFile` 认识的三类路径。
- `writer/server.mjs`：`GET /scene` / `POST /op` / `POST /undo`；根按 `X-Project-Root` 每请求解析（A8：不缓存根）；错误统一 `{ ok:false, errors:[{path,message}] }`，`base` 不匹配 409；`startWriterServer` 随机端口给测试；带最小 CORS 与 `OPTIONS` 预检（前端在 vite 端口、writer 在 5174，跨端口调用要先过这一关）。直接 `node writer/server.mjs --project …` 可起。
- `contract/schema/index.ts` 加 `schemaForFile(file)`：文件 → 文档的对应关系归契约（E13「落在哪」那一列），writer 只查表，不自己拼正则。
- `tests/writer/*`：19 条（白名单 5 / 写与 undo 7 / http 7）。

**为什么**
- `op` 的粒度是"整份文档"（D9），所以 writer 不需要懂 clip 内部：校验归契约、替换归 rename。这正好是 A8 要的"后端不懂文档"。
- `.bak` 不删是验收要求本身：「连续两次 undo 回到同一状态」。删掉就成了一次性撤销，第二次会报"没有可撤销的版本"，与口径不符。
- 注册表一致性必须在加载期判（`checkPrototypeRegistry`），不塞进 schema：schema 看不到磁盘（A9：contract 纯）。

**口径变更（旧值留在这里）**
1. #003 里契约的相对导入没有扩展名（`from './primitives'`）。改成**写全 `.ts`**，并开 `allowImportingTsExtensions`。原因：writer 是 plain node 的 `.mjs`，Node 22 的类型剥离能读 `.ts`，但 ESM 不猜扩展名——不改这一处，writer 只能靠 vitest 跑，"独立 node 进程"（D1 已定）就落不了地。代价：契约内的相对导入都带 `.ts`，不像常规 TS 写法。
2. `tools/project.mjs` 的 `fsRoot` 缺省原为 `HOME`。改成：**显式点名工程（`--project` 或位置参数）→ 取它的父目录；什么都没点 → HOME**。原因：仓库在 `E:`、HOME 在 `C:`，旧缺省让 `node writer/server.mjs --project projects/demo` 的每个请求都判越界。`--fs-root` 仍可覆盖。
3. `GET /scene` 的 `prototypes` 元素形状：D9 只写了 `ProtoMeta[]`、没定义，这里定为 `{ path, proto }`（`path` = 登记表里的相对路径，`proto` = 整份 Prototype）。没有用 `file` 当键名——`Prototype.file` 已经是"脚本路径"，重名会让两边都说不清。

**怎么验的**

```
npx vitest run tests/writer          → 3 files / 19 tests passed
npx vitest run                       → 6 files / 36 tests passed
tsc -p tsconfig.json --noEmit        → 0
tsc -p tsconfig.host.json --noEmit   → 0
node tools/project.mjs --project projects/demo → fsRoot = …\projects
node writer/server.mjs --project projects/demo → GET /scene: project=demo clips=1 prototypes=2
```

往返那条不是在 demo 上做的：测试把 `projects/demo` 整份拷进临时目录再写，仓库里不留 `.bak`。

**下一步**：#005 起 B0b2，见文末「下一步」。

---

## #003 · 2026-12-11 · B0a：五份 schema 落到能过真实 demo，七条负例全红

**做了什么**
- `contract/schema/`：`primitives.ts`（id / 实例 id / 秒 / 时长 / box / 相对路径）、`project.ts`、`clip.ts`、`behavior.ts`、`prototype.ts`、`baseline.ts`、`index.ts`。五份文档顶层 `.strict()`；`params`（Behavior）与 `spec`（Prototype）用 `z.record`，**内部不锁**。
- `contract/validate.ts`：唯一入口 `validate(schema, doc, file?) → { ok, data } | { ok: false, errors: [{ path, message }] }`；把 zod 的 `unrecognized_keys` 从"挂在对象上"拆成"每个键一条"，报错形如 `project.json → slots`。
- `contract/registry.ts`：`checkPrototypeRegistry(declared, found)` —— 登记表 ↔ 磁盘的**加载期**校验，纯函数，不读 fs（contract 只许 import zod，A9）。
- `contract/types.ts`：brand 坐标 `World`/`Screen`、`Box`、`AttrGroup`、`InstanceView`、`DrawCall`、`FrameInfo`。文档类型一律 `z.infer`，不手写第二份。
- `projects/demo/` 改成 E13 形状：project `version/id/title/clips[{clip,file}]`；intro 补 `duration/entry/cam` 与 4 条行为（appear / move / type / emphasize）；两个 proto 删 `id`，`card.kind` 从 `shape` 改 `card`。
- `tests/schema/`：demo 正例 5 条（读磁盘，不手搓字面量）+ 负例 11 条（七条必备 + fade 缺 dur + engine=code 缺 file + params 放行 + 错误形状）；`tests/fixtures/bad/` 8 份 JSON。

**为什么**
- "#000 的 demo" 写在 E13 定稿之前，schema 若照着它长，等于把草稿固化成契约。所以先让 demo 是 E13 的 demo，再让 schema 过它。
- 登记表的两条负例塞不进 schema：schema 只看单份文档，看不到磁盘；而 contract 不许读 fs。拆成 `writer 扫 → contract 判`，本轮先把判定与用例钉住，B0b 接磁盘即可。
- zod 的 strict 不指字段：issue 挂在对象路径、键名在 `issue.keys`。透传出去只会得到"根对象有多余键"，违反"报错必须指到字段"（todo-1 验收 2）。

**口径变更（旧值留在这里）**
#002 那条写的是「`.strict()` 只开在 `Project` / `Clip` 上」。它与 `todo-1`「`Prototype` / `Baseline` 只到字段齐、拒多余键」直接冲突。定为：**五份文档的顶层对象全部 strict；`params` 与 `spec` 内部不锁**。理由：判"多余键"的着力点是"这份文档允许哪些键"，五份都属于这一类；而 `params` 是动词自有的，锁它等于在 schema 里预判动作参数（A14.1 禁的是万能字段，不是动词参数）。

**怎么验的**

```
npx vitest run tests/schema            → 2 files / 16 tests passed（正例 5 / 负例 11）
npx tsc -p tsconfig.json --noEmit      → exit 0
npx tsc -p tsconfig.host.json --noEmit → exit 0
同目录 rename 覆盖（E:）                → rename ok -> NEW（NEW 覆盖 OLD）
```

负例的报错路径实测：`project.json → output`、`clips/intro.json → behaviors[1].bid`、`clips/intro.json → exit.kind`、`clips/intro.json → id`、`prototypes/text/proto.json`（登记但不存在 / 存在但没登记各一条）、`project.json → slots` + `clips/intro.json → transition` + `prototypes/card/proto.json → id`。

**下一步**：#004 起 B0b1，见文末「下一步」。

---

## #002 · 2026-12-11 · 目录改名 animation-pipeline（补上 i）

**做了什么**
仓库从 `E:\github\anmation-pipeline` 整体搬到 `E:\github\animation-pipeline`。包名、`README` 标题、`todo-1` 的前置条件表、`arch-5` 的目录树里的旧路径全部同步。少 i 的目录已删除。

**为什么**
用户新建的目录是 `animation-pipeline`，脚手架建错了地方。晚改成本更高（历史、路径、文档引用都会跟着错）。

**怎么验的**

```
git rev-parse --is-inside-work-tree      → true，历史完整（3 条提交）
tsc -p tsconfig.json --noEmit            → 0
tsc -p tsconfig.host.json --noEmit       → 0
vitest run                               → 1 passed
vite build                               → 318ms 出包
node tools/project.mjs --project projects/demo
  → root = E:\github\animation-pipeline\projects\demo
```

`node_modules` 是**重建**的，不是搬的（移动时撞长路径 + 文件占用）。`pnpm install` 17 秒。

**下一步**：#003 起，B0a。

---

## #001 · 2026-12-11 · 架构与排期定稿（arch-0…6 / refs / todos）

**做了什么**
- `docs/archs/arch-0.md` … `arch-6.md`：定调、四条铁律、核心抽象、工程文件全字段、取景、UI 两块、代码树、门禁。
- `docs/refs/draw-facts.md`：从旧项目 `E:\github\anim` 的 `骨架与图形.md` / `绘画台寻址API.md` / `legacy/docs/组件化拆分TODO.md` 里核实出的 27 条事实（R1–R27），每条带出处，并标注它钉住了我们哪条 arch。
- `docs/todos/todo-0.md` … `todo-6.md`：6 个批次、20 个段、三阶段动工法、田野账（日数/行数估算）。
- `docs/todos/draft-B0…B5.md`：6 份独立子 agent 只读 arch 写出的草稿，**保留作对照物，不许改**。

**为什么**
先定架构再写代码；而"架构写得对不对"需要一次可证伪的检验——6 份互相看不见的草稿撞出的 17 处缺口，就是那次检验的结果，已全部回填。

**这一轮定死的几条口径（后面容易吵，先记着）**
| 口径 | 内容 |
|---|---|
| 名词 | 系统只有两个名词：实例（空间实体）、clip（时间作用域）。其余皆为无状态的时间函数 |
| 契约变更 | **开发期一律迁移，不做兼容**（A14）。加法直接加；语义变就破坏 + 迁移 + `SCHEMA_VERSION+1`。禁止万能字段、禁止并存第二份契约 |
| 工程根 | 唯一真源 `tools/project.mjs` 的 `resolveProject()`；优先级 `X-Project-Root` > `--project` > `cwd` |
| 路由 | 分两层：文档层 `GET /scene`·`POST /op`·`POST /undo`（进撤销）；工程层 `GET /fs`·`POST /init`·`POST /export`（不进撤销） |
| 程序化原型 | `engine:'code'`，代码在 `projects/<p>/prototypes/<n>/code.js`，引擎在 `runtime/interpreters/code.ts`（arch-1.6 H5） |
| 原型注册 | `project.json.prototypes` 是登记表，磁盘扫描只用来**报错**（未登记 / 登记但不存在都算错），不做自动注册 |
| 可见性 | 绘画区可见可实例化；**摄像区看不到任何原型**（它只有视口） |
| 组件化 | `host/components/` 三个落点：坞壳 `DockFrame` + 原子层 `atoms` + 只渲染一次的 `CanvasHost` |

**怎么验的**
`arch-0` §八 的待定表已清空；草稿与正式版的 17 处差异全部记在 `todo-0` T8。

**下一步**：写代码（#002 先解决目录名）。

---

## #000 · 2026-12-11 · 项目初始化（脚手架）

**做了什么**
`git init` + 目录骨架 + pnpm 依赖 + 配置 + 66 个占位文件。

- 依赖：`zod 4.6.7`（运行时）；`react 19.3.1` / `react-dom 19.3.1`（运行时，A7 限定为外壳）；dev 侧 `typescript 7.0.2`、`vite 8.4.2`、`vitest 5.1.2`、`happy-dom 21.0.4`、`@vitejs/plugin-react 6.3.1`。
- 配置：`tsconfig.json`（contract + runtime，无 DOM 库）、`tsconfig.host.json`（host + tests，带 DOM 与 jsx）、`vite.config.ts`（多页 `app`/`play` + 从 `resolveProject` 取 `fs.allow`）、`vitest.config.ts`（`fileParallelism: false`——会写文件的测试不许并行）。
- 代码目录：`contract/` `runtime/` `writer/` `tools/` `host/` `projects/demo/` `tests/`，22 个目录。
- 每个占位文件**文件头写着它归哪一批哪一段**（例：`host/components/canvas/CanvasHost.tsx` → `B3b · 只渲染一次的宿主组件`）。

**为什么**
让"新东西有唯一该去的地方"在第一天就成立；也让后续每批开工时能按文件头的段落标签直接定位。

**怎么验的**

```
文件（去 node_modules/dist/.git）：105   其中 docs 24、代码 61 个文件 / 298 行
pnpm check:types        → 0 0
pnpm test               → 1 passed（只验工具链）
pnpm exec vite build    → 189ms，app + play 两个入口都出包
```

**两条门禁是故意的红**：`tools/check-layers.mjs` 与 `tools/check-size.mjs` 目前打印"未实现（B0c 段）"并 `exit 1`。
理由：占位门禁报绿比不写门禁更贵——旧项目 `anim` 的 `py.cmd` 把退出码写在 `if` 块里，几个月"绿"全部不可信（`refs/draw-facts.md` R22）。

**踩到的真坑**
TypeScript **7.0.2 移除了 `baseUrl`**，`paths` 必须写成 `./contract/*` 形式，否则直接 `TS5102` / `TS5090` 报错。

**下一步**：#001。

---

## 当前状态快照（随时更新这一节）

| 项 | 状态 |
|---|---|
| 业务逻辑 | **B0 全段完成**（2,348 行，含用例）：五份 schema / `validate` / `registry` / `types` / `paths` / `read` / `write` / `server`（六条路由）/ `fslist` / `projectops` + 三条门禁。`runtime/` `host/` 仍是占位 |
| 能跑的命令 | `pnpm check` ✅（热 19.4 s / 冷 20.5 s，49 passed）· `pnpm gate:self` ✅（三条自检）· `npx vitest run tests/{schema,writer,projectops}` ✅ · `node writer/server.mjs --project projects/demo` ✅ · `node tools/init.mjs <dir>` ✅ · `pnpm exec vite build` ✅ |
| 故意红 | `pnpm build:film`（`compile.mjs` 是 B5c 的占位；`/export` 已按"没产物就是错"处理）· `pnpm probe` / `pnpm verify`（B3） |
| 进程 | **B0 完成**（a / b1 / b2 / c 四段 + 反思）；下一步 B1（runtime） |
| 排期 | 2026-12-11 → 2027-01-11，6 批 20 段，施工日 14.25 天 |

## 下一步：B1 · runtime（`render(t)` 起）

**读什么**
1. `docs/todos/todo-2.md`（B1 的段表与验收）
2. `docs/archs/arch-1.md`（B3/B4/B8/B11）、`arch-1.5`（C1/C4）、`arch-1.6`（H5）、`arch-1.7` D10（`callHash` 两层）
3. `docs/archs/arch-0.md` A2 / A5（`t` 是唯一自变量；同 t 同画面）

**已经可以拿来用的地基**
- `contract/schema/*` 五份 + `validate`（错误带 `file → 字段`）；
- `GET /scene` 能读出一份真实 demo（`{ project, clips, prototypes: [{ path, proto }] }`）；
- 三条门禁在守结构 / 尺寸 / 契约，`pnpm gate:self` 能证明它们会红。

**两条带进 B1 的账**
1. `pnpm check` 冷跑 20.5 s，超 0.5 s——B1 加文件后会更慢，先决定"要不要把 tsc 挪出门禁"或"接受 25 s 并把 J1 的预算改成实测值"。
2. `change.log` 275 行，超 400 行按批拆（规则留主文件，B0 搬进 `docs/logs/change-log-b0.md`）。

**验收**：以 `todo-2.md` 段表为准；B1 的门槛是"新开页面跑到同一 t 逐像素相同"之前先用 `callHash` 顶住。

**开工前已经挡下一次返工**：`todo-2` 原写"B1 只补 `appear` / `move` 两个 schema"，实测现有 `PrototypeSchema`（`{kind,engine,spec,file?}` + 顶层 strict）会把 arch-1.6 H2 的 `FigProto` 整份拒掉（`spec` 缺失、`bones/parts/unit` 全被判多余键）。a 段第一步改成"`Prototype` 按 `engine` 做 discriminatedUnion"，细节记在 `todo-2.md` 前置发现 1。
