# change.log · 拆分批（#046–#055，B6d – B7i）

> 从 `change.log` 按 “超 400 行就按批拆” 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---
## #055 · 2026-12-11 · B7i：骨架态只画/只点选中实例的骨（多实例不再互相抢）

**做了什么**
- `host/app/canvas/bones.ts`：新增 `focusOf(stage, frame, ids)` → 只返回"选中且有骨"的实例 id；`drawBones` 与 `hitBone` 各加一个可选 `opts.focus`，非空时只处理这些实例。`hitBone` 的第 6 参从 `tolerance` 收成 `opts{tolerance?, focus?}`（参数已经 5 个，再加一个位置参就没人记得住顺序）。
- `host/app/CanvasArea.tsx`：骨架态浮层先 `focusOf(stage, painted, now.selection.shapes)` 再 `drawBones(..., { focus })`。
- `host/app/canvas/pointer.ts`：`grabBone` 先算一次 frame 与同一个 `focus`，再 `hitBone(..., { focus })`——**看得见的骨才点得中**。原来 `frameAt` 被调了两次（一次内联给 `hitBone`、一次给 `jointOf`），顺手合成一次。
- 测试 `tests/host/bones.test.ts` +3 条（新造两实例 stage）。

**为什么这么做**
- B7d 修过"两只实例都有 `root` 时一起高亮"，但那只修了**高亮**。骨仍然满屏都画、都能点：选中 A 之后去点它 40px 外的空白，可能就选中了 B 的同名骨，`deg` 改的是谁说不清。这是同一个病的另一半。
- draw 的做法是"骨架态先选实例、再显示它的骨"（`110-bound-instance.png` + `111-skeleton-tree.png` 只列选中那只会话）。我们沿用：选中有骨的实例 → 只画它；什么都没选 → 画全部（先进来看全貌，不要一进骨架态就空白）。

**怎么验的**
- `npm run check`：**48 文件 / 468 passed**（465 + 3），tsc×2 / layers / size / migrate 全绿。基线 25 帧全绿（浮层不进 frame，这是应然结果）。
- 单测三条：① 只给 B 时 `rect`/`text` 各 2、线 1；不给 focus 时各 4、线 2；② `focusOf` 对不存在的 id 返回空 → 退回画全部（这条防的是"选了一张图，骨架态全空"）；③ 同一坐标 `focus:['A']` 命中 `{A,upper}`、`focus:['B']` 返回 `null`。
- 真机：临时双实例工程（`.probe-focus`，B 的 arm 在 x=200,y=200），骨架态 t=1.2：
  - `docs/shots/b7i-unfocused.png`：空白处点一下（"点选（没中）"）→ **两只骨都在**，A 的前臂 -45、B 是直臂，侧栏两行实例、骨架区显示"先选一个有骨的实例"。
  - `docs/shots/b7i-focused.png`：点 A 的前臂 (915,485) → **B 的骨从画面上消失**，A 的 `fore` 亮黄加粗，侧栏树高亮 fore、坞 `deg -45`。
- 撞红 2 次：① 测试里用了 `focusOf` 但 import 只加了 `drawBones/hitBone`（ReferenceError，两条红）；② `hitBone` 第一版把 `focus` 加成第 7 个位置参——写测试时就发现"`hitBone(...,6,['A'])` 到底第 6 个是容差还是 focus"读不出来，改成 `opts` 对象才收住。

**下一步**
- 骨架编辑仍缺：新建骨 / 改父骨 / 改骨长 / 蒙皮权重 / 绑定统计（"已绑定 N 项"）。
- 侧栏骨树不滚动到可见；深树只能靠手动滚。
- `project.marks`（32 个落点）在 app 页仍没有"摆到落点"入口；删除实例也没校验 `derive.from` 依赖。

## #054 · 2026-12-11 · B7h：`base` 乐观锁接通（读版本 → 带版本写 → 别处改过就 409）

