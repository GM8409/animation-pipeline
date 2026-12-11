# change.log · 拆分批（#039–#045，draw 功能面勘察 – B6c）

> 从 `change.log` 按 “超 400 行就按批拆” 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---
## #045 · 2026-12-11 · B6c：生成 / 删除实例（按钮 → 一条 appear → 文件 → 重画）

**做了什么**
- `host/app/patch.ts` 加三样：`NewInstance{id,proto,x,y,at}`、`nextBid`（现有 `b<N>` 取最大值 +1）、`freshId`（id 撞名顺延 `A`→`A-2`）、`addInstance(clip, spec)`（末尾追加一条 `appear`，`dur` 0.3，params 只写 `{proto,x,y}`，落盘前跑 `assertNoConflicts`）、`removeInstance(clip, id)`（该 id 的行为整体过滤；一条都没有就抛 `EditError`）。
- `host/app/commit.ts` 加 `commitCreate` / `commitRemove`，都走已有的唯一出口 `commitClip`。
- 新增 `host/app/hooks/useInstanceEdit.ts`：`create` / `remove` / `status` / `busy`，内部共用 `apply(clipId, make, ok)` 壳（找文件 → 写 → 用写回文档替换内存）。
- 新增 `host/app/hooks/useInstanceOps.ts`：把"算落点 + 撤选中 + 发命令"从壳里搬出来（`create` / `remove` / `status` / `busy`），壳只挂按钮。
- 新增 `host/app/proto-box.ts`：`protoCenter(proto)` 用 `measureFig(proto, {})` 量静息盒子的中心偏移。**`appear` 的 `x/y` 是实例原点，不是盒中心**——少减这一下，新卡会往右下偏半个盒子。
- `host/app/AppShell.tsx`：`useInstanceOps(stage, scene, t)`；侧栏加"原型"区（`＋ <kind>` 按钮，testId `create-<kind>`，容器 `proto-list`）与 `instance-status`；把"无工程 / 读取中 / 读失败"三态抽成 `EarlyShell`（壳本身降到 80 行以内）。
- `host/app/docks/PropsDock.tsx`：`onDelete?`，选中时顶部渲染 `删除实例`（testId `delete-instance`，容器 `instance-actions`）。删之前先 `select.clear`，避免坞拿一个已不存在的 id 去渲染属性。
- `tools/probe.mjs` / `probe-app.mjs`：加 `--click <testId>`（`driveClick` 用 DOM `click()` 点按钮并等 900ms 写盘回环）。
- 测试：`tests/host/create.test.ts` 6 条；`tests/integration/create-to-file.test.ts` 5 条（真 writer：多一条行为、重开还在、删 A 不牵连别人、删不存在的抛错且盘上不动）。

**为什么这么做**
- 走"一条 `appear` 行为"而不是"工程级实例表"：`arch-1` B8 推论 1 已经定了数据层没有实例表，实例的存在感来自行为；多一张表就有两个真源。
- 删 = 过滤该 id 的全部行为：`derive` / `pose:<骨>` 都以实例 id 为前提，留下孤儿行为会让 `evaluateAt` 拿不到实例却仍在改状态。
- 居中要在 host 算：`appear` 只认世界坐标，量盒子是引擎私有知识（`measureFig` 在 fig 解释器里），壳不该知道 part.box 长什么样。

**怎么验的**
- `npm run check`：**42 文件 / 411 passed**（#044 的 400 + 新增 11），check-layers / check-size / check-migrate 全绿。
- 真机手测（副本 `projects/.probe-tmp`）：`--click create-card --at 1.2` → 状态栏「已新建 card（46 ms）」，文件里多出 `b6 / card / appear / at 1.2 / dur 0.3 / {proto:"card", x:-160, y:-100}`（= 取景中心 0,0 减盒心 160,100）；截图 `docs/shots/b6c-create-centered.png` 与新卡重合于画面中央。
- 删除入口：`--pick "820,480" --at 1.2` 选中新实例 → 属性坞出现 `删除实例` 与 `appear / at 1.2 / dur 0.3`，截图 `docs/shots/b6c-delete-button.png`。
- 撞红 4 次：① `create-to-file` 第一版 `buildStage` 没给 `loadCode`，demo 的 `spark` 是 `engine:'code'` 直接抛；补 `pathToFileURL` + `MaterialDeps['loadCode']` 后过。② `useInstanceEdit.ts` 的 import 层级写错两次（`../../contract`、`../store`），都是 TS2307 拦下——hooks 目录比 app 深一层。③ `AppShell` 加到 106 行超 80 硬线：先抽 `EarlyShell`（→81），再把两个回调搬进 `useInstanceOps`（→78）。④ 第一版把 `x/y` 直接填取景中心，新卡偏到右下 160/100（`docs/shots/b6c-create.png` 留作对照），补 `protoCenter` 后居中。

