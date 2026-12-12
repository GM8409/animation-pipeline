# B8 骨架改动审阅 · 2026-12-12

> 审阅对象：`change.log` #056–#068（B7j 骨架编辑第一刀 → B8d4 删骨口径修正）。
> 判据（用户反复强调的那条）：**功能参照 `E:\github\anim` 的 draw-lab，不能比它少；多不在代码量，在语义、操作性、契约与分层**。
> 方式：先读 arch（arch-0/1/1.5/1.6/1.7/2/4/5/6 + todo-0/todo-8 + refs/draw-\*），再对着 draw 的**源码与测试原文**核，最后跑三支只读探针复现问题。**本轮没有改动任何仓库文件**（`git status` 干净），探针脚本放在 agent 工作区，源码见文末附录。

---

## 一、一句话结论

B8 这一批的**方向是对的**（骨回到 draw 的"声明式树"、绑定回到实例、删骨改回"解绑"而不是发明"改挂父骨"），但**地基那条事实读错了**：draw 的骨 `x/y` 是**父局部偏移**，不是"静息绝对坐标"。这条误读把整份 B8a 建立在一个只在"所有父骨角恰好为 0"时成立的等式上，于是：

- 现在能用、能过 25 帧基线，是因为四份工程数据的父骨角**全是 0**，判别式被数据消掉了；
- 一旦某根骨转过角（`#065` 拖末端就会产生 45°/90°），**加子骨、换父、导入**都会错位；
- 抄 draw 的测试时，恰好把唯一能验出这件事的用例（`test_rig.js` 的 `edit2`、`basic` 里 `x:1` 的局部含义）**按 ang=0 抄了过来**，所以"抄测试跑通"这件事并没有真正发生。

另外三处必须收口：删骨只清当前 clip（多段工程会建不出舞台、画布全死）、`part.rot` 没有进 `measure`（删过骨的部件，选中框/命中盒与画面不一致）、实例级 `binds` 与部件级 `part.bone` 是**两把锁**（单骨绑定会让多部件素材的其余部件冻结）。

---

## 二、发现清单（按严重度）

| # | 结论 | 严重度 | 类型 | 复现难度 |
|---|---|---|---|---|
| F1 | 骨坐标"绝对"与求解器不自洽：父骨角 ≠ 0 时，子骨被多转一次 | **P0** | 语义漂移（事实读错） | 2 次点击 / 3 行探针 |
| F2 | 删骨只清**当前 clip**；别的段引用同一原型，舞台就建不出来（画布全死） | **P0** | 功能比 draw 少 | 两段工程 |
| F3 | `part.rot` 只进绘制、不进 `measure`：盒子/命中/选中框与画面错开 | P1 | 半边改动 | 删一根转过角的骨 |
| F4 | 绑定粒度：实例 `binds` × 部件 `part.bone` 两把锁，绑一根骨会冻住其余部件 | P1 | 语义设计问题 | 多部件素材 |
| F5 | 骨架态"只显示已绑定"没落（用的是"有骨"）；框选仍会选进看不见的实例 | P2 | 计划内漏做 | 已有测试可覆盖 |
| F6 | 没有"加根骨"入口：`bones:[]` 是合法态，却再也长不出第一根骨 | P2 | 功能比 draw 少 | 删光根骨后 |
| F7 | 骨的角度/名称/角色/`limit` 没有编辑入口；多骨选择、批量换父没有 | P2 | 功能比 draw 少 | — |
| F8 | 文档口径：三处"draw 存绝对坐标"是误读；arch-1 B10 与 B7j+ 冲突；arch-2 E13 缺 `groups`；两处过期注释 | P2 | 文档漂移 | — |
| F9 | `commitDropBone` 两文件非原子；另一个段的 `binds`/轨道本就没清，队列顺序只保证"不会引到不存在的骨" | P3 | 健壮性 | 409 中断 |

---

## 三、逐条查证

### F1（P0）"静息绝对坐标"与求解器不自洽

**draw 的事实（读源码，不是转述）**

- `apps/paint/src/lib/rig.js:154-158`：
  ```js
  x: px + (b.x || 0) * cs - (b.y || 0) * sn,
  y: py + (b.x || 0) * sn + (b.y || 0) * cs,
  ang: pa + (b.ang || 0) + limitOf(pose, b),
  ```
  `b.x/b.y` 直接乘父的世界角 → **父局部偏移**。
- `apps/paint/src/rig/bone.js:94-110`（`reparentBone`）：换父时重算
  `b.x = dx*cos(-pa) - dy*sin(-pa)`，再自检 `drift`（`bone.js:112-116`）。也就是说 **draw 的换父同样重写这一根骨的 x/y/ang**，不是"只改 parent"。
