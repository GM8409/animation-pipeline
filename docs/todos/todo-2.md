# todo-2 · B1 runtime（12-14 → 12-19，6 天）

> 正式版。草稿见 `draft-B1.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**一个矩形按 t 动，且能双击打开**。这一批是整个项目唯一"写错要推翻"的一批。

---

## background（来自 draw 的实测）

1. **骨的可变参数是角度**：`{x, y, ang, len, limit}`，`ang` 单位度（R1）。不是我的偏好，是被用过一年的形状。
2. **骨 / skin / socket 是三样**：socket 独立于骨与 skin，道具与相机都挂它（R2）。B1 只画一张卡用不到，但 `proto.json` 形状里必须有。
3. **IK 是编辑期解算**：`R.aim` 返回新 pose，落盘的是角度（R3）。`pose(bone,deg)` 就是它的落点。
4. **蒙皮与权重 draw 有，我们主动不做**（R4）。是取舍，但注释里不许写"暂不支持"——按 D1，没有就进不了片子，字段根本不出现。
5. **`depth` 现在就得在契约里**：`z = 1 + (zoom−1)*depth`，全员 1 看不出差别，所以最容易省掉（R5）。
6. **编辑态不是 `render(t)`**：draw 编辑时按"入场已完成"画，否则东西被 `at` 藏起来（R6）。

---

## 要动的文件

```
runtime/time.ts             Secs 工具、缓动（easeInOut 等）
runtime/ledger.ts           从 clip.behaviors 收集 id + carry → 实例表
runtime/evaluate.ts         B1 只有两个动词：appear、move
runtime/render.ts           render(t, {edit}) / frameAt / ledger()
runtime/cam.ts              B1 只做"单矩形直接返回"，多 key 插值留 B4
runtime/framing.ts          world → screen（含 letterbox 与 depth）
runtime/interpreters/registry.ts
runtime/interpreters/fig.ts 读 proto.json：骨链变换、part 绘制、measure、actions 派生
runtime/interpreters/code.ts 加载工程的 code.js：导出形状校验、actions 全量校验、调 draw/measure（H5）

host/components/canvas/CanvasHost.tsx   <canvas> + ref，只渲染一次
host/play/main.tsx          B1 唯一入口：createRoot(<CanvasHost/>) + 时钟
host/play/clock.ts          rAF，t += dt，可暂停

tests/unit/{ledger,evaluate,cam,framing}.test.ts
tests/integration/play-determinism.test.ts
```

`contract` 里这一批要补的只有：`Behavior.params` 的 `appear` / `move` 两个 schema。

---

## 数据结构形状

```ts
// proto.json（arch-1.6 H2）
{ kind, unit?, bones[], parts[], sockets? }
Bone    { id, parent, at:[x,y], angle, len, limit? }
Part    { id, bone, box, shape }
Socket  { id, bone, at, rot?, world? }

// spec（arch-1.6 H3）—— 注意位置不在里面
CardSpec { w, h, r?, fill?, stroke?, lineWidth?, text?, fontSize?, align? }