**做了什么**
- `writer/read.mjs`：`readJson(rootDir, file, hashes?)` 改为读 **Buffer** 再解，顺手 `sha256` 记进 `hashes`；`readProject` 逐文件累积并返回 `hashes`。`/scene` 在 `server.mjs` 是 `{ok:true, ...scene}` 展开，所以版本自动随附，不用改路由。
- `host/store/dispatch.ts`：`Loaded` 加 `hashes`（`raw.hashes ?? {}`）；`Posted` 加 `hash`（`body.hash ?? ''`）。
- `host/app/state.ts`：`SceneState` 加 `hashes`，初值 `{}`。**放 store 独立字段，不塞进 `Scene`**：hash 是"文件版本"，不是片子内容，塞进去会波及所有手造 `Scene` 的测试，也会让"改一刻画面"看起来像"换了一份工程"。
- `host/app/hooks/useSceneLoad.ts`：四处 `set` 全部带上 `hashes`（这个 store 是**整体替换**，漏一处就把版本擦成 `undefined`）。
- `host/app/commit.ts`：`commitClip(target,file,next,base?)` → `postDoc(...,base)`；`commitBehavior/commitInstance/commitCreate/commitRemove/commitPose` 全部加可选 `base` 透传；`CommitResult` 加 `hash`。
- 四个写盘 hook（`useEditClip` / `useMoveInstance` / `useInstanceEdit` / `usePoseEdit`）：写前取 `state.hashes[file]` 当 base，写成功后把 `result.hash` 并回 `hashes`。**这一步是锁真正闭合的地方**：不回写，第二次编辑必 409，等于把编辑做成只读。
- 新增 `tests/integration/lock-to-file.test.ts` 6 条（真 writer / 真磁盘）。

**为什么这么做**
- 后端 `writeDoc({base})` 的 409 从 B0 就在，`dispatch.postDoc` 也早就支持第 4 参——缺的只有前端：没人传 base，`loadScene` 也没把版本拿出来。**五个批次以来，两个人的改动互撞都是后写覆盖先写，一个字都不报。**
- hash 必须算在**磁盘字节**上，与 `write.mjs` 的 `hashFile` 同口径。若走 `readFile(abs,'utf8')` 再 `update(text)`，遇到 BOM/换行差异就会与写侧算出不同的值——**那等于永远 409，锁变成砖**。

**怎么验的**
- `npm run check`：**48 文件 / 465 passed**（459 + 6），tsc×2 / layers / size / migrate 全绿。
- `node tools/check-baseline.mjs`：intro 8 / body 9 / outro 8 全绿（这一批不碰求值，基线应一动不动）。
- `lock-to-file` 6 条断言了完整链：① `/scene` 的 `hashes[clips/intro.json]` 与本地 `sha256(文件字节)` 逐字相等；② 带 base 写成功后回的 `hash` 就是新文件 sha256 且与原值不同；③ 拿上一次回的 hash 再写仍放行（链不断）；④ 绕过 `/op` 直接改盘后拿旧 base 写 → 抛 `409`，且**盘上留的是别人的 `duration: 9.5`**，我这一笔没落；⑤ 重读之后再写就通（409 不是死锁）；⑥ 不传 base 仍无条件覆盖（老调用点不变）。
- 真机回归：骨架态 t=1.2 同手势拖 `fore`（915,485 → 990,400），落盘仍 `"deg": -47.5`，`docs/shots/b7h-drag.png`——说明 base 链在真界面上也没把原来能写的写挂。
- 撞红 2 次：① `open-flow.test.tsx` 的 `beforeEach` 手造 `SceneState` 少了 `hashes`（TS2345），补 `{}`——正是"必填才不会被忘"的证据，若当初写成可选，这里就静默跳过；② `useInstanceEdit` 的 `apply` 壳签名是 `(target,clip,file)=>...`，加 base 后必须同步改三处调用点的箭头函数参数表，tsc 一次全拦下。

**下一步**
- 409 目前只到状态栏一句"没写进去：POST /op 409"，**没有"重读并重试"**：最小方案是人工刷新，按钮化留到有并发实测需求时再说。
- `probe.mjs`（400 行）/ `probe-app.mjs`（8 导出）仍顶格，下一次动 probe 必须先迁移成 `--act` 表。
- 骨侧仍缺：新建骨 / 改父骨 / 改骨长 / 蒙皮权重 / 绑定统计；骨架态也没做"只画选中实例的骨"。

## #053 · 2026-12-11 · B7g：指针三段搬出 `CanvasArea`（399 → 223 行，行为一字未改）

**做了什么**
- 新增 `host/app/canvas/pointer.ts`（262 行）：`createPointer(deps)` 只做组装，`onDown` / `onMove` / `onUp` / `grabBone` / `grabInstance` 是模块级函数，`capture` / `release` / `normRect` / `angleOf` / `PoseDrag` 一并搬入。依赖全用结构化的 `Slot<T> = { current }`，这一层不认 React。
- `host/app/CanvasArea.tsx`：399 → **223 行**。剩下的只有"建孤岛、挂监听、按 t 重画、滚轮 / 双击"四件事；三段指针变成 `createPointer(...)` 的一行组装 + 三个 ref 赋值。
- 没有新测试：这是搬运，`459 passed` 一条不多一条不少就是判据；另外补了两张真机图作回归证据。