**下一步**
- B6d：检查器矩阵（选中类型 → 坞表；实例面板按 proto spec 与动词 params 自动生控件）。
- 仍未接：`postDoc` 的 `base` 乐观锁没有任何 hook 传（`useEditClip` / `useMoveInstance` / `useInstanceEdit` 都是整份写回），并发写会互相覆盖。
- 仍未接：`project.marks`（32 个落点）在 app 页没有"摆到落点"的入口；B6b 做的是连续像素拖动，与 R12 的"离散落点 + 一行指令"还是两条路。
- `probe.mjs` 已顶到 400 行硬线；再加参数前必须先迁移（例如把 `--pick/--click/--mode` 收进一个 `--act` 表）。

## #044 · 2026-12-11 · B6b：拖实例 = 平移整条轨迹，一次拖动一次写盘

**做了什么**
- 新增 `host/app/canvas/drag.ts`：`DragState{kind:'move',ids,from,to}`、`dragStart` / `dragTo` / `dragPx` / `isDrag`（2px 以内算点击）/ `worldDeltaOf`（像素 → 世界增量，返回 `{dx,dy}`）。
- `host/app/patch.ts` 加 `shiftInstances(clip, ids, delta)`：`appear` 的 `x/y` 与所有 `move.to` 一起加位移；`{mark}` 形式的落脚点叠在它的 `dx/dy` 上（不把落点语义改成绝对坐标）；0 位移 / 空选中 / 找不到实例都抛 `EditError`。
- `host/app/commit.ts`：抽出唯一出口 `commitClip`，`commitBehavior` 与新的 `commitInstance` 都走它（写盘后用后端写回的那份替换内存）。
- 新增 `host/app/hooks/useMoveInstance.ts`：与 `useEditClip` 同构（写盘成功才更新 `sceneStore`）。
- `host/app/CanvasArea.tsx`：pointerdown 命中即起拖（未选中的先选中再拖；Shift 只加选不起拖）、pointermove 只更新 `dragRef` 并重画、pointerup 先撤拖影再 `commitInstance`；框选流程不变。
- `host/app/canvas/overlay.ts`：`drawOverlay` 加第 6 参 `shift`，拖动中选中框与四角手柄跟着指针走。
- `tools/probe.mjs` / `probe-app.mjs`：`--pick` 支持 `x1,y1>x2,y2`（down → 4 次 move → up → 等 800ms 写盘）。
- 测试：`tests/host/drag.test.ts` 10 条（状态机、2px 阈值、像素→世界、`shiftInstances` 四种情形）；`tests/integration/drag-to-file.test.ts` 5 条（真 writer：两处一起改、时间轴不长块、重读后画面位移、0 位移与错 id 不写盘）。

**为什么这么做**
- 拖实例不能只改 `appear`：那只是出生点，`move` 会把它拉回去。整条轨迹一起平移才是"拖这个实例"；这不新增行为块，时间轴不多一条，撤销一次就回到拖之前（todo-7 风险 1）。
- 落点不转成绝对坐标：`{mark:'C4'}` 的 `dx/dy` 本来就是偏移槽，叠进去以后"改工程落点、构图跟着走"这条还成立。
- 像素必须在进 patch 之前换成世界单位：像素随窗口大小变，写进文件就漂。