// 每帧产物（arch-1.7 D10 / D11）
FrameInfo { t, callHash, calls: DrawCall[], instances: InstanceView[] }
DrawCall  { proto, entry, params（规范化后）, box }
```

`appear.params`：`{ x, y, effect?: 'pop'|'slide'|'drop'|'fade', dur?: Secs, alpha?: number }`——照抄 draw 的 `enter` 效果名（R7/R8）。
`move.params`：`{ to: {x,y} | {slot: string}, ease?: string }`。

---

## 验收怎么跑

```bash
npx vitest run tests/unit tests/integration
node tools/probe.mjs host/play.html      # 能开、无 pageerror
```

1. **纯度**：同一 t 连调 `frameAt` 三次，`callHash` 全等；
2. **跨页面**：两个独立页面（两次 `probe` 跑）跑同一 t，`callHash` 相同；
3. **能播**：`play.html` 连播 5 秒无 error，`__perf.frames > 250`；
4. **可 dump**：`ledger()` 能列出"这一帧有谁、各自盒子"，且 `instances` 长度与该 t 的活跃实例数一致；
5. **编辑态真存在**：一条 `at: 0.5` 的 `appear`，`edit:false` 时 t=0 不可见、`edit:true` 时可见（D11 的最小验证）。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 1.5 | 读 B0 的施工记录与实际产物；核 `Clip` 字段够不够；读 draw 里 `render(t)` 的原调用点；假设表填完 | — |
| a 单帧 | 0.5 | `fig` 把 `proto.json` 画成一个静止矩形，`measure` 正确 | `npx vitest run tests/unit/fig` |
| a2 程序化 | 0.5 | `engine:'code'`：加载 `code.js` → 校验导出形状与 `actions` → 调 `draw`、`measure` | `npx vitest run tests/unit/code-engine`（坏 actions 必须被拒） |
| b 账本 | 1 | `ledger` 只从 clip 重建 + `appear` 两种写法 + `move` | `npx vitest run tests/unit/ledger`（两种 appear 各一条） |
| c 时钟与 hash | 1 | `frameAt` + `callHash` + `framing` + `play.html` + 编辑态开关 | `node tools/probe.mjs play.html` |
| 反思 | 1.5 | 纯度测试、五问逐条答 | — |

> 估算约 1,320 行。b 段是最可能超 500 的：如果 `appear` 的两种写法把段顶满，**把 `move` 挪到 c 段头半天**，不要靠加班。两条 `appear` 都得留——只留一种等于没验"延迟入场"。
>
> a2 段是本批唯一"新引擎"的活（arch-1.6 H5）。它有两个不许省的分支：`measure` 缺省时返回 box、`actions` 校验失败时**加载期就拒**（不许"先跑起来再说"）。若 a2 超时，允许退到"只校验不执行"，但必须在收工反思里点名，并把它挪进 B5 的开工前置。

---

## 风险

1. **纯度一旦破了，后面全错。** 任何"结构没变就复用账本""上一帧的 alpha 再乘一下"都会让 `callHash` 在某些 t 上漂，而且漂得不规律。
2. **`measure` 与 `draw` 不一致。** 盒子说 100×60、画出来 104×60，选中框就会偏 2px，而且只在特定缩放看得见。B1 就要有一条"`measure` 与绘制期捕获的盒子相等"的断言。
3. **`depth` 省掉，B4 重写变换链。** 全员 1 时它不产生任何差别，这正是它会被省掉的原因。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| `render` 的 `edit` 是第二参数还是独立函数 `renderEdit` | 第二参数（一个函数一套逻辑，别开两条路） | D5 |
| `callHash` 用 `crypto.subtle` 还是自己写一个 FNV | Node 与浏览器都要能算 → 用纯 JS 的 32/64 位 hash，别用 WebCrypto（异步） | D5 |

---

## 已知坑

1. **`play.html` 是"新页面同 t 同 hash"这条验收的唯一载体。** 没有它，这条只能靠单测自证，等于没验。
2. **账本每次从 `clip.json` 重建，中间不许缓存。** 缓存一加，`callHash` 就会在结构回退时漂。
3. **`calls` 要可读。** 只给 hash 等于只给红灯；基线失败时人要能看出"哪一条多了"。
4. **`card` 的位置不在 `spec` 里。** 塞进去，B2 的 `appear` 就没有初值可带，"静态构图也是行为"当场破。
5. **`edit:true` 不许改冲突检测。** 它只是"看得见"，冲突仍按真实时间判。
6. **`code.js` 在 dev 与产物里必须是同一份文件。** dev 动态 `import()`、编译期内联（H5）。一旦有人为了让产物好打包而写第二份实现，`callHash` 的跨机可比性当场作废。
7. **`actions` 校验失败要停在加载期。** "先跑起来再说"意味着一个坏组件会把整份工程的账本搞脏，而报错点会飘到渲染深处。

---

## 阶段一 · 前置分析（D1 → D2 半天）

| 要确认的 | 去哪看 |
|---|---|
| B0 实际交了什么（不是声称交了什么） | `todo-1.md` 阶段二施工记录；`GET /scene` 真能读出 demo 吗 |
| `Clip` / `Behavior` 的字段够不够 B1 用 | `arch-1.7.md` D3、`arch-0.md` §七 五份定名 |
| 参照处照抄还是改进 | `refs/draw-facts.md` R5（相机 depth 视差，照抄）、R6（编辑态画法，改进成 `render(t,{edit})`） |
| 我们的 `render` 与 draw 的差别在哪个参数上 | `E:\github\anim\apps\paint\src\` 里 `render(t)` 的调用点 |

**本批待验假设**

1. [未验] `Clip.behaviors` 的数组顺序足以决定求值顺序，不需要额外的 pass 序；
2. [未验] 编辑态只影响"是否已完成入场"，不影响 `move` 的插值；
3. [未验] `frameAt` 每帧全量重算（不缓存）在 60 fps 下够用；
4. [未验] `frameAt` 的 `pixelHash` 在 dev 与测试环境（happy-dom）下一致。

### 前置发现 1（已实测，2026-12-11）：`Prototype` 装不下 `FigProto`

上面第 40 行写的"这一批 `contract` 只补 `appear` / `move` 两个 schema"是错的。拿 arch-1.6 H2 的形状跑现有 `PrototypeSchema`：

```
fig 形状 → rejected
  prototypes/card/proto.json → spec | Invalid input: expected record, received undefined
  prototypes/card/proto.json → unit | 多余的键 "unit"
  prototypes/card/proto.json → bones | 多余的键 "bones"
  prototypes/card/proto.json → parts | 多余的键 "parts"