**为什么这么做**
- `CanvasArea.tsx` 已经顶到 399/400，B7 后面每一件（骨拖动之外的命中扩展、视图记忆）都会碰它。这次不拆，下次就得在一行余量里挤。
- 为什么不是"再拆一个 hook"：指针逻辑不产生状态，只读写 ref 与 store，做成 hook 会多一层 React 语义而没有收益；做成纯工厂，测试可以不挂 React。

**怎么验的**
- `npm run check`：**47 文件 / 459 passed**，tsc×2 / layers / size / migrate 全绿。
- **同手势同结果**：拆之前 `b7e-drag.png` 的手势（915,485 → 990,400，骨架态 t=1.2）在拆之后重跑，落盘仍是 `"deg": -47.5`——同输入同输出，这是"没改行为"最硬的判据。
- 真机 `docs/shots/b7g-drag.png`（骨架态拖 `fore`：树高亮 fore、坞 `deg -47.5`）与 `b7g-object-pick.png`（对象态点选仍命中 A）。
- 撞红 3 次：① `createPointer` 第一版把三段都写在工厂体内，175 行超 80 硬线——拆成三个模块级函数才过（判词"它同时在管三件事"也说对了）；② 删 import 时把 `chrome()` 还要用的 `isDrag/dragPx` 与 `drawBones/drawAim` 一起删了，tsc 四处拦下；③ 平移分支我第一版手写成 `{...view, ox: ox + dx}` 而不是调 `panBy`——等于悄悄换了平移实现，发现后改回，`panBy` 是唯一入口。

**下一步**
- `postDoc` 的 `base` 乐观锁：`writer` 侧 409 早就实现，`dispatch.postDoc` 也支持传参，只差调用方与 `loadScene` 把 hash 暴露出来——这是欠了五轮的并发覆盖问题，下一项就做它。
- `probe.mjs`（400 行）/ `probe-app.mjs`（8 导出）仍是顶格，下次加参数前必须先迁移成 `--act` 表。

## #052 · 2026-12-11 · B7f：侧栏骨架树（从画布选骨到"树上也能选骨"）

**做了什么**
- `runtime/interpreters/fig.ts`：加 `figTree(proto)` → `{id, parent, depth}[]`，只给名字与层级。
- `runtime/bones.ts`：加 `BoneNode` / `boneTreeOf(proto)`（code/host 引擎返回空）。
- 新增 `host/app/docks/BoneTree.tsx`：只在骨架态挂载；根骨前缀 `◇`、子骨 `·`；按 `depth` 缩进 12px；选中骨换黄底黄字；空态分两句（"先选一个有骨的实例" / "xx 没有骨"）。
- `host/app/AppShell.tsx`：`SidePanel` 多收 `mode` 与 `bones`，由"选中实例 → 它的 proto → 工程里的原型原文"算出 `pickedProto`；点树上的骨走 `select.bone`（与画布点骨同一条命令）。
- 测试：`tests/host/bones.test.ts` +2 条（三骨链的 depth 是 0/1/2；code 引擎没有树）。

**为什么这么做**
- 画布上的骨只有 2px 宽、6px 容差，糊在一起时只能靠树来选；draw 的 `030/111-skeleton-tree.png` 也是这一套。
- 树只吃 `{id,parent,depth}`：`Bone` 的 `len/limit/angle` 是引擎私有，侧栏不该拿到——**能拿到就会有人开始在树上改骨长**，那是另一件事（B8 的骨架编辑）。

**怎么验的**
- `npm run check`：**47 文件 / 459 passed**（457 + 2）；layers / size / migrate 全绿。
- 基线 25 帧全绿（这一批只加了一个侧栏组件与两个纯函数）。
- 真机：骨架态 t=1.2 点 `upper` 骨中点 (880,520) → `docs/shots/b7f-tree.png`：侧栏出现 `骨架 / ◇ root / · upper（黄底）/ · fore`，坞显示 `upper`。
- 撞红 2 次：① `BoneTree` 第一版签名收 `scene` 而 `AppShell` 传了 `session` 形状的东西，编译期就缺 `mode`/`bones` 两个参数——SidePanel 一直是"只收 selectedId"，这次要显式把模式与骨传下来；② `AppShell` 里 `mode`/`selection` 不在 `SidePanel` 作用域（TS2552），补 props 才好。

**下一步**
- 树的节点上没有"已绑定 N 项"（draw 的权重统计）：我们没有蒙皮权重，硬加一个假数比不写更糟。
- 骨的选择在树上与画布上都不会"滚动到可见"（树很深时点不中远端），暂留。

## #051 · 2026-12-11 · B7e：拖骨写姿态（`pose:<骨>` 按时序生效，这是本轮唯一改到求值的一处）