**怎么验的**
- `npm run check`：**40 文件 / 400 passed**（#042 的 385 + 新增 15），check-layers / check-size 全绿。
- 真机手测（副本 `projects/.probe-tmp`，用后删除）：`--pick "900,500>1000,560"` → 文件里 `b1` 的 `x -360→-260 / y -100→-40`、`b2` 的 `to -160→-60 / y -100→-40`、`b3` 的 `-240/40` 未动；截图 `docs/shots/b6b-drag.png` 与 `b6a-object.png` 对比可见 A 右下移约 100/60，选中框跟随。
- 撞红 4 次：① `worldDeltaOf` 第一版返回 `{x,y}`，`shiftInstances` 读 `dx/dy` 得到 `undefined` → `NaN` → 副本被写成 `"x": null` 还重排了格式；**探针当场抓到，demo 未被污染**（副本放在被 gitignore 的 `projects/.probe-tmp`）。② `appear.x/y` 在 schema 里是可选的，`undefined + 10 = NaN`，`tsc` 用 TS18048 拦下，缺省按 0 处理。③ 探针副本放 `%TEMP%` 时 vite 的 `/@fs` 白名单不给读外部目录，`spark` 的 `code.js` 直接 404、stage 建不起来；副本必须放 `projects/` 下。④ probe.mjs 只剩 1 行余量，`--pick` 的拖动语法压在原两行里实现，没有新增 `--drag` 参数。

**下一步**
- B6c：生成 / 删除实例。仍待定的一条：新增实例写"一条 `appear` 行为"还是"工程级实例表"（arch-1 B8 推论 1 说数据里没有实例表，倾向前者）。
- 已知未接：`postDoc` 支持 `base` 乐观锁，但 `useEditClip` / `useMoveInstance` 都没传——并发写会互相覆盖，与 B3c 同一个洞，等接 base 时一起改。

## #043 · 2026-12-11 · 改名：落点 `slot` → `mark`（与 paint 的废弃 slot 脱钩）

**做了什么**
- `contract/schema/project.ts`：`SlotSchema` → `MarkSchema`、`Slot` → `Mark`、`DEFAULT_SLOTS` → `DEFAULT_MARKS`、工程键 `slots` → `marks`（`superRefine` 的重复检查与报错路径跟着改）。
- `contract/schema/verbs.ts`：`move.to.slot` → `move.to.mark`，三条互斥/成对报错的文案改词（`mark 与 x / y 只能二选一` 等）。
- `runtime/slots.ts` → `runtime/marks.ts`（`git rm` + 新文件）：`slotsOf` → `marksOf`、`slotAt` → `markAt`、`assertSlots` → `assertMarks`；`resolveTo` 读 `to.mark`。
- `runtime/evaluate.ts`：`evaluateAt` 的 `opts.slots` → `opts.marks`，`applyMove` 形参改名。
- `runtime/render.ts`：`buildStage` 的加载期检查与 `frameAt` 的求值调用改新名。
- `tests/unit/conflict.test.ts`：落点那 7 条整体改新名（含"换一份 marks 跟着变"）。
- `docs/todos/todo-6.md` 两处、`todo-3.md` 加一行改名注（原文保留）。

**为什么这么做**
- paint 里的 `slot` 是**图层的身体部位分区**（`body` / `hair.back` / `hair.front` / `head` / `face` / `accessory`），默认 `'body'`，而且早已废弃：`core.js` 的 `SLOTS` / `SLOT_LABEL` 定义并导出但零 import，渲染/排序/命中都不读，`doc/normalize.js:27,59` 还主动 `delete sh.slot`，只剩 `layer.add/update/import` 的参数透传。
- 我们这套是 R12 的**命名落点**（A1–H4，32 个），真正的出处是 `anim/player/runtime/stocks/stage.js:509` 的 `ST.slots`，那边有测试断言 32 个、`slotName(410,600)==='C4'`，是活的。同名不同义，用户已经先混了一次；改名的成本现在最低（B6b 会开始写 `move.to.mark`）。

**怎么验的**
- `npm run check`：**38 文件 / 385 passed**，check-layers / check-size 全绿（改名没有动任何判据）。
- `grep -n "\bslots\b|DEFAULT_SLOTS|slotsOf|assertSlots|slotAt|SlotSchema" --include=*.ts --include=*.tsx --include=*.mjs .`：代码侧 0 命中，只剩历史文档里的旧写法（change-log-b1 / todo-2 / todo-3 原文）。
- 未跑 `pnpm verify`：它含 `check:baseline`，与本次改名无关（基线求值只吃坐标数值，不吃键名）。

**下一步**
- B6b：拖动 → `move`/基础变换；`move.to.mark` 是 agent 侧的写法，人拖产生的是世界坐标。