- `apps/paint/src/command.js:840` 的原话：**"换父骨：只改 parent 与局部偏移"**。
- 真实数据 `data/projects/char-mxdejoyg0.json`：`b2 { x: 0.08, ang: -79.8 }`，父骨 `len` 也是 0.08 → 0.08 是"父骨长度"，不是坐标。
- 测试 `tests/node/test_rig.js:193-204`（`edit2`）：`root {ang:90}`、`child {x:1}`，把 child 拖到世界 `(0,3)` 断言 **`len === 2`**。若 `x:1` 是绝对坐标，child 关节在 `(1,0)`，到 `(0,3)` 的距离是 √10≈3.16，**只有 `x` 是局部偏移这一条能让断言等于 2**。
- `tests/node/test_rig.js:51-71`（`basic`）：`b {x:1}` = `a.len`，且所有 `ang` 都是 0 —— 所以这条测试**恰好验不出**坐标系。

**本仓的写法**

- `contract/schema/fig.ts:19-25` 把 `x/y` 定成"骨架局部绝对坐标"，理由是"存相对偏移时改父骨必须重算整棵子树的 `at`"——**这条理由不成立**：draw 存的就是相对偏移，换父也只重写一根骨。
- `runtime/interpreters/fig-frames.ts:52-57`：
  ```ts
  const baseAng = parent?.ang ?? 0;              // 父的"当前"角（含静息角）
  const dx = (bone.x - (parent?.rx ?? 0)) * unit; // 绝对坐标之差
  ```
  静息时 `baseAng` 已经含父的静息角，等于**把区间差再转一次**。正确写法应该转 `父当前角 − 父静息角`。

**实测（只读探针，`node --experimental-strip-types`）**

合成链 `root(0,0,ang0) → upper(100,0,ang30) → fore(186.603,50)`（`fore` 声明在 `upper` 的末端）：

```
upper  { x:100, y:0,    ang:30 }   声明末端 (186.603, 50)
fore   { x:150, y:86.6, ang:30 }   声明位置 (186.603, 50)   ← 多转了 30°
加子骨 bone4 起点 [150, 86.6]（应等于 upper 末端 186.60, 50）
```

拿**真实工程** `projects/bones/prototypes/arm/proto.json` 复现，只做内存里的两步：

```
拖 fore 末端到正下方：fore { ang: 90, len: 100 }，骨段 120,0 → 120,100   ✅
再给 fore 加子骨：     bone4 { x:120, y:100 }，实际起点 [20, 0]          ❌ 差 100
```

也就是说：**"拖末端"和"加子骨"两个都在 UI 里的动作，连着做就错**。而 `fig.ts:216-223` 的 `born` 公式本身是照 draw 写的（落在父的末端），错在求解器把它又转了一次。

其余被这条连累的地方（同一根因，改一处全好）：

- `fig.ts:188-193`（改骨长的"末端"判定）混用了「画出来的位置」与「声明的坐标」；
- `fig-struct.ts:121-174`（拖末端）的 `worldOf/local` 与 `fig-frames` 同源，父角非 0 时"接在旧末端"判定会失真；
- 将来的 draw 导入（B8e）会把局部数当绝对数写进去 → 整条骨链直接错。

**判断：这是"读错事实 + 夹具丢掉判别式"，不是取舍。** 它属于他们自己"收工五问"第 1 条（夹具冒充逻辑）的典型：数据抄了，判别式（`ang ≠ 0` / `x` 的局部含义）没抄。

**建议（决策点，不替你定）**

- **A. 改回父局部偏移（与 draw 同构）**。四份数据**一个数都不用动**——因为父角全是 0 时"局部 == 绝对"，`upper {x:0}` 就是 `root.len`、`fore {x:120}` 就是 `upper.len`。要改的是：`fig.ts` 字段注释 + `framesOf`（去掉 `rx/ry` 的绝对用法）+ `figEdit` 的三条公式 + 迁移说明里那句 `×R(父ang)`。好处：换父/加子骨/拖末端/导入全部与 draw 逐比特同构，`edit2` 那条测试可以直接抄。
- **B. 保留绝对坐标**，但 `Frame` 里加 `restAng`，偏移按 `父当前角 − 父静息角` 转，并且**凡是改父骨静息角的操作都要把整棵子树的绝对坐标一起重写**（否则中途挂点的子骨不跟父转，与 draw 不同）。代价：多一份"静息角"状态 + 每次结构编辑都要扫子树，正好回到他们当初想避免的那件事。

两条都能过 25 帧基线（现有数据父角为 0，数值完全一致）；A 的代码面更小、语义更贴 draw。

---

### F2（P0）删骨只清当前 clip

- `host/app/commit.ts:129`：`dropBoneRefs(clip, bone)` —— 只吃**一个** clip。
- `host/app/patch-bind.ts` 的 `dropBoneRefs` 整段扫的是传入的那一份。
- 但原型是**跨段共享**的：`proto.json` 一份，`clips/*.json` 各自 `binds` 与 `pose:<骨>`。
- `runtime/render.ts:92-110`：加载期发现 `pose:<骨>` 悬空就 **`throw`**（arch-2 E9 要求"加载期报错"）。`buildStage` 是**整份工程一起建**（`host/app/hooks/useStage.ts:21-28` 把异常收成 `stage = null`），所以第二段里残留一条 `pose:fore` → 舞台建不出来、画布全死、每一段都放不了；而删骨入口要先选中骨（靠画面或骨树），画面没了就只剩手改 JSON 一条路。
- draw 的做法：`rig/bone.js:163-183` 的 `deleteBone` 遍历 **`state.project.layers` 全表**解绑；还有 `deleteBoneTrees` 删整棵子树（`bone.js:186-208`）。