**做了什么**
- `host/app/patch.ts`：加 `setPose(clip, {instance,bone,deg,at,dur})` + `wrapDeg`（规范化到 (-180,180]、**只留 0.1°**）。规则：当前时刻有块覆盖就改那块的 `deg`；没有就新建一块（`bid` 顺延，`dur` 缺省 0.3）。同刻多块覆盖 → 直接拒并列出 `bid`。
- `host/app/commit.ts`：`commitPose` 走唯一出口 `commitClip`。
- `host/app/hooks/usePoseEdit.ts`：与 `useEditClip`/`useInstanceEdit` 同构的写盘链路（先写盘、用写回文档替换内存）。
- `host/app/canvas/bones.ts`：`jointOf`（骨的关节像素）、`drawAim`（关节到指针的虚线 + 角度读数）。**部件不跟预览**：姿态还没落盘，先转肉就是在显示一份不存在的画面。（2026-12-14 注：B8d3 重写拖拽走 `jointOf` / `tipOf` 之后 `drawAim` 没接回、`tipOf` 也没人调；两条已按决定删掉，要做 aim 时专门重做，不让这段旧代码冒充"已完成"。）
- `host/app/CanvasArea.tsx`：骨架态点骨 → 选中 + 起拖；拖动只更新浮层 aim；松手角度变化 >1° 才发一条 `/op`。
- **`runtime/evaluate.ts`（唯一碰到求值的改动）**：`applyPose` / `applyDerive` 的 `edit` 分支前置了 `if (t < behavior.at) return`。编辑态的"完成"= 已经到点的块，不是"全段最后一块"。
- 测试：`tests/host/pose.test.ts` 6 条（新建块 bid 顺延与 `270 → -90`；覆盖时刻改块不增条；重叠被拒；首尾相接不算冲突；NaN 拒；别的实例同名骨不受影响）；`tests/integration/pose-to-file.test.ts` 5 条（真 writer、真磁盘、真重读：新建 b3、重读后 `fore` 端点按 20° 算得出、覆盖时刻只改 b2、重读后按 -60° 画）；`verbs-extra.test.ts` 两条 derive 用例按新时序改写。

**为什么这么改**
- 先前的 `applyPose` 在编辑态**无条件**把 `structure[骨]` 设成该块的 `deg`，于是"数组里最后一块赢"。我第一版集成测就撞上了：在 t=1.0 拖 `fore` 改 b2 为 -60°，重读后画出来还是 20°（b3 的值）——**人在早期调姿态，被远期关键帧盖住**，预览和结果永远对不上。appear 提前生效（D11）是为了看见完整构图；姿态提前生效只会让人失准，两者不是同一件事。
- 拖骨不新建"越拖越多"的块：一个段里连拖五次就多五块同骨行为，冲突判定与"哪块算数"立刻变成谜。
- 0.1° 而不是 4 位小数：像素级小数会让"同一个手势两次拖出不同文件"，撤销也失去意义。

**怎么验的**
- `npm run check`：**47 文件 / 457 passed**（445 + 6 + 5 + 2 改写），tsc / layers / size / migrate 全绿。
- `node tools/check-baseline.mjs`：三段 25 帧全绿——`evaluate` 的时序改动只影响 `pose`/`derive`，demo 里没有这两类动作。
- 真机：`projects/.probe-pose`（bones 副本）骨架态 t=1.2，从 `fore` 骨中点 (915,485) 拖到 (990,400) → 截图 `docs/shots/b7e-drag.png`：坞里 `fore` / `deg -47.5`（原 -45），磁盘 `clips/pose.json` 的 b2 `"deg": -47.5`。
- 撞红 3 次：① 集成测期望漏了实例 `at` 偏移（-200, -20），received 14 / expected 214——把 `foreEnd` 改成返回相对原点的端点；② `applyPose` 的"末块赢"直接让两条断言对不上，逼出上面的时序修正；③ 修正后 `verbs-extra` 的"t=0 就已派完"变红，按新口径改写并补一条"未来的姿态不提前"。

**下一步**
- **`CanvasArea.tsx` 已 399 行（400 硬线）**：下一次动它之前必须先拆（候选：`downRef/moveRef/upRef/wheelRef` 四段指针逻辑抽成 `canvas/pointer.ts`，只留 ref 绑定）。
- `probe.mjs` 仍是 400 行顶格、`probe-app.mjs` 8 个导出顶格，同样不能再加参数。
- 拖骨还没有撤销入口（`/op` 已可回退，但 UI 上没按钮）；也没有"骨长/骨链增删"的编辑——draw 的骨架树（新建骨、改父、绑权重）整块还没做。

## #050 · 2026-12-11 · B7d：点骨选骨（骨命中 + 骨带实例身份）