## #042 · 2026-12-11 · B6a 补：把 D11（编辑态按完成态画）接到 app 页

**做了什么**
- `host/app/canvas/island.ts`：`RenderOpts` 加 `edit?: boolean`，原样转给 `renderFrame`；同日补 `hitAll` 的 alpha 过滤（`alpha ≤ 0.01` 不参与命中，与 `pickAt` 同一条判据）。
- `host/app/CanvasArea.tsx`：`chrome()` 里定 `edit = mode !== 'object'`，既传给 `render` 也传给框选用的 `frameAt`——可见面与命中用同一份口径。
- `host/app/session.ts`：`visibleIn` 的**编辑分支从"只亮选中"改为不限制（全部可见）**；注释同步改。骨架分支不动（仍只显有骨实例）。
- 测试：`tests/integration/island.test.ts` 加 1 条（同 t=0 下播放态 alpha≈0、点不中，编辑态 alpha=1、点得中，再切回播放态不残留）；`tests/host/session.test.ts` 的编辑态那条改成"选中谁都不影响可见面"。
- 截图：重拍 `docs/shots/b6a-edit.png`（t=2.60）与 `b6a-d11-edit-t02.png`（t=0.20），新增对照 `b6a-d11-object-t02.png`。

**为什么这么做**
- D11 是第一次调查（`docs/refs/draw-facts.md` R6）直接给出的设计：编辑/暂停时 `appear` 视为已完成、`type` 视为整句、`morph/pose` 视为终值。runtime 从 B1 起就支持 `edit:true`（`evaluate.ts` 每个动词都有 edit 分支），但 app 页**从来没传过**——B6b 的拖动会先把半透明的实例拖起来，手感从第一步就是错的。
- 编辑态收窄成"只亮选中"是把 draw 的 `active` 作用域读成了"隐藏其余"。实测证据：t=0.20 收窄后画面上只有一张灰卡、文案一个字都没有，摆位时看不见邻居与文字——这不是隔离，是盲操作。
- `hitAll` 漏 alpha 是同一次撞红抓到的：`pickAt` 在 t=0 返回 null，`island.hit` 却返回 `'A'`。两份判据不一致，说明"透明的不抢点击"只写在了一处。

**怎么验的**
- `npm run check`：**38 文件 / 385 passed**（#041 的 384 + 新增 1）。
- 同 t=0.20 的两张对比：`b6a-d11-object-t02.png` 卡片灰色半透明、无字；`b6a-d11-edit-t02.png` 卡片纯白不透明、文案整句在位（`type` at=1.0 还没到也照样整句——D11 的直接证据）。
- `b6a-edit.png`（t=2.60）重拍后是"白卡片 + 完整文案 + 选中框"，不再是"只剩卡片"。
- 撞红 1 次：新用例第一版断言"t=0 播放态点不中"，红了——`hitAll` 当时只查盒子没查 alpha，补上过滤才绿。

**下一步**
- B6b：拖动的落点要带 `edit` 口径（浮层坐标取 `frameAt(..., {edit:true})` 的盒子，与画面一致），其余按 `todo-7.md` 走。

## #041 · 2026-12-11 · B6a：三态 + 选中（点选 / Shift 加选 / 框选）

**做了什么**
- 新增 `host/app/session.ts`（6 个值导出）：`Mode` / `Selection{shapes,bones}` / `EMPTY` / `hasBones`（看动作表里有没有 `pose:*`，不读 proto 私有字段）/ `visibleIn`（对象=全部、编辑=选中、骨架=有骨）/ `select`（单选替换、Shift 切换、空点清空）/ `boxSelect`（盒相交、半开区间）/ `nextMode`。
- `host/app/state.ts`：`timelineStore` 加 `mode` 与 `selection`；`selectedId` 降为派生快照（同一处写，旧坞不动）。
- `host/app/commands.ts`：会话命令扩到 8 种（`select` / `select.box` / `select.clear` / `mode` / `key` / `seek` / `play` / `pause`），全部不碰文件。
- `host/app/canvas/island.ts`：`render(t, { only, overlay })` + `hitAll(x,y)`（`hit` 改成 `hitAll()[0]`，只留一份判据）。
- 新增 `host/app/canvas/overlay.ts`：选中框 + 四角 6px 手柄 + 框选带；只在帧画完以后叠，坐标走 `screenBoxOf`（与命中同一个取景数）。
- `host/app/CanvasArea.tsx`：`pointerdown/move/up` 全流程——命中即选、Shift 加选、空白拖框选、原地空点清空；播放中不叠编辑器 chrome。
- `host/app/AppShell.tsx`：rail 三态按钮（对象 / 编辑 / 骨架）+ `Tab` / `Esc` / `1` `2` `3` 快捷键 + `data-mode` / `data-sel-shapes` / `data-sel-bones`。
- `runtime/render.ts`：`render` 加 `only`——只影响像素，`frameAt` 与 `callHash` 仍按全部实例算。
- `host/app/main.tsx`：`?t=` 把播放头钉在某一刻（截图与"同一帧三种可见面"靠它）。
- `tools/probe.mjs` / `probe-app.mjs`：加 `--mode` / `--no-play` / `--pick x,y` 三个参数。
- 测试：`tests/host/session.test.ts` 11 条 + `tests/integration/island.test.ts` 加 2 条（only 不动 hash、overlay 在帧后、hitAll 顺序）。