**判断：这是"功能比 draw 少"，而且是会把工程锁死的那种少。** 修法很小：`commitDropBone` 扫 `scene.clips` 全部，把每段的 `binds` 与 `pose:*` 一起清（一条 `/op` 只写一份文档，所以是 N 次写盘——要么接受多次写，要么把"清骨引用"提到文档层一次提交，这个取舍得先定）。至少要在 `dropBoneRefs` 外面加一层"还有别的段引用吗"，有就**拒绝并点名**，不要写一半。

---

### F3（P1）`part.rot` 只进绘制、不进 `measure`

- 画：`fig.ts:293-301` 绕 `box` 中心自转 `part.rot`。
- 量：`fig.ts:20-36` `cornersOf` **不认识 `rot`**，`measureFig` 的并集盒子因此少转了一次。

实测（真实数据，先把 `fore` 拖到 90° 再删）：

```
foreArm = { box:{x:70,y:39,w:100,h:22}, rot:90 }
measureFig(删后) = { x:0, y:-14, w:170, h:75 }
实际画出占的范围 = { x:109, y:0,  w:22,  h:100 }
```

画出来是一根竖条（y 0→100），盒子只到 y=61。后果：**选中框、命中、`fit`、相机 fit 全按错的盒子算**；点竖条下半截点不中，点上方空白反而可能命中。修法一行：`cornersOf` 里先按 `rot` 绕中心转四角。

---

### F4（P1）绑定是"两把锁"，绑一根骨会冻住别的部件

- 部件级：`Part.bone`（`fig.ts:102-111`，语义"全点权重 1、绑这一根骨"）。
- 实例级：`appear.params.binds`（`fig.ts`/`evaluate.ts`/`fig-frames.ts:98-111`），不在 `binds` 里的部件退回**静息帧**。
- UI 的"绑定到实例…"写的是 `selection.bones`（`commands.ts:114+`、`BonePanel` 的 `bone-bind`），而 `select.bone` 只写**一根**（`commands.ts:101-113`）。

于是对一个两部件的臂（`upperArm` 在 `upper`、`foreArm` 在 `fore`）**绑 `fore`**：`foreArm` 跟、`upperArm` 冻在静息 → 手臂断成两截。draw 里"绑"是按 **shape** 的（一个 shape 一根/多根骨 + 权重），不会出现"绑一下冻一半"。

**判断：模型本身能自洽（`binds=[]` = 静态副本，这就是 draw 的 `binds:null`），但"绑一根"这个动作的粒度错了。** 两条路选一条：

1. 绑定时写"该实例所有部件用到的骨"（`union(part.bone)`）——一句代码，语义是"整只臂挂上";
2. 先把 B8c1 的多骨选择做出来，绑"选中的那几根"（draw 的 `bindPick.bones` 本来就是数组）。

现在这条路（单选一根 + 整实例生效）是三者里唯一说不清的那个。

---

### F5（P2）骨架态可见面与框选

- `session.ts:48-61`：骨架态可见 = `hasBones(material)`，**不是** `binds` 非空。`todo-8` B8c 写的是"骨架态只显示已绑定"（draw 的 `visibleShapes:'bound'`），这条没落：一个 `binds:[]` 的实例会以"半透明、动不了"的样子混在骨架里。
- 点击已经认 `only`（`island.ts:173-175`，`#060` 修的），但**框选没认**：`pointer.ts:369-381` 用 `frame.instances` 全表，`select.box` 直接写 `shapes`（`commands.ts:86-93`）——骨架态拖一个框，能选中画面上根本没画出来的实例，而且会写进"对象态选中集"，正好破 `#060` 立的那条铁律。

同一个根因，改两处：`boxSelect` 的入参按 `visibleIn` 过滤；`visibleIn` 的骨架态判据改成"这个实例的 `binds` 非空"（或显式定义成"有骨且有绑定"）。

---

### F6（P2）造不出第一根骨

- `figEdit` 只有 `{len, add, parent, end, delete}`（`fig.ts:174-227`），`add` 必须给一个已存在的 `parent`。
- `BonePanel` 只有"＋ 子骨 / 删骨 / 骨长 / 父骨 / 绑定"。
- 而 `bones:[]` 现在是**合法态**（B8a 特意放开，抄 `test_empty_rig_stays_empty_until_explicit_root_creation`）。
- draw 有 `#skAddRoot`（`ui/skeletonPanel.js:99`，`addRootBone`），而且那条 draw 测试的原始语义就是"空骨架保持空，**直到显式创建根骨**"——"显式创建"这一半我们没做。

后果：删光骨之后这个素材**永远**没有骨（只能手改 JSON）。这是 B8a 放开约束后必须同时补的入口，否则"放开"变成了"放开成死角"。

---

### F7（P2）骨架坞的能力缺口（都是 draw 有、有 UI 入口、不是废弃分支）