**做了什么**
- `host/app/canvas/bones.ts`：加 `hitBone(stage, frame, viewport, x, y, tolerance=6)` 与 `distToSegment`。倒序遍历实例（后画的在上，与 `hitAll` 同优先级），6px 内取**最近**的一根骨，换算用与 `drawBones` 同一个 `pixelOf`。
- `host/app/session.ts`：`Selection.bones` 从 `readonly string[]` 改成 `readonly BoneRef[]`，`BoneRef = {instance, bone}`。理由写在类型注释里：骨名只在一份素材内唯一，两只实例都有 `root` 时字符串会让两边一起亮，`pose:root` 也分不清改谁。
- `host/app/commands.ts`：`select.bone` 写 `[{instance: cmd.id, bone: cmd.bone}]`。
- `host/app/docks/Inspector.tsx`：`bones: readonly BoneRef[]`，`BonePanel` 取 `bones[0].bone`。
- `host/app/CanvasArea.tsx`：骨架态在 `hitAll` **之前**先 `hitBone`，命中就选那根骨；落在部件上才回落到"选这根实例的根骨"（B6d 的旧行为）。
- 测试：`tests/host/bones.test.ts` +2 条（3px 内命中 / 30px 外不命中；2 倍视图下按新坐标命中、旧坐标不命中）；`inspector.test.ts` 两条改类型。

**为什么这么做**
- B7c 把骨画出来了，但点它没反应：人看得见却选不中，比看不见更难受——"画有手感"里最基础的一条是"看到什么就能点中什么"。
- 用距离而不是盒子：骨是线段，盒子命中会让"点在骨旁边三十像素"也算选中，几只实例叠在一起时会分不清点的是哪根。
- 骨选中必须带实例：这是**已经存在的 bug**，之前 `bones: ['root']` 在两只实例上都画出黄色高亮，坞里的 `deg` 也说不清在改谁。

**怎么验的**
- `npm run check`：**45 文件 / 445 passed**（443 + 2），tsc / layers / size / migrate 全绿。
- 真机：`projects/bones` 骨架态 t=1.2，点前臂骨中点（画布 915,485）→ 截图 `docs/shots/b7d-fore.png`：前臂骨变亮黄加粗、上臂仍是橙、坞显示 `fore` / `deg -45` / `b2 · 0.6s → 1.4s`。对比 B7c 的 `b7c-bones.png`（点部件 → 只会落到 `root`）。
- 撞红 2 次：① `Selection.bones` 改类型后 `drawBones` 的调用点仍传 `['upper']`（TS2322）与 `Inspector` 测试传 `['b23']`（TS2769）——两处都是"改了一处真相、忘了下游"，靠 tsc 拦住；② `hitBone` 若不 `reverse` 遍历，两只实例重叠时永远命中先画的那只，与实例命中的规矩相反。

**下一步**
- 骨的**拖动**：现在只能"选骨 + 在坞里改 `deg`"，draw 是拖末端自动写姿态。这需要骨末端命中 + 拖拽 → `pose:<骨>` 命令，属 B8。
- 骨高亮目前画在所有可见实例上；真到了多实例同屏，还要考虑"只亮选中实例的骨"（暂按"能看见就能点"处理）。

## #049 · 2026-12-11 · B7c：骨架态画骨（骨链叠在压淡的实例上，`len` 第一次有消费者）

**做了什么**
- `runtime/interpreters/fig.ts` 加 `figSticks(proto, pose)`：每根骨从关节（父链变换后的 `at`）沿自身朝向画 `len * unit`，返回 `{id,x1,y1,x2,y2}`。坐标相对实例原点。
- 新增 `runtime/bones.ts`：`Stick` + `boneSticksOf(proto, pose)`。**为什么单开**：`Bone`/`Part` 是引擎私有类型，host 只该拿到四个数字；`code`/`host` 引擎没有骨，返回空数组而不是抛。
- `runtime/render.ts`：`Stage` 加 `prototypes`（素材只给"量与画"，骨链几何要原型原文）；`render` 加 `dim`（透明度乘数，缺省 1）。
- 新增 `host/app/canvas/bones.ts`：`drawBones(raster, stage, frame, viewport, picked)`——每根骨画线 + 关节方块 + 骨名，选中的骨换黄、加粗到 3px；零长骨只留关节，名字再抬一行（否则与首个子骨的名字叠成一坨）。
- `host/app/canvas/island.ts`：`RenderOpts.dim` 透传（与 `only`/`view` 同级，只改像素）。
- `host/app/CanvasArea.tsx`：骨架态 `dim: 0.35`；浮层按模式分派——**骨架态画骨、不画实例选中框**（draw 的骨架态里框是噪声），框选带照旧。
- 新增手测工程 `projects/bones/`（三骨 `root→upper→fore` + `pose:fore -45°`）：demo 的 `card` 只有一根零长 `root`，压根画不出骨链；不动 demo 是为了让 25 帧基线零风险。
- 测试 `tests/host/bones.test.ts` 5 条：零长根骨、`unit=2` 与 90°、姿态沿父链累积、code 引擎返回空、`drawBones` 的调用计数（2 关节 + 2 骨名 + 1 条线）。