**为什么这么做**
- 用户口径：人要画就必须有手感，"不止拖，还有选中、三个隔离状态；命令给 agent，我人来肯定得拖"。所以先把**选中与隔离**做掉——它们是拖动的前置：没有选中就没有拖动对象，没有三态隔离，拖一下会跨模式改错东西。
- 三态隔离落在"像素面"而不是 DOM 显示：`render` 的 `only` 只少画，不动 `frame`——否则 B5 的 25 帧基线会随"当时选中谁"漂，门禁会变成假红。
- 骨架态判据用动作表（`pose:<骨>`），不读 fig 的 `bones` 数组：越过引擎边界等于把编辑器钉死在 fig 上。

**怎么验的**
- `npm run check`：**38 文件 / 384 passed**（B5 的 371 + 新增 13），check-layers / check-size 全绿。
- 三态截图（同一帧 `t=2.60`）：`docs/shots/b6a-object.png` 卡片+文案都在、A 有选中框；`b6a-edit.png` 只剩选中的卡片（文案被作用域挡掉）；`b6a-skeleton.png` 两者都在（都是 fig）。
- 无骨实例的隔离证据在 body 段 `t=4.20`：`b6a-body-object.png` 有黄星（code 引擎、无骨），`b6a-body-skeleton.png` 黄星消失只剩卡片。
- 撞红 4 次，都记下来免得下次重犯：① overlay 的角点数组推断成 `number[][]`，`hx` 可能 undefined；② 探针合成 `PointerEvent` 的 `pointerId=0`，`setPointerCapture` 抛 `InvalidPointerId`（已 try/catch）；③ 探针的 `drivePick` 自己会播 1 秒，导致 `?t=2.6` 截图落在 1.00（已加 `--no-play`）；④ `probe.mjs` 被新参数撑到 402 行 / main 87 行，被 check-size 拦下（拆出 `switchMode`、压掉调试行）。

**下一步**
- B6b：`drag.ts` 种类表 + 浮层跟随 + 松手落一条 `ins.move/scale/rotate` → `postDoc` → 重新 load；验收 `tests/host/drag.test.ts` + "拖一次 = 一次 `/op`"。

## #040 · 2026-12-11 · 口径变更：人拖是前门，落成命令；B6 段表（todo-7）

**做了什么**
- `docs/archs/arch-4.md`：G12 里「不做编排时在画布上拖实例」**标记作废并保留旧值**，新口径 = 人拖/点选/框选是前门，但只生产命令（`dispatch` → 一条工程命令 → `postDoc` → 重新 load），agent 走同一张表；UI 不许直接改 `sceneStore`；拖动过程只改浮层、松手落盘一次。G13「编排改位置怎么输入」从"未决"改为"已定：人拖 + 数值输入两条都开，都落命令"。
- 新增 `docs/todos/todo-7.md`：B6 四段表（B6a 三态与选中 / B6b 拖动成命令 / B6c 生成与删除 / B6d 检查器矩阵）、要动的 9 个文件、会话三档数据结构（`Mode` / `Selection` / `DragState`）、三条风险（基础变换 vs `move` 行为、浮层不许进 `frameAt`、一次拖动只能一次 `/op`）。