| draw 入口 | 作用 | 本仓 |
|---|---|---|
| `#skAddRoot` | 加根骨 | ✗（F6） |
| `#skAng` | 骨角数字输入 | ✗（只能拖末端；坞里的 `deg` 是**姿态块**的值，不是静息角，两个概念不能混） |
| `#skPoseReset` | 姿态归零 | ✗（我们得删 `pose:*` 块，没有"一次清空"的入口） |
| 骨 `name`/`role`/`limit` 编辑（`setBoneMeta`） | 命名、限位 | ✗（`limit` 已有消费者，但没人能写） |
| 多骨选择（`multi_bone_selection_blocks_brush`） | 批量 | ✗（`select.bone` 只写一根，`#065/#066` 自己记了） |
| 批量换父（`reparentChildren`、`skeleton.bone.children`、`#selChildBindBtn` 的 Shift 攒多根） | 一批挂同一父 | ✗（只有下拉单根） |
| JSON 里 `mirror` / `ik` / `sockets` / `moveSocket` | 镜像、IK、挂点 | ✗（B8f，计划内） |
| 权重（`wtR` 范围/笔刷/缓冲） | 蒙皮 | ✗（**主动不做**，arch-1.6 H1-3 + todo-0 T7，有依据，不算少） |

前六行是**计划外或计划内但没做**；最后一行是**主动不做且有文档依据**，审阅同意。

---

### F8（P2）文档口径（按他们自己的规矩：发现口径错了要改源头）

1. `arch-1.6.md:47-51`（H2 变更块）与 `todo-8.md:22/33/39` 三处都写"draw 的骨 x/y 是静息绝对坐标，所以 reparent 只改层级、不动任何子骨" —— **事实错**（见 F1）。旧值留档的做法值得保留，但**新值本身也得对**：这三句要按"局部偏移"重写，并把"换父重写一根骨"的实测摆上去。
2. `arch-1.md:203-207` 明写"视频制作只消费原型包……**它不生产结构，也不修结构**；改结构就是回素材制作重绑"，而 `#056` 起 host 直接改 `proto.json`（骨长/加骨/换父/删骨）。这不是小事：要么承认"本工程自己就是素材工坊"并把 B10 的两段式改写（加一条"已废/已扩展"），要么这条改动越界。现在两句话同时在仓库里，下一个人必然挑对自己方便的那条用。
3. `arch-2.md:332-339`（E13 `Clip` 全字段）没有 `groups`，但 `contract/schema/clip.ts` 已经有（#059）。E13 是"全部字段"的定义处，缺字段等于没有权威表。
4. 过期注释三处：`contract/schema/fig.ts:114-119`（`part.rot` 还写"删骨后改挂父骨"）、`tests/unit/fig-edit.test.ts:213-214`（"改挂父骨…只有根骨带部件才真拒"）、`host/app/commit.ts:125`（"会在这里就抛…根骨带部件"）。`#067` 已经改了行为，注释没跟，正是"过期计划留在文档里，下个窗口必然再踩一次"。

---

### F9（P3）删骨的两文件写入

`commit.ts:130-131`：先写 clip、再写 proto。拒绝发生在第一句（干净），这点做得对；但**中途失败**（proto 409、网络断）会留下"clip 已解绑、骨还在"的半截状态。加上 F2（别的段本来就没清），删骨这件事目前只有"当前段 + 当前文件"这一层保证。至少把 proto 的 409 前置检查（先 HEAD 一次或先拿 hash）挪到写 clip 之前。

---

## 四、这一批里"确定是好改动"的部分（免得只挑刺）

- `#060`：废掉"骨架态点实例 = 选它根骨"，`hitAll` 认 `only`。这条是**把发明出来的手感收回 draw 的语义**（`shapeId is None`），并且同时修了"点中看不见的东西"，属于两层一起收的正确做法。
- `#059`：组没有降级成"框选多实例"，而是照 draw 做成**持久数据 + 对象态展开 + 从旧组摘人 + 不足两人解散 + 名字取空号**，并且把"为什么不能用随机 uid"（重放确定性）写进了注释。这是"多"而不是"少"。
- `#067`：自己推翻了 `#066` 的"改挂父骨"，回到"解绑成无骨"。**推翻自己的上一版**且把旧值留在 change.log，这条纪律比功能本身值钱。
- `#057`：放开 `min(1)` 与单根限制、给 `limit` 补上消费者、四份数据迁移 + 25 帧像素不变 —— 迁移本身做得干净（问题只在坐标系这一条）。
- change.log 的"撞红"如实记录（比如 probe 读旧快照、`bindPick` 跨文件残留、`grabBone` 抢在 pick 前面），这些都是只有手测能撞出来的，留下了就是资产。

---

## 五、建议的处理顺序（只给顺序，不动代码）