**为什么这么做**
- 骨架态之前只换坞、画布一个像素都不变——人点进骨架态等于"界面变了但画面没变"，这是"画起来没手感"最硬的一条。
- `len` 从 B1 就在 schema 里，直到这一版才第一次被读：**允许写而没人读的字段等于没有字段**，骨"多长"在画布上一直是不可见的。
- 骨头不自己算：host 一律经 `screenBoxOf`（含 depth 视差）+ 同一个 `view`，否则缩放一格骨链就与实例分家。
- 压淡实例而不是隐藏：骨要能对着部件判"这根骨管哪块肉"，全隐藏就只剩线架子。

**怎么验的**
- `npm run check`：**45 文件 / 443 passed**（438 + 5），tsc×2 / layers / size / migrate 全绿。
- `node tools/check-baseline.mjs`：**intro 8 / body 9 / outro 8 帧全一致**——`dim` 与 `Stage.prototypes` 都没碰基线。
- 三张三态截图（同一工程、t=1.2）：`docs/shots/b7c-bones.png`（骨架态：实例压淡、`root`/`upper`/`fore` 三段骨、前臂 -45° 抬起、无实例框、坞显示 `root`）、`b7c-object.png`（实心 + 蓝框 + 四角手柄、无骨）、`b7c-edit.png`（同对象态、无骨）。
- 撞红 4 次：① `raster.text` 的 `align` 在类型上是必填，只写 `font/color` 直接 TS2741；② 第一版骨名 11px 贴着骨线，截图上 `upper` 被线穿过去读不出来 → 抬 11px；③ 零长 `root` 与首个子骨共用一个关节、两行字叠成一坨 → 零长骨的标签再抬 13px；④ 骨架态部件不透明、橙色骨线被深蓝块压住 → 加 `dim` 压到 35%，同 draw 的骨架态观感。

**下一步**
- 骨的**拖动**还没做（现在只能选根骨、改 `pose` 的 `deg`）：draw 是"拖末端、自动写姿态"，这需要骨末端命中 + `pose:<骨>` 的拖拽命令，属于 B8 的"骨架编辑"。
- `selection.bones` 目前只存骨名、不存所属实例：两个实例都有同名 `root` 时会同时高亮。要修得把骨的选择键改成 `实例/骨`。
- 手测工程 `projects/bones` 只有 1 段、1 原型，够验骨链但不够验"多实例叠骨"。

## #048 · 2026-12-11 · B7b：画布视图（滚轮缩放 / 中键平移 / 双击适配）

**做了什么**
- 新增 `host/app/canvas/view.ts`：`Viewport{scale,ox,oy}`、`applyView` / `unapplyPoint`（互逆）、`zoomAt`（**以指针为锚**，不锚就会滚一下画面往左上飞）、`panBy`、`fitTo`（留 16px 边、不放大超过 1）、`MIN_SCALE 0.1 / MAX_SCALE 8`。
- `host/app/canvas/island.ts`：`RenderOpts.view`；把"画一帧"抽成模块级 `paintFrame`（`createIsland` 96 → 79 行）；视图非恒等时**先按整块画布铺底色**，再在 `translate/scale` 里画实例（底色放进变换里会被缩放，右下角露浏览器白）；`hitAll` 用 `unapplyPoint` 把指针换回视图前坐标——命中与像素走同一条链。
- `host/app/canvas/overlay.ts`：`drawOverlay` 加第 7 参 `viewport`，选中框与手柄先 `applyView` 再画（不跟着缩放就是"框在这儿、卡在那儿"）。
- `host/app/CanvasArea.tsx`：`viewRef`（只活在会话里，不落盘、不进 `frame`）、`wheel`（`passive:false` + 1.1 倍/格）、中键或 Alt+左键拖动平移、`dblclick` 适配窗口；`chrome()` 把 `view` 同时交给像素与浮层。
- `tools/probe.mjs` / `probe-app.mjs`：加 `--zoom <格>`（`driveWheel` 派发真实 `WheelEvent`，走"事件 → 视图 → 重画"整条链）。
- 测试：`tests/host/view.test.ts` 10 条（applyView/unapplyPoint 互逆、锚点不动、上下限、fit 比例与不放大）；`tests/integration/island.test.ts` +1 条（2 倍放大后 `hit(2x,2y)` 仍命中同一实例、原位置不再命中）。