```

原因是 B0 把 `PrototypeSchema` 定成了 `{ kind, engine, spec, file? }` 且**顶层 strict**——当时只有 `card` 一种原型，`bones/parts` 没处落。而 arch-1.6 H2 的 `FigProto` 是 `{ kind, unit?, bones[], parts[], sockets? }`，**没有 `engine`、没有 `spec`**；`code` 引擎才是 `{ kind, engine:'code', file, spec }`。

所以 a 段开工第一步不是写 `fig.ts`，是先改契约：`PrototypeSchema` 改成按 `engine` 的 `z.discriminatedUnion`——`fig` 分支 = FigProto（`spec` 不许有），`code` 分支 = `{ kind, engine:'code', file, spec }`，`card` 分支维持现状。这是**加法**（A14），`SCHEMA_VERSION` 不动；但 `projects/demo/prototypes/card/proto.json` 与 `text/proto.json` 要各补一个 `engine`，`published` 的两份 demo 文档同步改。

> 这条记在这里的原因：它的失败形状是"能跑通、但 `proto.json` 永远只有一个扁平的 `spec`"，于是 `fig` 解释器只能读 `spec.w/h` 画一个盒——`measure` 与绘制都对，`bones` 却从第一天就没了。跟 R5 的 `depth` 是同一种错。

### 前置发现 2（已定稿，2026-12-11）：绑定不是 "skin 对象"

查了 `apps/paint/src` 的实现（`rig/pose.js:86-120`、`binding.js:1-3`、`doc/normalize.js:185-223`、`rig/weights.js:436`）：draw 里**没有 skin 这个数据对象**，它是三层——`shape.binds`（对称多对多关系）+ `bone.wtR`（范围半径）+ `shape.wts[i]`（点级权重，归一化，`null`=点静止），变形是每点加权 `p' = Σ wᵢ·rigidAt(...)`。旧 `kind:'skin'` 实例类型已降级成 `geo`。

我们只取其中一层，并把两件事分开命名（细则见 `arch-1.6` H2.1）：

| 关系 | 形状 | 范围 | 改像素 |
|---|---|---|---|
| 形变 | `Part.bone` → `Bone.id` | 同一实例内，多对一 | 会 |
| 挂接 | 实例根 → 另一实例的 `Socket` | 跨实例 | 不会（变换父级，B8） |

**"一根骨绑两个实例"不成立**：骨在原型、姿态在个体，每份骨变换只作用于本实例的 parts。draw 的"道具挂手上"其实是把绘制回调挂在 socket 上（回调无 id、无盒子、不可选中），我们要求道具是实例，才多出"实例根挂 socket"这一步。