1. **先定坐标系**（F1 的 A/B）。这条不定，后面加子骨、换父、导入、IK 都是建在沙上；定完补一条"父角 30° + 子接末端"的用例，和 draw `edit2` 的直译用例。
2. **F2**：删骨扫全段（或先拒绝多段引用）。这条会让舞台建不出来，优先级高于任何新功能。
3. **F3 一行修**：`cornersOf` 认 `rot`。
4. **F4**：绑定动作改成"绑该实例全部骨"，或等 B8c1 多骨选择一起做。
5. **F5/F6**：骨架态可见面与框选同一条判据；补 `add root` 入口。
6. **F8**：按"改源头"的规矩改 arch/todo/注释，并在 change.log 追加一条口径变更（旧值留档）。
7. **F7 剩下的**（骨角数字、名称/角色/limit、姿态归零、批量换父）按 draw 的入口一次补一档，别一件一件补。

---

## 六、下一轮照着跑的临时验证清单

- [ ] 父角 30°、子骨接在末端：子骨的**声明坐标 == 画出来的位置**（F1）
- [ ] 拖 `fore` 到 90° 后再"＋子骨"：新骨起点 == `fore` 末端（现在差 100）
- [ ] 直译 draw `edit2`：`root ang 90`、拖子骨到世界 `(0,3)` → `len == 2`（现在是 √10 量级）
- [ ] `reparent` 在一根"祖辈有角"的链上往返两次：世界末端漂移 < 1e-6
- [ ] 两段工程共享 `arm`：在 A 段删骨 → B 段也必须干净（现在舞台建不出来，画布全死）
- [ ] 删一根转过角的骨：选中框/命中必须落在画出来的矩形上（F3）
- [ ] `upperArm`+`foreArm` 两部件实例只绑 `fore`：手臂必须不断（F4，先看现象再定方案）
- [ ] 骨架态框选：不许选进无骨/未绑定实例（F5）
- [ ] `bones:[]` 的原型：能从 UI 造出第一根骨（F6）
- [ ] `limit:[0,30]`、拖到 90：夹到 30，且落盘的静息角不被写歪
- [ ] 修完回归：25 帧基线一字不变（A 方案下应当天然不变）

---

## 附录：探针（只读，`node --experimental-strip-types probe.ts`）

```ts
// 复现 F1：父角 30° 时子骨被多转一次
const fig = await import('file:///E:/github/animation-pipeline/runtime/interpreters/fig.ts');
const f = fig.figSticks({ kind:'arm', engine:'fig', unit:1, bones:[
  { id:'root', parent:null, x:0, y:0, ang:0, len:100 },
  { id:'upper', parent:'root', x:100, y:0, ang:30, len:100 },
  { id:'fore', parent:'upper', x:186.6025, y:50, ang:0, len:50 },
], parts:[{ id:'p', bone:'fore', box:{x:0,y:-5,w:10,h:10}, paint:{type:'shape',fill:'#fff'} }] }, undefined);
console.log(f); // fore 起点是 [150, 86.6]，声明是 [186.6, 50]
```

```ts
// 复现 F1/F3：真实工程——拖过头再算子骨；删骨后的盒子
import { readFileSync } from 'node:fs';
const fig = await import('file:///E:/github/animation-pipeline/runtime/interpreters/fig.ts');
const raw = JSON.parse(readFileSync('E:/github/animation-pipeline/projects/bones/prototypes/arm/proto.json','utf8'));
const dragged = fig.figEdit(raw, { k:'end', bone:'fore', worldAng:90, len:100 }).proto;
console.log(fig.figSticks(fig.figEdit(dragged, { k:'add', parent:'fore', len:40 }).proto, undefined));
const del = fig.figEdit(dragged, { k:'delete', bone:'fore' }).proto;
console.log(fig.measureFig(del, {})); // { x:0, y:-14, w:170, h:75 }，实际竖条到 y=100
```

---

## 附：审阅用到的证据索引
- draw：`lib/rig.js:154-158`（solve 用局部）、`rig/bone.js:79-117`（换父重算局部 + drift 自检）、`rig/bone.js:163-208`（删骨扫全 layer / 删骨树）、`tests/node/test_rig.js:51-71`（basic，ang 全 0）、`:193-204`（edit2，len=2 证明局部）、`ui/skeletonPanel.js:99/113/124/155/176/182-218/239-240`（坞入口）。
- 本仓：`contract/schema/fig.ts:19-25/102-119`、`runtime/interpreters/fig-frames.ts:36-66/98-111`、`runtime/interpreters/fig.ts:20-69/174-227/293-301`、`runtime/interpreters/fig-struct.ts:16-43/92-174`、`host/app/commit.ts:111-133`、`host/app/patch-bind.ts`（`dropBoneRefs`）、`runtime/render.ts:92-110`、`host/app/session.ts:48-61`、`host/app/commands.ts:86-113`、`host/app/canvas/pointer.ts:369-381`。

---

## 处理记录（2026-12-12）

