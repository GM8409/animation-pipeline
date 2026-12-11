# todo-3 · B2 编排（12-20 → 12-25，6 天）

> 正式版。草稿见 `draft-B2.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**行为能改，改完画面变，能落盘**。这一批的关键是把"要怎样"变成数据。

---

## background（来自 draw 的实测）

1. **`appear` 的参数直接抄 `viewAt`**：`{visible, u, out, fade}`，效果名 `pop/slide/drop/fade` 是参数不是动词（R7/R8）。
2. **"编排不许拖实例"的可用性答案是命名落点**：32 个落点 + 一行 `move i7 C4 20 -30`，不用扣像素（R12）。
3. **选中要按 id，不走指针**：`selectById` 必须走完整链路，"只改一个字段的测试绿得没有意义"（R10）。
4. **store 必须是真订阅**：draw 的 `reactive.js` 只是"解除反向 import 的替代品"，全仓 1 个消费者（R19）。
5. **selector 不许返回临时对象**：draw 否掉 Proxy 静默生成键（R20）；每次返回新对象会让订阅永远不等。
6. **一行函数调用的同级分支不建表**（R21）。动词分发先用 `switch`。

---

## 要动的文件

```
runtime/evaluate.ts         扩到四个动词：appear / move / type / emphasize
runtime/evaluate.ts         同刻冲突检测（按 AttrGroup，交集非空即抛）
contract/schema/behavior.ts 三个动词的 params 判别联合
contract/schema/project.ts  加 slots?: { id, x, y }[]

host/components/widgets/Scale.tsx          刻度尺（纯函数出刻度 + 拍子标记）
host/components/widgets/BehaviorTrack.tsx  块轨：渲染块、拖右端、派发 drag.edge
host/components/atoms/{Empty,NumberInput}.tsx  B2 只用得上这两个

tests/unit/evaluate.test.ts（含冲突）
tests/unit/behavior-track.test.tsx（happy-dom）
tests/integration/clip-op.test.ts
```

`apps` 目录这一批还不存在（B3 才有外壳），`BehaviorTrack` 先在测试里单独渲染。

---

## 数据结构形状

```ts
// 三个新动词的 params
//   type      { text: string; speed?: number }              // 逐字揭示，写 content
//   emphasize { level?: number; from?: number; to?: number } // 写 attention

// 落点（R12）
Project.slots = [{ id:'C4', x: 400, y: 620 }, ...]
move.params.to 允许 { x, y } 或 { slot: 'C4', dx?, dy? }