因此 a 段的 schema 改动变成三处：`Prototype` 按 engine 分联合（发现 1）、`Part.paint` 三型（发现 2）、四条校验（单根 / 父先出现 / `part.bone` 存在 / id 唯一）。`wts` 与 `binds` **不进 schema**；导入期的多骨权重点按拒收处理（H1-3 的取舍变成可判定规则）。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 12-11 | 契约：`Prototype` 改按 `engine` 分联合；`Part.paint` 三型；H2.2 四条校验；`fixtures/docs` 四份样例 | zod v4 的 `discriminatedUnion` 要求每个分支**自带**判别键，靠外层联合会补不行 | `FigProtoShape` 里补 `engine: z.literal('fig')` |
| 12-11 | a 段：`interpreters/fig.ts`（骨链 / measure / 绘制 / 能力派生）+ `registry.ts` | `cos(90°)` 的浮点尾数让盒子变成 `200.00000000000003`，`-0` 也会出现 | `round4` + 零归一，写进用例手算 |
| 12-11 | `ShapePaint.rect:{w,h}` → `radius` + `part.box` 唯一尺寸 | 上一版自己埋了"尺寸两个来源" | 当场改掉，图省一次返工 |
| 12-11 | 姿态迁出 `spec` 进 `structure`，位置只认 `at`，`box` 降为派生快照 | 定位用 `box − 本地量` 反推，`box` 又由姿态派生 → 转骨会把实例挪走 | 三条隔离断言钉住；`createMaterial` 统一 async |
| 12-11 | a2 段：`interpreters/code.ts`（导出形状 / 能力表全量校验 / 源码门禁 / measure 缺省）+ demo 落地一只 `spark` | ① H5 的 `draw(ctx,box,spec,t)` 与 D7 的属性组冲突：`t` 是一条 `writes` 覆盖不到的通道；② 默认值在 `code.js` 的 `spec` 与 `proto.json` 的 `spec` 各有一份 | ① 去掉 `t`（口径变更 #012）；② 钉死 `code.js` 一处，`proto.json.spec` 必须为空 |
| 12-11 | b 段：`ledger.ts`（轨道派生 + 加载期参数校验）、`evaluate.ts`（appear / move）、`time.ts`、`verbs.ts`、`round.ts` | ① todo-2 的 `appear.params` 写了 `dur?`，与 `Behavior.dur` 重复；② `0.7 − 0.5` 的浮点尾巴进了 alpha；③ 12 个文件时 `pnpm check` 20.4 s，超 J1 的 20 s | ① `dur` 归行为，参数不收；② 出口统一 `round4`（并收掉三处重复实现）；③ `isolate:false` → 4.6 s |
| 12-11 | c 段：`render.ts`（buildStage / clipAt / frameAt / render / screenBoxOf）、`hash.ts`、`framing.ts`；`appear.params.proto` 让实例第一次绑上原型 | B0 的 demo 里 `A` 与 `T:line1` **没有任何字段说自己是哪个原型**——E13 没有实例表，`id` 只是个字符串 | 口径：`appear.params.proto` 必填（口径变更 #014）；demo 的 intro 重写，两实例都补 appear |
| 12-11 | c 段（二）：`CanvasHost` / `raster2d` / `clock` / `play.html` / 真 `probe.mjs` | 探针第一次跑就抓到：`vite --port 5188` 的 `5188` 被 `resolveProject` 当成工程名，工程根变成 `<cwd>/5188` | `resolveProject` 加 `ignorePositionals`；探针判据改"服务答了 HTTP"，不匹配带 ANSI 的日志 |
| | | | |

---

## 阶段三 · 收工反思（D5-D6，五问逐条答）

**1. 夹具冒充逻辑：没有在 b/c 段反推，但有一处"假绿"是本轮才抓出来的。**

反推的判据是提交史，不是自我感觉。`projects/demo/clips/intro.json` 一共只有三个版本：
`e03b518`（脚手架占位）→ `0495da6`（B0a，**那时 `appear` 还没有任何实现**，`evaluate.ts` 不存在）→ `bc6a7b9`。
也就是说那两条 `appear`、`opacity: [0, 1]`、`move` 的落点，是在实现之前手写的示意数据；c 段只补了 `proto` 这个当时才发现缺的字段，**没有为了让断言变绿而改数字**。这条成立。

但同一份证据也暴露了反向污染：`opacity` 这个名字是 B0 的 demo 先这么写的，`todo-2` 原文写的是 `alpha: number`，实现跟着 demo 走（#013 记了这次口径变更）。方向是"文档 → 手写示意数据 → 契约"，不是"实现 → 数据"，可以接受；但它**不是**"先定契约后写数据"，得承认。

真正的问题是夹具冒充了**证明**：

- `frame.test.ts` 开头写着「`box` 相等 → measure 与 draw 没打架（风险 2）」。**这是假的。** `InstanceView.box` 就是 `measureFig` 的输出，拿它去和 measure 比，比的是同一段数学的两次调用。风险 2 要求的那条断言，B1 其实一直没有。
- 本轮补上：`fig.test.ts` 里加 `extentRecorder`——带仿射栈的 `Raster`，在 `rect` 时把四角过当前矩阵，算出"draw **真发出去**的像素范围"，再和 `measureFig` 比。三条用例（静止 / 根骨 90° / 子骨 90°）。
- 并且验了它能红：把 `fig.ts` 的 `raster.rect(box.x, …)` 挪 1px，19 条里红 4 条；改回即绿。**没撞过红的门禁不算门禁。**

**2. 兼容层在长：0。**