| 条目 | 状态 | 落点 |
|---|---|---|
| F1 骨坐标回到父局部偏移 | **已修** | `64273e9`（`framesOf` / `figEdit` / `fig-struct` + arch-1.6 / todo-8 + 三条"父骨带角"用例，基线 25 帧不变） |
| F3 `measure` 认 `part.rot` | **已修** | `d31a3b7`（`cornersOf` + "画出去的范围 == measure"用例） |
| F2 删骨扫全段 + 整组撤销 | **已修** | `0b1ce0c`（`commitDropBone` 吃全部 clip、`markWrittenGroup`、`undoLast` 反序回；新增两段工程用例） |
| F4 绑定粒度（"两部件实例"） | **撤销：原判断有误** | 程序化实例是无点刚体，`binds` 写在实例上、受几根骨就是几根骨的刚体变换（draw 的 `rigidWeights`），只绑一根其余停静息帧是语义不是缺陷；`fig-frames.ts` 里那句"要覆盖全部部件用到的骨"已删 |
| F5 骨架态可见面 / 框选作用域 | **已修（口径已推翻重定）** | 原判断"绑定入口在实例属性面板"作废——那是把"画素材"塞进"编排"，职责耦合（用户第三次点名）。改后：绑定落**素材**（`Part.bone`，见 F10），入口在骨架面板的"部件"区（`part-binds`），写 `proto.json`；骨架态可见面 = 用了"有已绑部件"的素材的实例（`boundKindsOf`），框选同域（`session.ts` / `pointer.ts` / `CanvasArea.tsx` 四处同一条判据） |
| F6 `bones:[]` 时加根骨 | **已修** | `fig-struct.ts` 的 `addRootOf`（竖直 ang 90、默认长 60、多棵错开）+ `figEdit({k:'root'})`；入口在骨架树空态 `add-root`（原型可得时才有）；测试 `tests/unit/fig-struct-extra.test.ts` + `tests/host/bonetree.test.tsx` |
| F7 骨角数字 / 名称·角色·limit / 姿态归零 / 批量换父 | **已修（按 draw 的 UI 入口逐条对；role/limit 不做，理由在右）** | ① 静息角：`setAttrsOf` + 坞里 `ang-<骨>`（对应 `#skAng`，**不是**姿态 `deg`）；② 骨名：schema 加 `name?`、坞里 `name-<骨>`（对应 `boneNameInp`），改名不动 id；③ 复位姿态：`clearPose` 删这一段全部 `pose:<骨>`、一次 `/op`、空则跳过写盘（对应 `#skPoseReset`）；④ 多骨选择：`select.bone` 加 `additive`（Shift 点骨），`boneSelection` 只收同一实例的骨；⑤ 批量换父：`reparentAllOf` + 坞里 `parent-all` 面（对应 `reparentChildren`）。**role / limit 不做**：draw 的 `setBoneMeta` 支持这两个键，但 `web/index.html` 里只有 `boneNameInp`，没有任何 role/limit 控件——它俩在 draw 里是**没有 UI 入口的死分支**，照"接入前先查有没有入口"的规矩不吸纳；`limit` 的 schema 与 `fig-frames` 夹取本来就有，缺的只是写入口，需要时再补 |
| F8 文档余项 | **已修** | `arch-1.6` / `todo-8` 随 F1 更正；`arch-1` B10 加"2026-12-12 落地说明"（"不修结构"是对**剪辑页**说的，绘画台就是素材工坊，两段式在同一个 app 里成立）；`arch-2` E13 的 `interface Clip` 补 `groups?`；三处过期注释（`fig.ts` 的 `part.rot` 已正确、`fig-edit.test.ts` 的"改挂父骨"改成"解绑成无骨"、`commit.ts` 删骨注释已正确） |
| F10 **`binds` 落点错了**：B8 把它放进 `appear.params` / `InstanceView`（剪辑侧知道骨名） | **已修** | 绑定是素材事实：删 `AppearParamsSchema.binds`、删 `InstanceView.binds`、删 `evaluate`/`render` 的 binds 论点、删 `frameInScope`；新增 `figPartBinds` / `partBindsOf` / `boundKindsOf` 与 `figEdit({k:'bone'})`（`bindPartOf` 保几何）；宿主 `commitBind` / `useBindInstance` / `bind-target.ts` 整删，`dropBoneTracks` 只清 `pose:<骨>` 轨道；4 个 clip 文件的 `binds` 删除、25 帧基线重写。**判据**：画素材的人不知道剪辑存在，剪辑只按 `pose:<骨>` 编排；剪辑时要动骨架结构 = 素材没装好。（`arch-1.6` H2 的"再更正"、`todo-8` 头注与执行更正、`arch-4` G2 同轮改） |

验证方式：`npm run check`（`61 files / 579 tests`，check-layers / check-size / check-migrate 全 ok）+ `tools/check-baseline.mjs`（3 段 25 帧全绿）。

F10 的"画面一个像素没动"是实测出来的，不是推的：用 `git worktree` 检出 `b02fbea` 当对照，同一份 `projects/demo` 各导出三段（首 / 1/3 / 半 / 末）共 12 帧的 draw 调用表，把旧表里的 `binds` 摘掉后逐帧深比——**12 帧调用逐条一致**（`PASS：去 binds 之后调用完全一致`），临时 worktree 与脚本已删。改后门禁：`npm run check` 60 files / 566 tests 全绿，`check:baseline` 3 段 25 帧一致。

---

## F11 · 界面逐块对照：draw 原样（`apps/paint/web/index.html`）vs 我们现在

> 这一节只做**盘点**，不动代码——用户的要求是"draw 原样的前端，用 playwright 打开几乎一致，在那个状态下好给合理调整"。
> 先把"差在哪几块"钉死，再一块一块搬；免得凭印象改，改完又对不上。