**为什么这么做**
- 用户口径：「我画的话必须得有手感，而且不止拖，还有选中、三个隔离状态；命令给 agent，我人来肯定得拖」。旧 G12 与这条冲突，且旧理由（怕手抖改坏文件）已由"拖动只改浮层 + 松手落盘 + `base` 乐观锁"承接，继续挂着只会让下一批开工时再犹豫一次。
- 顺序按依赖排：选中 → 三态 → 拖 → 生成 → 检查器。没选中就没有拖动对象；没三态隔离，拖动会跨模式改错东西。

**怎么验的**
- 口径改动是文档，`grep -n "G12\|G13" docs/archs/arch-4.md` 可核对新旧都在（旧值以删除线 + 引用块保留）。
- `todo-7.md` 每段都写了可执行的验收命令（`npx vitest run tests/host/*.test.ts`）与"明确不做"，没有"应该没问题"。
- 未跑代码门禁：本条目只改文档，`pnpm check` 的输入未变（下一条 B6a 落地时才跑）。

**下一步**
- B6a：`state.ts` 加 `mode` / `selection`，`commands.ts` 加 `mode.set` / `select`（多选），`interact.ts` 加 `hitAll` 与包围盒，`AppShell` 放三态开关；验收 `tests/host/mode.test.ts` + `select.test.ts`。

## #039 · 2026-12-11 · draw 功能面勘察：两份清单（ui / interact）+ 18 张界面截图

**做了什么**
- 起原 draw（`E:\miniconda3\python.exe apps/paint/server.py --port 8778`，`http 200 len=39553`，pid 9256），playwright 1.57.0 三个脚本共截 **18 张** 界面图到 `docs/shots/draw/`；`docs/shots/draw-000-boot.png` 为首图；`DRAWLAB.capabilities()` 落 `docs/shots/draw-capabilities.json`（58 命令 + 16 坞 + 初始 state）。
- 新增 `docs/refs/draw-ui.md`（119 行）：左 rail 4 项、侧栏菜单 5 项、工程视图、图层视图、三模式工具组、16 坞逐个控件表、右键 pop 8 项、状态行/提示条/toast，末尾一张「draw vs 我们」12 行落差表。
- 新增 `docs/refs/draw-interact.md`（165 行）：58 命令表（29 落盘 / 29 本地）、三模式能力矩阵（`modePolicy.js`）、作用域 `all/active/tree/bound`、视觉降暗系数、选择模型、20 种拖拽 kind、绑定语义、骨架七步流程、编辑草稿事务、快捷键 12 条、落盘时机、draw 没有的 4 项、6 条可迁移抽象。

**为什么这么做**
- 用户的心智模型已定为「最终产物 = 原 draw 全部功能 + 摄影页，其他功能都不会掉」，所以先把 draw 的功能面固化成可核对的清单，而不是凭印象补功能。
- 命令是稳定契约、DOM 会变（见 `draw-facts.md` R13），所以清单以 `capabilities` 为准，截图只作对照。
- 顺带纠正一个误判：**一个实例可以绑多根骨**（`shape.binds` 是数组、还可叠逐点 `wts`），不是「一实例一主骨」。`draw-facts.md` R2.2 早写过，这次在界面侧拿到实测：`ds鲸鱼娘 副本3 测试骨架` = 5 层 / **14 骨 / 21 个绑定实例**，「头发后」→ `binds:['b45']`。

**怎么验的**
- `node -e` 读 `draw-capabilities.json`：`commands 58 project 29 docks 16`。
- 18 张图 66–472 KB；三个脚本结束时 `errors: []`（0 条 pageerror）。
- 姿态对比有图：`skeleton.pose {"b23":35}` 前后（`draw/112-pose-before.png` / `113-pose-after.png`），两侧发辫有可见位移。
- 作用域实测：椅子工程（零绑定）切骨架模式**画布全空**；带骨工程切骨架模式只见已绑定实例——印证 `modePolicy.js` 的 `visibleShapes:'bound'`。

**下一步**
- 待用户定口径再动手：①「draw 全部功能」的优先级（实例生成 / 几何编辑 / 点线面 / 手绘 / 权重 / 参考图）；②G12「不做画布拖实例」与新心智模型是否冲突（draw 自己也走命令摆位，见 R12 命名落点）。
- 口径定了再建 `docs/todos/todo-7.md` 段表，不直接改代码。

---