**为什么这么做**
- 视图与 `cam` 是两件事：`cam` 是片子里的镜头（进文件、进基线、影响输出），视图是"人此刻怎么凑近看"。混在一起会让基线 hash 随"当时缩放到多少"漂。
- 命中必须走逆变换而不是"改 `screenBoxOf`"：`screenBoxOf` 是帧的事实，改它等于让同一 t 的盒子随视图变，`hitAll` 与 `pickAt`（不看视图）会给出两个答案。
- `fitTo` 不放大超过 1：小输出（320×200 的 spark）塞进 1920 画布放大 6 倍只会糊，人要看的是像素。

**怎么验的**
- `npm run check`：**44 文件 / 438 passed**（#047 的 427 + 11），tsc / check-layers / check-size / check-migrate 全绿。
- 真机手测（副本 `projects/.probe-tmp`）：`--zoom 6 --pick 820,480 --at 1.2` → 探针打「滚 6 格（≈1.77×）」「点选 A」，截图 `docs/shots/b7b-zoom.png` 里卡片放大到约 455px 宽、**选中框与四角手柄贴合卡片边缘**（这就是浮层和像素用了同一个 view）。
- 撞红 3 次：① `drawOverlay` 第一版用 `arguments[6]` 取视图、循环变量还和参数同名 `view`，自己就把签名写坏了，重写整份函数。② `createIsland` 加视图分支后 96 行超 80 硬线，抽出 `paintFrame` 才过。③ `probe.mjs` 到 402 行、`probe-app.mjs` 导出 9 个超线——压掉两处空行、把 `evalIn` 收回内部才过线；**这个文件已经不能再加东西了**。

**下一步**
- 探针必须迁移：`probe.mjs` 400 行顶格，`--pick/--click/--zoom/--mode` 该收进一张 `--act` 表或拆成两个文件，下一次动它之前先做这一步。
- 仍未接：`postDoc` 的 `base` 乐观锁、`project.marks` 的落点入口、骨架态画骨（现在是选骨但画布不叠骨）。

## #047 · 2026-12-11 · B7a：侧栏实例列表（draw 的图层列，点一层就选中）

**做了什么**
- `host/app/AppShell.tsx` 的 `SidePanel` 加"实例"区（`data-testid="instance-list"`）：行 = 当前帧的实例（`frameAt(stage, t).instances` **倒序**，与画布命中优先级一致），每行 `id` + `proto`，testId `instance-<id>`，选中行 `data-on="1"` 且底色加深。
- 点击行 → `dispatchSession({ k: 'select', id, additive: event.shiftKey })`；Shift 加选与画布点选同一张命令表。
- `SidePanel` 多收一个 `selectedIds`（= `selection.shapes`）：多选时每一行都能同时高亮，不是只看 `selectedId`。

**为什么这么做**
- 画布上被挡住的实例点不到：draw 用左侧图层列解决（`draw-000-boot.png` 的椅子 7 层），它同时是"这帧有什么"的清单。
- 列表不新造选中语义：走已有的 `select` 会话命令，画布、列表、键盘三条入口最终写的是同一个 `selection`。
- 倒序而不是正序：画布上后画的白卡盖住先画的，列表如果正序排列，人会在"最上面那行"点到最底下的实例。

**怎么验的**
- `npm run check`：43 文件 / 427 passed（无新增用例：这是纯 UI 列表，逻辑一行 `reverse()`），tsc / check-layers / check-size 全绿。
- 真机手测（副本 `projects/.probe-tmp`）：`--click instance-A --at 1.2` → 侧栏出现 `T:line1 text` / `A card` 两行，点 A 后 A 行高亮、画布出现选中框、属性坞显示 `A · card`，截图 `docs/shots/b7-instance-list.png`；探针 `点 instance-A ✓`、无 pageerror。
- 撞红 2 次：① `selectedIds` 加进了类型声明却漏在解构里（TS2552 两处）；② `frameAt` 没 import（TS2304）。都是 tsc 拦住，没进过页面。
- 记账：`probe.mjs` 这一轮又顶到 401 行，压掉一行 `pickA/point` 合并声明才过线——下次动它必须先迁移参数。

**下一步**
- B7b：画布视图（滚轮缩放 / 中键或空格平移 / 双击适配）——现在是死的 1:1，画细部没有手感。
- 仍未接：`postDoc` 的 `base` 乐观锁、`project.marks` 的落点入口。

## #046 · 2026-12-11 · B6d：检查器矩阵（选中什么 → 换一张表），参数控件由 schema 生成