| draw 的块 | draw 里是什么（出处） | 我们现在是什么 | 差 |
|---|---|---|---|
| 左侧竖条 `aside.rail#rail` | 只有**入口**：新建素材、选择素材、图层管理器、收起侧栏（`railNew` / `railProjects` / `railLayers` / `railToggle`） | `ModeRail.tsx`：三个**模式**按钮（对象 / 编辑 / 骨架）+ 撤销 | 语义不同：draw 的竖条管"打开哪个面板"，模式与工具在另一条；我们把模式塞进竖条 |
| 主侧栏 `aside.side.left#sidePanel` | 两个视图：`viewProjects`（素材列表）/ `viewLayers`（图层管理器）；顶上还有 工程 / 视图 / 图层管理器 / 参考图 / 操作 五个菜单（`menuProjectBtn` 等） | `SidePanel`：工程标题 + 播放控制 + 原型列表 + 选中摘要 + 骨架树 | 缺"工程 / 图层"两级视图与菜单条；我们的原型列表 ≈ draw 的素材列表 |
| 画布 `main#cvBox` | 铺满、世界坐标、滚轮缩放 | `CanvasArea` | 结构同形；缩放 / 适配视图的入口未统一到一条工具组 |
| 模式与工具 | 模式（选择/点/边/面…）+ 当前工具组，随模式切；快捷键 Tab/Esc/1 2 3 | `useKeys` 只做了三态与空格播放 | 工具组没有；三态键有了 |
| 右侧坞 `aside.dock[data-dock]` | 16 个坞：layer / ref / shape / edit-point / edit-edge / edit-face / field / create / brush / **rigtree** / **rig** / pose / weight / selection / view / log；**按模式与选中物切换显示** | 底部两个坞：`props`（Inspector，含骨面板）/ `timeline` | 位置（右 vs 底）、数量（16 vs 2）、切换逻辑（按上下文 vs 常驻）都不同 |
| 骨架相关坞 | `dock-rigtree`（骨架树）、`dock-rig`（骨属性：骨长 / 角度 / 父骨 / 绑定到… / ＋子骨 / 删骨）、`dock-pose`（姿态：deg / 复位）、`dock-weight`（权重笔刷） | 全挤在 `props` 坞的 `BonePanel` + 侧栏 `BoneTree` | 能力已对齐（#072 / #073），**分区**没对齐；权重笔刷按"不做"处理（`wts` 不进 schema） |
| 底部时间轴 | draw 是单素材、无时间轴（`#popStep` 只是步进弹层） | `TimelineDock` + `BehaviorTrack` | 这是我们多出来的（一工程多 clip 的必然），保留 |
| 弹层 `popOps` / `popStep` | 操作菜单 / 步进（步长） | 无 | 低优先，先不做 |

**建议的搬运顺序（一块一提交，每块都出截图对）**

1. 竖条回归 draw 的语义：竖条只放"新建 / 素材 / 图层 / 收起"，模式与工具另起一条工具条（`mode + tools`）。
2. 侧栏补两视图：`工程`（素材列表，现成）/ `图层`（本段的实例 + 组，`groups` 已有数据）；
3. 坞从底部挪到右侧，并按"当前模式 + 选中的是什么"决定显示哪几个 —— 骨架三块（树 / 骨属性 / 姿态）先拆开，`props` 只留实例与行为；
4. 工具组按 draw 的三态补齐（这一条与 B6d 的"子工具"是同一件事，合并做）；
5. 最后统一缩放 / 适配视图 / 快捷键入口。

顺序理由：1、2 只动外壳，不碰画布与语义；3 把"能力已对齐但分区没对齐"的部分归位；4、5 才是新能力。每步跑 `npm run check`，界面对照用 playwright 截同尺寸的图。

**执行记录（2026-12-12，第 1-2 步已落地，见 #076）**

- 竖条：`Rail.tsx` 换掉 `ModeRail.tsx`——只有 素材（带计数）/ 图层 / 打开… / 收起，和 draw 的 `railNew` / `railProjects` / `railLayers` / `railToggle` 一一对位；"新建素材"暂缺（我们还没有"新建原型"这项能力，draw 的 railNew 是开一份新工程），**不放死按钮**。
- 工具条：`ToolBar.tsx` 新增在画布顶上：对象 / 编辑 / 骨架 + 播放与时钟 + 撤销（结果全文显示，不再挤成"已撤销 ✓"）+ 状态。
- 侧栏两视图：`SidePanel.tsx` 从 `AppShell` 拆出，`素材` = 工程摘要 + 段 + 原型列表（＋kind 创建）；`图层` = 本段实例（带"组 N"徽章）+ 骨架树（骨架态）+ 选中摘要。
- 壳按 `check-size` 的修法拆成三段：`hooks/useShell.ts`（取数与命令）/ `Editor.tsx`（就绪后的整棵树 + `Docks`）/ `AppShell.tsx`（四态分派 + 键盘），33 行。
- 截图：`docs/shots/2026-12-12-ui-before-draw.png`（draw 原样）、`-before-ours.png`（改前）、`-after-ours.png` / `-after-layers.png` / `-after-skeleton.png`（改后）。同 1440×900；draw 由 `apps/paint/server.py` 起在 8778，我们由 vite（5199）+ writer（5180）起。
- 还差的（第 3 步起）：坞仍在底部、只有两个；draw 的坞在右侧且按上下文切；工具组（选择 / 点 / 边 / 面…）未做；缩放 / 适配视图入口未统一。