// 冲突判据（B9 + D7）
同 clip、同实例、同刻（区间相交）→ writes 交集非空 → 抛
报错体：{ a: bid, b: bid, group: 'position' }
```

`type` 的 `speed` 是"每秒几个字"，不是时长——时长由 `dur` 给，`speed` 与它冲突时以 `dur` 为准并在加载时警告。

---

## 验收怎么跑

```bash
npx vitest run tests/unit tests/integration
node --input-type=module -e "…"   # 或 curl：POST /op 写一份 clip
```

1. **落盘生效**：`POST /op` 改一条行为的 `dur` → `GET /scene` → `render(t)` 的 `callHash` 与改前不同，且差异出现在预期的那一帧；
   **已验**（`tests/integration/op-dur.test.ts`，4 条，真起 writer + 真复制 demo 到临时目录）：`b2` 的 `dur` 0.8 → 1.5，t=1.0 的 x 从 −191 变 −290、`callHash` 变；`base` 错给 409 且文件不动。撞红：删掉写盘后的 `readScene()` → 2 条红。
2. **冲突可读**：同刻两条 `move` → 报错含两条 `bid` 与 `position`；
3. **组件纯**：`BehaviorTrack` 给一组块能渲染出对应数量的块，拖右端派发 `drag.edge` 命令（不落盘、不改数据）；
4. **落点可用**：`move.params.to = {slot:'C4'}` 求值结果等于落点坐标，换 `project.slots` 坐标后同一份 clip 跟着变。
   - 2026-12-11 起这套名字整体改过：`slots` → `marks`、`to.slot` → `to.mark`、`runtime/slots.ts` → `runtime/marks.ts`（理由见 change.log #043）。本条保留当初的写法。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 1 | 看 B1 的 `appear` 到底长在哪（能不能干净迁走）；假设表填完 | — |
| a 动词 | 1 | 单动词求值接口 + `type`/`emphasize`，`appear` 从 B1 迁入 + 多动词并行 | `npx vitest run tests/unit/verbs` |
| b 落点与冲突 | 1 | `slots` + `move` 落点 + 属性集冲突 + 报错体（含两条 `bid`） | `npx vitest run tests/unit/conflict`（含一条"相邻但不冲突"反例） |
| c 轨组件 | 1 | `Scale` + `BehaviorTrack`（零状态，只发命令） | `npx vitest run tests/integration/track` |
| 反思 | 2 | op 写盘 → reload → 画面变；四条验收；五问逐条答 | — |

> 估算约 950 行。a 段有一个真陷阱：`appear` 迁走后 B1 的验收会红一次，那是**应该红**的（迁移动了调用点），改完 B1 的断言口径同批提交，不许留到批末。c 段只要求"能渲染、能派发命令"，样式与手感全留 B3。

---

## 风险

1. **冲突检测容易写成"每次求值都全量两两比较"。** 行为数上百时是 O(n²)。做法：先按 `id` 分桶，再桶内按 `at` 排序扫描。
2. **`type` 的逐字求值与 `dur` 有隐含耦合。** 若 `speed` 与 `dur` 都给了，谁是权威必须先定（建议 `dur`），否则同一份数据两种解释。
3. **组件测试要 DOM 环境。** vitest 默认 node，这批要单独给 `environment: 'happy-dom'`，别把全局改掉。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| 动词分发用 `switch` 还是表 | 先 `switch`（R21：一行调用的分支不建表）；五个以上再考虑表 | D1 |
| `emphasize` 与 `focus` 是否合并 | 已定合并（arch-1.7 D7），`focus` 只在注释里留有别名 | D2 |
| `slots` 是 32 个固定还是可配 | 可配（数组），但默认生成 32 个，跟 draw 一致 | D1 |

---

## 已知坑

1. **报错必须指到两条 `bid`。** 只说"这一刻冲突"等于让人自己在一堆块里找，那条报错会被无视。
2. **B2 的验收不许依赖拖拽。** 一版排期把"拖右端→落盘"当验收，通道其实在 B3；改成"用 op 写一份 clip"，B2 才能独立收尾。
3. **`BehaviorTrack` 零状态。** 自己 `useState` 存"正在拖的块"，摄像区复用它的那天就要拆。
4. **`writes` 是组不是属性名。** 按属性名判，"`move` 与 `appear` 同时改位置"会全部报冲突，而那是最常见的并行。

---

## 阶段一 · 前置分析（D1）

| 要确认的 | 去哪看 |
|---|---|
| B1 的 `appear` 长在哪，能不能干净迁走 | `todo-2.md` 阶段二记录；`runtime/evaluate.ts` 实际形态 |
| `appear` 迁移会不会把 B1 的验收弄红 | `todo-2.md` 验收第 2 条（两种 appear） |
| 参照处照抄还是改进 | `refs/draw-facts.md` R12（32 落点 + `move i7 C4 20 -30`，照抄语义）、R9（命中，暂不抄） |
| 冲突单位"属性集"在 arch 里怎么写的 | `arch-0.md` B9 段、`arch-1.md` 的动词分层 |

**本批待验假设**

1. [未验] 属性集相交能在 clip 加载时一次算完，不必每帧算；
2. [未验] `type` 只写 `content` 一个组，不需要新组；
3. [未验] 落点表存世界坐标后，窗口缩放不影响可用性；
4. [未验] `slot + dx/dy` 的表达力够，不需要"相对实例"的第二种落点语法。

> 四条都要等 b 段的真实数据形状才能验（前置阶段没有 `slots`、没有 `type` 的求值），不假装已经想过。

### 前置发现 1（已修，2026-12-11）：出生初值的字段表

B1 的 `x/y` 成对、`w/h` 成对在 `contract/schema/verbs.ts` 与 `runtime/evaluate.ts` 各判了一次。加第五个字段（本批的 `rotate0`、B4 的 `z`）就得改两处，忘一处就是"通过了校验但没生效"。

改成 `SEED_PAIRS` 一份定义：schema 的 `superRefine` 遍历它判"要么都给"，`evaluate` 遍历它判"两个都有才写"。表与 schema shape 的漂移由 `tests/unit/verbs.test.ts` 守（表里有、shape 里没有 → 红；shape 里有、表里没有 → 红），已撞红验过。

### 前置发现 2（已修）：同刻 `appear` 与 `move`，`move` 会被静默吃掉

`evaluate` 的 `applyMove` 第一句是 `if (!state.exists) return`，而 `exists` 只有 `appear` 会设。于是同一实例同一刻出现 `appear` 与 `move` 时：

- 文件里 `appear` 在前 → 正常；
- 文件里 `move` 在前 → **`move` 整条消失**，位置上停在出生点，`pending` 里也不会出现（那列只记未实现的动词）。

这不是"顺序不同结果不同"那种可以接受的事，是一条行为凭空不见。而且**冲突检测兜不住它**：`appear` 的区间是 `[0.4, 0.41)`、`move` 是 `[0.4, 0.8)`，半开区间相邻不算相交，B2 判不出冲突。

处置：`buildLedger` 的桶内排序加二级键 `VERB_RANK`（`appear` = 0，其余 = 1），出生永远先于写同一实例的其它动词；同刻两条 `move` 仍是真冲突，留给 b 段报，不靠排序掩盖。`tests/unit/ledger.test.ts` 三条用例，拿掉 `VERB_RANK` 会红 2 条。

### 前置发现 3（已定）：冲突粒度是 `structure:<骨id>`，不是整组

B1 收尾留的口子：`structure` 组整组判，会把"两只手同刻各转各的"判成冲突——那是编舞里最常见的并行，等于把姿态功能废掉。

定：`writes` 在契约里仍是**组**（`'structure'`），不把骨名拼进契约；到判据层再展开成 `structure:<骨id>`，报错体写成 `{ a, b, group: 'structure:root' }`。骨名从哪来：能力表里 `pose:<骨>` 的 action 名已经带着，不需要新字段（`fig.ts` 的能力派生就是这样）。

### 前置发现 4（新增约束）：骨 id 不许含 `:`

上一条要"从 `pose:<骨>` 的 action 名解析骨 id"，那么骨 id 里一旦有 `:` 就会歧义（`pose:a:b` 到底是骨 `a:b` 还是骨 `a` 加参数）。`assertFig` 补一条：骨 id 禁止 `:`，加载期就拒。这条不等到 b 段，a 段动 `writes` 展开时就要用。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 12-11 | 前置：`SEED_PAIRS` 收起出生初值；账本加 `VERB_RANK`（`appear` 先）；冲突粒度定 `structure:<骨id>`；`assertFig` 禁骨 id 含 `:` | 同刻 `move` 写在 `appear` 前会**被整条跳过**（`exists` 还没设），而半开区间相邻又不算冲突，冲突检测兜不住 | 排序加二级键，不靠文件顺序；`change.log` #017 |
| 12-11 | a 段：`type` / `emphasize` 两个 schema；`InstanceView` 加 `content`；`evaluate` 扩到四个动词；`fig` 的 text 部件读 `content.text`；`VERB_WRITES` 表进契约 | ① demo 的 `type` 在 1.2 才开始，而 `appear` 在 1.0——中间 0.2 s 会露出原型文案「示例文字」，然后突然变成 1 个字；② `emphasize` 的 `focus` 没有任何视觉消费 | ① demo 的 `type` 改到 1.0；② 写明"B2 只保证数值进账本与 hash，视觉归 B6"，不假装看得见 |
| 12-11 | b 段：`project.slots`（缺省 32 个 `DEFAULT_SLOTS`）+ `move.to` 支持 `{slot, dx, dy}`；`runtime/conflict.ts`（writes 解析 / 半开区间 / `ConflictError`）；`runtime/slots.ts`（解析与加载期校验）；`buildStage` 调两条加载期检查 | ① 第一版冲突检测有两条并列判据（提前退出 + `overlaps()`），把后者改成闭区间，18 条用例一条没红；② 负例 7 原来拿 `slots` 当多余键，`slots` 合法后那条不再红 | ① 删掉 `overlaps()`，只留 `b.at < end` 一条判据，撞红验过；② 负例改用 `instances`（那才是真不许出现的键） |
| 12-11 | c 段：`host/commands.ts`（`drag.edge` 最小命令）；`Scale.tsx`（`ticksOf` 纯函数 + 拍子线）；`BehaviorTrack.tsx`（零状态：拖拽会话写在 `dataset`，不 `useState`/`useRef`）；`tests/integration/track.test.tsx`（happy-dom，12 条） | ① 不加 `IS_REACT_ACT_ENVIRONMENT` 时每条用例刷一行 act 警告；② happy-dom 启动让 `pnpm check` 从 3.5 s 涨到 10.4 s | ① 文件头置位那一个标记；② 记下"再加一个 dom 测试文件就会翻倍"，`environment: 'node'` 仍保持全局 |
| | | | |

---

## 阶段三 · 收工反思（D5-D6，五问逐条答）

**1. 夹具冒充逻辑：冲突检测只造了"必冲突"吗？**
不是，但原来不够，补了两条。现状"该报"6 条（同实例两条 move / `appear` 与 `move` 重叠 / 同骨两条 `pose` / 三块两两各报一次 / 错体带 `conflicts` / 通用动词查表），"不该报"5 条（端点相接 / 时间窗完全隔开 / 不同组并行 / 两只手不同骨 / 不同实例互不相干）。
补的两条确实是缺口：三块用例证明扫描是 i→j 全配对（3 对，不是 1 对不是 6 对）；"隔开"用例与"端点相接"是两种不同的边界，前者测 `break` 会不会因为排序就自洽、后者测半开区间的 `>=`。
撞红：删掉 `if (b.at >= end) break;` → 6 条红（含新增两条）。

**2. 兼容层在长？**
0。`grep deprecated|legacy|compat|@ts-ignore` 在 `runtime/ contract/ host/` 下无命中；`appear.params` 只有 `{proto,x?,y?,w?,h?,opacity?}` 一个入口，没有 `cd`/旧字段分支；`IMPLEMENTED_VERBS` 是"哪些能跑"的白名单，不是兼容开关（未实现的动词进账本 `pending`、求值里 `default: break`，画面上确实没做，不假装）。
唯一像"双份"的是 `InstanceState`（内部累加态，带 `exists`）与 `InstanceView`（出口，带 `proto`/`focus`）——两者形状不同，前者不出模块，不是两套契约。

**3. 散弹式修改？**
一条 `type` 落到画面改了 5 个生产文件：`verbs.ts`（参数）、`types.ts`（`content` 通道 + `VERB_WRITES`）、`evaluate.ts`（求值）、`fig.ts`（把字画上去）、`render.ts`（1 行，把 `content` 传进 args）。前四个是数据流本身穿过契约→求值→绘制，不算散弹。
值得记的反而是**`fig.ts` 那 15 行不该被读成"每个新动词都要碰渲染器"**：`type` 碰的是"text 部件怎么取字"，不是"加一个叫 type 的分支"。下一个动词若只动数字（比如 `zoom`），`fig.ts` 一行都不用改。这条界线要是没划清，B6 的素材自定义能力就会被逼着改 `fig.ts`。

**4. `evaluate.ts` 225 行，要不要按动词分文件？**
不分。四个 `applyX` 各 20–25 行、只依赖 `Acc` 和参数，主体 `evaluateAt` 60 行；分文件会把 `Acc` 的形状复制到 4 个文件里，加动词时要改的地方反而变多。
设一条触发线：**动词到 8 个、或文件过 350 行**，再按"求值函数 + 共享 `Acc` 原地不动、动词搬进 `evaluate/verbs/`"来切。现在切是提前抽象。

**5. 作废的假设**
- ~~"B2 内能验落盘生效（改 dur → 画面变）"~~ **这条假设本身错了**：我判成"要等 B3a 的 op"，其实 `POST /op` 在 B0b 就交付了，缺的只是一条把链路走完的用例。当天补了 `tests/integration/op-dur.test.ts`，4 条绿、撞红 2 条。教训：把"没做"当成"做不了"之前，先查一遍已有路由/工具，别凭印象推排期。
- "`type` 对 `code` 原型也能出字"——作废（`draw(ctx,box,spec)` 没有 content 参数），只进账本与 hash，扩签名推 B5。
- "冲突检测可以放进每帧求值"——作废，加载期算一次（`conflict.ts` 文件头第 1 条）。
- "两条并列判据更保险"——作废，宽的会挡住窄的（#019 已记，arch-6 ⑩）。