`legacy|deprecated|compat|backward|shim|@ts-ignore|as any` 在 `contract/` `runtime/` `host/` `tools/` 全零命中。`Prototype` 按 engine 分联合是**替换**：`card`/`text` 的 `proto.json` 补 `engine: 'fig'` 之后，B0 那个扁平 `spec` 形状直接不再被接受，没有留兜底分支。仓库里剩下的"占位"注释都在 B3+ 的 host/writer 骨架里，是排期内的空壳，不是旧口径的托底。

**3. 散弹式修改：一处真散弹，已记下不给 B2 埋雷。**

按"同一事实要在几处重复书写"判，不按文件数（a2 段 17 个文件里有 8 个是测试与文档，那不算散）。

- 已消掉的：`round4` 原本 fig / code / evaluate 各一份，b 段收成 `runtime/round.ts`。
- 真散弹：**出生初值的四个字段在 schema 与 evaluate 各判一次**——`verbs.ts` 里 `x/y` 成对、`w/h` 成对，`evaluate.ts:58-59` 又写一遍 `params.x !== undefined && params.y !== undefined`。加第五个字段（B2 的 `rotate0`、B4 的 `z`）就得改两处，忘一处就是"通过了校验但没生效"。
- 处置：B2 开工第一条，把"出生初值"收成一张 `{ 参数名 → 落到 InstanceState 哪个字段 }` 的表，两边都从表里走。已写进 B2 前置。

**4. `evaluate.ts` 是不是在长成第二个渲染器：没有，但有两条入口要钉住。**

151 行，只算四个量：在不在、坐标、尺寸、透明度（`focus` 原样传出）。它不产生任何 `Raster` 调用，也不读 `proto` 的内容——只读 `proto` 这个名字。几何全在 `interpreters/*` 与 `render.ts`。

两条会让它变形的入口：

- `focus` 现在恒等 1、`size` 对 fig 会被 `measure` 盖掉——都是 B4/B5 的占位字段，占位最容易被当成"顺手在这里算一下"。
- B2 的 `type` 要按字数改宽，那时最省事的写法就是在 `evaluate` 里调 `measure`。**一旦调了，它就开始依赖原型，`callHash` 也会跟着原型文件的顺序漂。** 钉死的边界：`evaluateAt` 只返回标量与坐标，量尺寸只许在 `render` 里、以 `InstanceState` 为输入做。

**5. 作废的假设：一条半验、一条作废、一条刚量出来。**

`todo-2` 阶段一列了四条待验假设，逐条结账：

| # | 假设 | 结论 |
|---|---|---|
| 1 | `behaviors` 数组顺序足以决定求值顺序 | **半验**。`ledger` 有"同刻保持文件顺序"的用例，但只覆盖"同一刻、两个不同实例"；**同一实例同一刻两条行为**（`appear` 与 `move` 撞在 0.4）没测。后者才是真风险：现在靠 `switch` 的顺序，`appear` 在前是因为数组里它在前。 |
| 2 | 编辑态只影响"是否已完成入场"，不影响 `move` 插值 | **验了**。`frame.test.ts` "edit 不改别的动作：A 的位置仍按 t 求值"。 |
| 3 | 每帧全量重算在 60 fps 下够用 | **量了**：`frameAt` 0.152 ms/帧（demo 2 实例 5 行为，3000 次均值），60 fps 预算 16.6 ms，余量约 100 倍；`buildStage` 0.005 ms/次，"每帧不缓存账本"这条代价可以忽略。**但 demo 太小**，50 实例是线性外推（≈7.6 ms），没实测。 |
| 4 | `frameAt` 的 `pixelHash` 在 happy-dom 与 dev 下一致 | **作废**。根本没有 `pixelHash`：`callHash` 哈希的是指令序列，不碰像素。原假设问错了对象——像素级一致（字体度量、抗锯齿）进不了指令序列，那要靠 B5 的基线图。`callHash` 只能保证"同一份指令"，不能保证"同一张图"。 |

**本轮顺带发现、未修（记在这里，别当已解决）**

- `tsconfig` 没开 `noUnusedLocals`：`fig.test.ts` 里 `drawFig` 是死 import，活了一整天没人报。已删 import，但门禁仍然缺这一项。
- 风险 2 的断言现在是"范围一致"，不含圆角外的视觉溢出（`radius` 在盒内，忽略是对的）；`paint.type:'path'` 的 `path` 走 `extentRecorder` 时不计入（`path` 是空实现），B5 的矢量部件需要另补。
- 累计断言数 148（原 145 + measure↔draw 3 条）。