**执行记录（2026-12-12，第 3 步的坞与第 4 步的"形"，见 #078 / #080）**

- 坞挪到右侧并按模式切（#078）：对象态只有 `shape`（素材概览）；骨架态 `rigtree` / `rig` / `bind` 三块；部件绑定抽成 `host/app/docks/PartBinds.tsx`，绘画台与剪辑页共用一份。
- 对象态能点中部件（#080）：`PaintCanvas` 用 `figPartBoxes` 画虚线选中框并吃点击；`PaintDocks` 对象态的 `shape` 坞列出部件，可改 x / y / w / h 与圆角，直接写 `proto.json` 的 `Part`。`runtime/interpreters/fig-part.ts` 承载 `partBoxesOf` / `editPartOf`（`fig.ts` 顶到 400 行后的按职责切块，`cornersOf` 移到 `fig-frames.ts`）。
- 截图：`docs/shots/2026-12-12-paint-object-docks.png`（对象态 `shape` 坞）、`-paint-skeleton-docks.png`（骨架态三块）、`-paint-part-box.png`（选中部件 + 盒/圆角）。
- 仍然没做、且**故意不做**的：编辑态第三态与"点 / 边 / 面"工具组——demo 四份素材全是 `shape` + `radius`，没有一份带 `path`，先放按钮等于点了没东西；`path` 拓扑从绘制侧长出来之后再开第三态。画布上拖角改盒同样留到下一批（命中与几何已同源，只差入口）。

**执行记录（2026-12-12，第 4 步的第二个入口"拖角"，见 #081）**

- 画布拖角改盒：选中一块后四个角出现把手，拖角即时预览、抬手才写盘；写盘仍走 `onBox → useBoneEdit → editPartOf` 一条路。几何在 `paint-geom.partHandlesOf`（含骨帧、骨转、`unit` 的反算），测试 8 条。
- 只对 `rot` 空/0 的部件给把手：带 `rot` 的盒（删骨解绑产物）拖斜边要同时猜 x/y/w/h，走右栏数值。
- 顺带修了 `useBoneEdit.describe` 的兜底谎言（改盒曾显示成"已加骨 body（挂在 undefined 下）"）与 `open-flow` 的等盘抖动（改轮询）。

**执行记录（2026-12-12，新建工程与"新建素材"分开，见 #082 / #083）**

- draw 的"新建工程"之所以等于"建素材"，是因为它一个工程只有一份素材；我们**一个工程 = 多素材 + 多 clip**（`arch-4:30`），所以这两件事必须分开：新建工程（`POST /init`）顺手建第一份素材只是**省一步**，已有工程里加素材走 `POST /proto`。
  - 旧说法"新建工程 = 建素材 / 一工程一素材 / 新建只有一个入口"**作废**：文档与历史对话里都没有这条，是我从 draw 反推过头的结论（用户当场纠正两次）。
- `POST /init` 顺手写出 `prototypes/<id>/proto.json` 并登记进 `project.json.prototypes`，所以新工程打开就能画。
- 绘画台竖条补 **新建…**（`railNew` 位）与可用的 **打开…**：同一个路径面板（`PaintPicker`）；无工程时也用它，替换掉原来那句只读的 "URL 带 ?root="。
- 素材初始内容 = 一根根骨 + 一块挂它的 320×200 圆角矩形，形状与数值都能在对象态改。
- 截图：`docs/shots/2026-12-12-paint-new-modal.png`、`-paint-new-project.png`。

**执行记录（2026-12-12，已有工程里"新建素材"，见 #083）**

- `POST /proto`：自动编号 `proto1`、`proto2`…，写一份**空白 fig**（0 骨 0 部件），同时把路径追加进 `project.json.prototypes`；登记失败会把刚建的目录撤掉，不留"存在但未登记"。
- `parts` 从 `min(1)` 放开为可空：空白素材是合法起点，`measureFig` 对 0 部件返回 `0×0` 盒（不再抛"量不出盒子"）。
- 两个入口同一动作：竖条 **＋ 新建素材**、素材面板标题右侧 **＋**；建完整份重读 `/scene` 并选中新素材。
- 空白素材的画布**如实说明**：0 骨 0 部件，骨架态可加根骨；加部件属 draw 的点 / 边 / 面工具组（F11 第 4 步），未搬之前画不出东西——这一批只到"建"，没有假装能画。
- 测试：`tests/projectops/proto.test.ts` 5 条（自动编号/连续两份/重名 409/目录有东西 409/HTTP 一次），`tests/unit/fig.test.ts` 加空白素材一条。
- 截图：`docs/shots/2026-12-12-paint-add-proto.png`。