**做了什么**
- 新增 `host/app/params.ts`：`paramFields(action, params)` 用 `z.toJSONSchema` 把 `verbs.ts` 的 schema 翻成字段清单（`path / label / kind / value / min / max / options / blank`），`writeAt` / `eraseAt` 是不可变的两级读写（清空 = 删键）。
- `host/app/patch.ts`：`TimePatch` → `BehaviorPatch`（加 `params`，**整块替换**不是深合并）；`patchBehavior` 改参数前用动作自己的 schema `safeParse`，失败抛 `EditError` 且文案指到出错的键（`to.x 要么都给…`）。
- 新增 `host/app/docks/Inspector.tsx`：按选中类型三张表——选中骨 → `BonePanel`（`pose:<骨>` 的 deg）；选中实例 → `InstancePanel`（身份 + 删除 + 行为块列表，点一块只展开那一块，未选块时全展开）；空 → 空态。`ParamsForm` 按 `paramFields` 生控件。
- 新增原子 `TextInput`（空串 = 删键）、`EnumSelect`（"（不填）" = `undefined`）。
- `host/app/state.ts` 加 `bid`；`host/app/commands.ts` 加 `select.bid`（选块不动实例、换选中实例时清块）与 `select.bone`（选实例 + 它的骨）。
- `host/app/CanvasArea.tsx`：骨架态点实例 = 选它的骨（骨名取自素材动作表的第一条 `pose:*`，工程数据里没有骨）。
- `host/app/AppShell.tsx`：`Inspector` 取代 `PropsDock`；`PropsDock.tsx` 删除，`tests/integration/ui-to-file.test.tsx` 改为渲染 `Inspector`。
- `tools/probe.mjs`：`--mode` 切到点选**之前**（骨架态点实例才是选骨）、`--click` 移到点选**之后**（检查器点块以"已选中实例"为前提）。
- 测试：`tests/host/inspector.test.ts` 16 条（参数表覆盖 8 类动作 + 表外动作无面板；`writeAt/eraseAt`；越界/跨字段/表外动作三种拒绝；`select.bid` / `select.bone` 的会话语义；三张表的渲染）。

**为什么这么做**
- 控件不手写：手写等于把 schema 抄一遍，加一个参数就要改两处，漏一处的表现是"面板上没有那个键"，比报错更难发现。
- `params` 整块换：`move.to` 的 `{mark}` 与 `{x,y}` 互斥，深合并会在"把 mark 换成坐标"时留下 `mark` 键，然后被 superRefine 拒掉，报错还指不到人改的那一下。
- 未选块时全展开：旧的 `dur-b2` 探针与用例依赖"选中实例就能看到块参数"，收窄成"必须先点一块"会把整条手感链断在第一步。
- 骨只能从素材读：`pose:<骨>` 是架构里唯一的骨命名空间（arch-1.6 H2.2），工程数据里刻意没有骨表。

**怎么验的**
- `npm run check`：**43 文件 / 427 passed**（#045 的 411 + 新增 16），tsc / check-layers / check-size / check-migrate 全绿。
- 真机手测（副本 `projects/.probe-tmp`，用后删除）：三张表各一张截图——`docs/shots/b6d-instance.png`（`A · card`、b1 展开，`proto/x/y/w/h/opacity[0,1]` 全按 schema 生成）、`b6d-block.png`（点 b2 后只有 move 展开：`at 0.4 / dur 0.8 / to.x -160 / to.y -100 / to.mark 空 / to.dx 未填`）、`b6d-bone.png`（骨架态点 A → 坞变 `root` + "没有 pose:root 行为"）。
- 撞红 3 次：① 测试夹具手写 `Clip` 字面量漏 `entry` / `exit`、`cam.keys` 用了 `t` 不是 `at`，tsc TS2352 拦下，改成 `ClipSchema.parse` 造夹具。② 新用例没加 `// @vitest-environment happy-dom`，4 条 `document is not defined`；补环境注释后又缺 `IS_REACT_ACT_ENVIRONMENT`，act 一路警告。③ `AppShell` 里的 `Selection` 撞 DOM 的 `Selection`（TS2740 报 20 多个 DOM 属性），改成显式 `import type { Selection } from './session.ts'`。

**下一步**
- B6 四段（a/b/c/d）全部落地，todo-7 的段表走完；下一批按 `todo-0` 的批次表推进（B7 / B8 待定）。
- 仍未接：`postDoc` 的 `base` 乐观锁没有任何 hook 传，三个 hook 都是整份写回，并发写会互相覆盖。
- 仍未接：`project.marks` 在 app 页没有"摆到落点"的入口（B6b 是连续拖动，R12 是离散落点）。
- 记账：`probe.mjs` 400 行顶格，再加参数前必须先迁移（`--pick/--click/--mode` 收进一张 `--act` 表）。

---
