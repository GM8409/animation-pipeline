# change.log · 拆分批（#021–#030，B2 反思 – B4a）

> 从 `change.log` 按 “超 400 行就按批拆” 搬出，内容逐字未改。
> 规则同 `change.log` 顶部：只写已落地事实、四段、口径变更留旧值、倒序编号。

---
## #030 · 2026-12-11 · B4a：取景插值收成 `camAt` 一个出口，`callHash` 吃 cam（旧值 `c22e924f7fb19994` 作废）

**做了什么**
- `runtime/cam.ts`（原为 `export {}` 占位）：`camAt(keys, local)`。单 key 直接返回**同一个 rect 引用**、`local` 落首/末 key 外**夹取不外推**、区间内**逐分量线性**（走 `round4`）、**不排序**。三条纪律写在文件头。
- `contract/schema/clip.ts`：`CamTrackSchema` 加 `superRefine`——`at` 必须**严格递增**，降序和同值都拒，报错带两个下标与实际值。
- `runtime/hash.ts`：新增 `frameHashOf(cam: Box, calls)`，cam 放在**最外层**（不塞进每个 call 的 args）。
- `runtime/render.ts`：新增 `camOf(stage, t)` 作唯一取景出口；`layoutFor` / `render` 的 `camRect` / `screenBoxOf` 三处 `keys[0]` 全改走它；`frameAt` 的 `callHash` 改 `frameHashOf(camRect, calls)`；`buildStage` 删掉"多 key 直接拒"。
- `tools/probe.mjs`：加 `--shot <png>`（`Page.captureScreenshot` + 自动建目录，输出行末尾带相对路径）。
- 测试：`tests/unit/cam.test.ts` 新增 10 条；`tests/unit/frame.test.ts` 20 条（新增 3 条多关键帧）。

**为什么**
- #029 查出的两个真问题都在这里堵上：三处各读 `keys[0]` 必然漂；hash 不含取景让"输出会变"这条验收永远假绿。
- 不排序、不外推都是为了"文件写了什么就渲染什么"：静默排序/外推出问题时，改的人不知道自己改了什么。
- 用户本轮加的纪律是 **hash 只能当"两次算的一样"的证据，第一判据是看图**，所以先把 `--shot` 做出来、先出图再谈 hash。

**怎么验的**

```
npx vitest run tests/unit          → 144 passed / 10 文件
pnpm check                         → 269 passed / 27 文件，exit 0
```

撞红三次（都是真红，改回即绿）：
1. `frameAt` 把 cam 换成固定 `{x:0,y:0,w:1,h:1}` → "同一刻推镜：实例盒子逐个不变，callHash 必须变" **1 failed**。
2. `CamTrackSchema` 去掉 `addIssue` → "降序被拒" **2 failed**。
3. （这条不算撞红）`cam.test.ts` 两条断言是我自己算错：t=1.5 时宽为 (1920+960)/2=1440 → scale 4/3（我写了 1.5）；屏幕盒算成 −920/20（实为 240/340）。改断言后绿——**期望值错了，实现是对的**，记下来免得下次当成实现 bug 排查。

看图（`docs/shots/`，探针 `--shot`）：
- 单 key before/after：`b4-play-before.png`(t=1.787) vs `b4-play-after.png`(t=1.963)，**同一构图、同一张 320×200 卡片、文字压在同一处**——单 key 画面没被改动。
- 多 key 推镜（`projects/.probe-cam`，demo 副本，cam `at0` 1920×1080 → `at2` 960×540）：卡片屏幕宽 t=0.5 **364 px** → t=1 **427 px** → t=2 **640 px**，单调放大、位置连续。t=0 全黑是 `appear` 的 opacity 从 0 起，**不是取景 bug**。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `callHash` | FNV-1a 64 over canonical JSON of calls；demo intro t≈1.79 时 `c22e924f7fb19994` | `frameHashOf(cam, calls)`，cam 在最外层；改后探针 t≈1.96 出 `b826b9e5b18f0d41`。**两个 t 不同，数值不可比，只作留档**；"同刻不同 cam → hash 不同"由单测证明（t=1.2） |
| `cam.keys` 多关键帧 | 加载期直接拒 | 允许，`at` 严格递增（降序/同值拒） |
| 取景读取 | `layoutFor`/`render`/`screenBoxOf` 三处 `keys[0]` | `camOf(stage,t)` 一处 |

**下一步**：B4b——`maskRects`（世界−视口=四矩形，纯函数）+ `CamShell` 复用 `island.ts` + `cam.*` 命令落盘。

---

## #029 · 2026-12-11 · B4 前置：`callHash` 不含视口——"拖视口 → hash 变"这条验收按现状永远不成立

**做了什么**
- 只读核查，写进 `docs/todos/todo-5.md` 阶段一：四条结论 + 四条假设（一条当场推翻）+ 三个核查项。
- 没改生产代码。

**为什么（发现的真问题）**
- `runtime/render.ts` 的 `frameAt` 只把实例 args 送进 `callHash`，`layoutFor` 的结果**完全不进 hash**。于是验收第 2 条"拖视口前后 `callHash` 不同"在 B4a 之前永远不成立——而它正是"输出会变"的唯一自动判据。**B4a 第一件事是把这个红点立起来**（hash 扩成 cam + instances，或单加 `camHash`，两种都要让重放能用到）。
- `render.ts` 有**三处**直接读 `clip.cam.keys[0]`（`layoutFor` / `render` 的 `camRect` / `screenBoxOf`）。插值一进来，三处各算一次必然漂，收敛成 `camAt(clip, local)` 一个出口。
- `island.ts` 只吃 `{container,width,height,stage,raster?}`、不读 store → **`CamShell` 直接复用，不用改**；要加的是视口手柄（倾向 DOM 四个 div，不画在 canvas 上，免得自己再实现一遍命中）。

**怎么验的**

```
Read runtime/render.ts（frameAt 的 callHash 只吃 calls；layoutFor/screenBoxOf/render 三处 keys[0]）
Read runtime/framing.ts（layoutOf + toScreen，无 depth、无 fit）
Read contract/schema/clip.ts（CamTrackSchema: keys.min(1)，无 at 升序校验）
Read host/app/canvas/island.ts（只吃 stage + 尺寸 + 可选 raster）
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| 蒙版做法（todo-5 待确定点） | `destination-out` 挖洞 | **四个矩形**（世界 − 视口 = 4 块），纯函数 `maskRects` 可单测 |
| `callHash` 口径 | 实例 args | **必须含 cam**（B4a 改；现在不含是已知缺口，先记成红点） |
| `cam.keys` 顺序 | 未校验 | 加载期拒绝降序（不静默排序：文件顺序与求值顺序必须一致） |

**下一步**：B4a——`camAt(clip, local)` 一处出口 + `toScreen` 加 `depth` + `frameAt` 的 hash 吃 cam；段末 `npx vitest run tests/unit/framing`（并新增 `tests/unit/cam.test.ts`）。

---

## #028 · 2026-12-11 · B3 收工反思：五问自评，三条验收真验、三条没验（写明风险）

**做了什么**
- `docs/todos/todo-4.md` 阶段三五问逐条答 + 四条验收表（每条写"验过/没验/没对象"，没验的按风险排）。
- `tools/probe-app.mjs`：`drivePlay(cdp, ms)` 收时长参数；`tools/probe.mjs` 加 `--play-ms`（默认 1200）。
- 实测 A7 的第 2 条验收：播 **10 s → 601 帧 / 壳渲染 1 次**（那 1 次是点击按钮本身）。

**为什么**
- 反思要能当证据用，所以每条结论都落到一个命令或一个数上；"应该没问题"一律改写成"没验，风险在哪"。
- `--play-ms` 是给 A7 那条"10 秒"留的口子：默认 1.2 s 是每次改动的粗检，10 s 是验收。

**怎么验的**

```
node tools/probe.mjs --page host/app/index.html --play-ms 10000 --duration 1200
  → ok：17 s，壳 state=ready clips=1 · 播 10 s 帧 601 / 壳渲染 1 · 点选 A · 无 pageerror
pnpm check → 256 passed（26 文件）
```

**五问结论（压缩版，全文在 todo-4 阶段三）**
1. **夹具**：假响应是我手抄的 `fslist.mjs` 形状，**没有断言保证与真后端一致**；补的 `open-flow.test.tsx`（真 writer）只兜住"首屏列表 + 打开"。仍只有假响应覆盖的是"非空目录 / 409 文案在面板里长什么样"——后端在 `projectops` 真验过，面板只走同一条 `fail()`。**不是同一段被简化两次，但有一格没人看过。**
2. **兼容层**：0（`deprecated|legacy|compat|@ts-ignore|@ts-expect-error` 全仓 0 命中）。
3. **散弹**：加会话命令 1 个文件；加坞 2 处；**加导出模式 3 处，卡在线上**——`Actions.tsx` 的 4 个 `if` 串第 5 种进来必须改表驱动。
4. **行数**：`AppShell.tsx` **188 行**（b 段 101 → 现在），已拆成四个组件但仍是最该先读的文件；`commands.ts` 51、`ProjectModal` 147、`commit` 47、`probe-app` 219、`probe` 346。
5. **作废假设**：风险 2（`ResizeObserver`）废；假设 4（列表节点不变）无对象；三个坞→两个（砍 `SceneDock`）；另存是 `/export` 的一个 mode；节流仍不需要（28.9/31.1/87.1 ms）。

**没验的三条（不许当"做完了"）**
- ④ `NumberInput` 连续输入光标不跳：设计上靠非受控 + `draft`，但**没有一条用例在工作浏览器里红过**。
- ② 拖时间轴块 1 秒：`drag.edge` 命令还没接，属"未实现"。
- ① "刷新后仍在"与③ "列表不重建"：前者没单独刷新过，后者没有对象。

**下一步**：B4（取景多关键帧）之前，先把 ④ 用手测补一条用例；`drag.edge` 若要接，先把它加进 `commands.ts` 的 union（1 处）再看要不要上表驱动。

---

## #027 · 2026-12-11 · B3d：路径面板（打开 / 新建 / 出片 / 另存）——没有 `?root=` 也能进工程

**做了什么**
- `host/store/fsClient.ts`：`listDir(at, base)` → `{path,parent,isProject,canInit,entries[{name,hasProject}]}`；`initProject(dir,title)`；`exportAt('film'|'project', out, root)`。**不读会话、不碰 `location`**（`base` 由壳给）：否则它就成了第二个"当前编辑哪个工程"的答案。
- `host/app/ProjectModal.tsx` + `modal/{modes.ts,DirList.tsx,Actions.tsx}` + `hooks/useListing.ts`：一套控件四种模式（tab 切换），目录列表在 `open` 模式下"带 ▣ 的点=打开、别的点=进去"；底部动作区按模式换，判据全部来自后端响应（`isProject`/`canInit`），前端不预先复述拒法。
- `host/app/main.tsx`：首帧之前把 `readRoot()` 写进 `sceneStore`（否则会先闪一下面板再变 ready）。
- `host/app/hooks/useSceneLoad.ts`：签名改成 `useSceneLoad(root)`，deps `[root]`——面板"打开"只负责 `sceneStore.set(root)`，去读 `/scene` 的仍是这一条。
- `host/app/AppShell.tsx`：`root === null` 时渲染 `<ProjectModal>`（替掉原来那句"用 ?root= 打开"的占位）。
- 测试：`tests/integration/project-modal.test.tsx`（8 条，假 fetch 走四种模式 + 一条"源码里没有 `showDirectoryPicker`"）；`tests/integration/open-flow.test.tsx`（2 条，**真起 writer**：面板列 `demo` → 点它 → `/scene` 真拉 → store 里 `['intro']`）。
- 探针：`--no-root`（不带 `?root=` 启动，`driveOpen` 点第一个带 ▣ 的目录并等 `state=ready`）、`--edit`（允许 `driveEdit` 真写盘，**默认关**）。

**为什么**
- **四种模式共用一个控件**：它们只有一个动作——"在服务器上选一个目录"。做成四个弹窗就是四份列目录、四份面包屑、四份错误显示。
- **出片与另存是同一个路由**（`POST /export`，`mode:'film'|'project'`），所以 `Actions` 里它们只差一个 `mode`；界面上分两个 tab 是因为用户心里是两件事。
- **只走 `/fs`，不碰 `showDirectoryPicker`**：远程 Linux 上它选的是客户端磁盘，路径在服务器上不存在（已知坑 5）。测试里那条反例断言是给"以后有人图省事"看的。
- **打开之后不自己加载**：面板只管"根是谁"，加载仍归 `useSceneLoad`——否则四态、错误拼装、耗时打点要写两遍。

**怎么验的**

```
npx vitest run tests/integration/project-modal.test.tsx → 8 passed
npx vitest run tests/integration/open-flow.test.tsx    → 2 passed（真 writer + 真 /fs + 真 /scene）
（撞红 ①：DirList 不分模式、一律"进去" → "点带 ▣ 的目录：直接打开"红；
  撞红 ②：useSceneLoad 的 deps 改回 [] → "点 demo：/scene 真拉回来"红；改回即绿）
pnpm check                                             → exit 0，256 passed（26 文件），13.3 s
node tools/probe.mjs --page host/app/index.html --no-root --duration 1500
  → ok：9 s，壳 state=ready clips=1 · 播 1.2 s 帧 74 / 壳渲染 1 · 点选 A · 面板打开 ✓ · 无 pageerror
node tools/probe.mjs                                    → ok：7 s，frames=118 mounts=1 t=1.964 callHash=c22e924f7fb19994
node tools/probe.mjs --page host/app/index.html --project projects/.probe-tmp --edit
  → ok：9 s，… · 坞改 dur→1.2 已写入 clips/intro.json（28.9 ms） · 无 pageerror
```

**踩到的坑（第四个，属于"工具反过来咬仓库"）**
第一次跑 `--no-root` 时忘了 `driveEdit` 会真写盘：writer 的工程就是 `projects/demo`，于是 `clips/intro.json` 的 `dur` 被改成 1.2、旁边多出一个 `intro.json.bak`，`git status` 里两条脏。已 `git checkout` 恢复 + 删 `.bak`，并给探针加 `--edit` 开关：**默认只读**，要写盘必须显式开、且 `--project` 指向副本。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `useSceneLoad` | 挂载时自己 `readRoot()`，deps `[]` | 吃 `root` 参数，deps `[root]`；初始根由 `main.tsx` 在首帧前写进 store |
| 探针 `driveEdit` | 只要点中 A 就跑 | 必须显式 `--edit`（它会写盘） |
| `saveAs` | todo-4 列为独立模式 | 与出片同一路由的 `mode:'project'`，成功后把 root 切到新拷贝 |

**下一步**：B3 阶段三（五问自评 + 四条验收）；`commitBehavior` 补 `base` 乐观锁（writer 已支持，前端还没把 `loadScene` 的哈希带回来）；之后 B4（取景多关键帧）。

---

## #026 · 2026-12-11 · B3c：坞（属性 / 时间轴）+ 改一个数真落盘；探针点选坐标修脆

**做了什么**
- `host/app/patch.ts`：`patchBehavior(clip, bid, {at?,dur?})` 纯函数，三约束当场断——`bid` 必须存在、`at ≥ 0`、`dur > 0`、改完 `assertNoConflicts`（B2 的冲突检测第一次被"编辑动作"用上）。**不排序**：行为顺序就是文件顺序，按 `at` 重排只会制造 diff。
- `host/app/commit.ts`：`commitBehavior(target,file,clip,bid,patch)` = patch → `postDoc` → 用**写回的那份**重新 `validate` 成 `Clip`（不用本地 patch 结果：一旦后端归一过，内存里就会留一份"看起来刚写过"的假文档）；`findClip(scene,clipId)` 同时给出 clip 与文件名。
- `host/app/hooks/useEditClip.ts`：壳里唯一调 `commitBehavior` 的地方。顺序是 ①用 store 里的 scene 找 clip ②写盘成功才更新 store ③用返回的 clip 替换内存那一份。
- `host/components/atoms/{NumberInput,Field,Empty}.tsx`：非受控输入（`defaultValue` + blur/Enter 提交 + Esc 撤销 + `min` 夹取 + `key` 随外部值重挂）；`Empty` 说"下一步做什么"而不是"无"。
- `host/components/dock/{defineDock,DockFrame}.tsx`：`{id,title,requires,Component,emptyHint}`；坞壳只管标题/折叠/空态，折叠用 `useState`（视图态不进 store、不进文件）。
- `host/app/docks/{PropsDock,TimelineDock}.tsx`：PropsDock 只列 `clip.behaviors.filter(b => b.id === instanceId)`，改完通过 `onEdit(clipId,bid,patch)` 交出去，**组件不发请求、不读 store**；TimelineDock = `Scale` + `BehaviorTrack`（零状态组件），拖右端 → `{dur}` patch。**`SceneDock` 按 todo-4 的规则砍掉**（只列实例，B5 用不到）。
- `host/app/AppShell.tsx`：底部坞区（`Docks`），布局从 flex 改成 grid（`44px | 1fr | 240px` × `1fr | auto`）；`SidePanel`/`useSpacebar`/`Docks` 三个子组件，壳本体保持 declarative `data-*`。
- `tests/unit/patch.test.ts`（8 条）、`tests/integration/ui-to-file.test.tsx`（7 条）、`tests/integration/patch-to-file.test.ts`（5 条，真起 writer）。
- `tools/probe-app.mjs` 加 `driveEdit`（点选 → 在坞里改 `dur` → 读 `props-status`）；`tools/probe.mjs` 接上并打印。

**为什么**
- **不照抄 draw 的 `{id,title,enable,run}`**：那套是"给一段既有 DOM 挂行为"（R13），我们是"给一个组件一条登记"。形状不同不硬套，只借它的分工。登记表推迟到第三个坞出现——现在两个坞在壳里直接列，`defineDock` 已就位。
- **坞不许读 store**：`PropsDock` 只吃 props、只回调，所以 `ui-to-file` 断言的是"回调参数"而不是磁盘，不必造一个假 writer 把 writer 的行为也简化掉（todo-4 阶段三第 1 问的预防）。
- **写盘顺序 ②→③**：先更新内存再写盘，写失败时屏幕已经变了；先写盘再更新内存，失败就是"什么都没发生"，只有一句状态。
- **`commitBehavior` 用写回的 doc**：schema 归一（`round4`、键序）在后端发生，用本地的 `next` 更新内存会与文件产生细微差异，下一次读又变一次。

**怎么验的**

```
npx vitest run tests/unit/patch.test.ts              → 8 passed
npx vitest run tests/integration/ui-to-file.test.tsx → 7 passed
npx vitest run tests/integration/patch-to-file.test.ts → 5 passed
  （真 writer + demo 副本：b2.dur 0.8→1.5 落盘；t=1.0 的 x −191 → −290；
    at 拉到 0.2（压 b1 的 appear）→ ConflictError 且文件字节不变；
    bid 写错 → EditError 且文件字节不变）
（撞红：NumberInput 去掉 `Math.max(min, …)` → "at 输负数：夹到 0 再发"红；改回即绿）
pnpm check                                            → exit 0，246 passed（24 文件），12.58 s
node tools/probe.mjs --page host/app/index.html --project projects/.probe-tmp --duration 2000
  → ok：9 s，壳 state=ready clips=1 · 播 1.2 s 帧 74 / 壳渲染 1 ·
    点选 A · 坞改 dur→1.2 已写入 clips/intro.json（87.1 ms） · 无 pageerror
副本文件实测：{"bid":"b2",...,"dur":1.2,...}（浏览器里改完，磁盘真的是 1.2）
```

**踩到的三个坑（都不是"逻辑写错"）**
1. React 19 的 `onBlur` 挂在 **`focusout`** 上。测试里派发 `Event('blur')` 被静默丢掉，两条用例红、没有任何报错提示——花了十几分钟以为是 `pickAt` 的问题。现在测试里固定用 `FocusEvent('focusout',{bubbles:true})`。
2. 探针点 (769,440) 正好落在 A 盒左边界**外 0.05 px**（盒 `x=768.75`）。这是探针坐标太脆，不是产品错——但红报出来是"点了没选中"，会把人往 `pickAt` 上带。改成盒内侧 (800,470)，并在注释里写清"不许贴边界、不许点文字盒"。
3. `--project` 指向 `%TEMP%` 的副本时 `code` 原型 404：vite 的 `/@fs/` 只放行仓库根。副本改放 `projects/.probe-tmp`，跑完删。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| 坞的登记 | 计划注册表 + 注入 props | 两个坞直接在壳里列（`DockFrame` 统一标题/折叠/空态）；`defineDock` 已就位，第三个坞出现再上表 |
| `SceneDock` | 三个坞 | **砍掉**（todo-4 的规则：两个坞起步即可，它只列实例） |
| 挂载坞的位置 | 侧板下沿 | 底部（`grid-row:2 / grid-column:2`），画布与坞共享中列 |
| 白天的 b 段探针点 | 画布内 (769,440) | (800,470)，理由见坑 2 |

**下一步**：d 段——`ProjectModal`（一套控件四种模式：打开/新建/导出/另存），非法目录说原因，全程不碰 `showDirectoryPicker`；`commitBehavior` 补 `base` 乐观锁（writer 已支持，前端还没把 `readScene` 的哈希带回来）。

---

## #025 · 2026-12-11 · B3b：真壳（rail｜画布｜侧板）+ 孤岛 + 命中；能播、能点选、播放期壳不渲染

**做了什么**
- `host/app/canvas/island.ts`：`createIsland({container,width,height,stage,raster?})` → `render(t)` / `t()` / `hit()` / `resize()` / `destroy()`；`raster` 可注入（happy-dom 没有 2D context）。
- `host/app/canvas/interact.ts`：`pickAt(stage,t,point)`（倒序 = 后画在上；`alpha ≤ 0.01` 不抢点击）、`toCanvasPoint(canvas,event)`（吃 CSS 缩放）。
- `host/app/CanvasArea.tsx`：挂孤岛一次、`pointerdown` 在父 effect 里挂、播放走 `clock`、**播放期不写 store**、暂停才把 `t` 交回 store。
- `host/app/AppShell.tsx`：四态 + rail/画布/侧板；空格与按钮同走 `dispatchSession`；`data-state`/`data-clips`/`data-playing`/`data-selected` 给探针。
- `host/app/hooks/useSceneLoad.ts`、`useStage.ts`：把 a 段的加载与 `buildStage` 挪出壳。
- `host/app/commands.ts`：会话命令 `select`/`seek`/`play`/`pause`（工程命令留到 c 段）。
- `host/components/clock/clock.ts`：从 `host/play/` 挪来（第二个消费者出现），实现未改；`play/main.ts` 改一行 import。
- `host/store/codeLoader.ts`：`code` 引擎的 `/@fs/` + blob `import()`，play 与 app 共用。
- `tools/probe-app.mjs`（新，112 行）：`readShell`/`drivePlay`/`drivePick`/`judgeApp`；`tools/probe.mjs` 从 433 行降到 332 行。
- `tests/integration/island.test.ts`（新，7 条）。

**为什么**
- **画布内部分辨率固定为 `project.output`**：坞开合只改 CSS 尺寸，于是不需要在坞收起时重设画布像素（风险 2 的一半直接消失），命中坐标靠 `rect/canvas.width` 换算。
- **`pointerdown` 挂在父 effect**：React 子 effect 先于父执行，第一版用子组件挂监听时画布还没建出来，点了没反应。
- **播放期不写 store**：`t` 一旦进 store，每个订阅者都跟着每帧重渲染，A7 的 `renders === 0` 就再也测不出来。暂停时才回写。
- **探针按页面分两套判据**：app 页验"壳 ready + 播放帧数 + 壳渲染次数 + 点选"，play 页验"挂载 + 帧 + hash"。混用就会有一边永远红。

**怎么验的**

```
npx vitest run tests/integration/island   → 7 passed
（撞红：`hit` 用 `frameAt(stage,0)` 代替 `lastFrame` → "命中…"那条红；改回即绿）
node tools/probe.mjs --page host/app/index.html --duration 3000
  → ok：9 s，壳 state=ready clips=1 · 播 1.2 s 帧 74 / 壳渲染 1 · 点选 A · 无 pageerror
node tools/probe.mjs                      → ok：6 s，frames=113 mounts=1 callHash=c22e924f7fb19994
pnpm check                                → exit 0，226 passed（21 文件）
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `clock` 位置 | `host/play/clock.ts` | `host/components/clock/clock.ts`（第二个消费者出现；实现不动） |
| 画布尺寸 | 计划用 `ResizeObserver` 盯 `cvBox` | 内部分辨率固定 = `output`；CSS 自适应；`toCanvasPoint` 吃缩放。**`ResizeObserver` 不再需要** |
| 探针 | 一套判据 | play / app 两套（`probe.mjs` / `probe-app.mjs`） |

**下一步**：c 段——`DockFrame` + `defineDock` + 三个坞，改一个数值走 `postDoc` 落盘（`ui-to-file`）。**已由 #026 交付**（坞为两个：属性 / 时间轴；`SceneDock` 按规则砍）。

---

## #024 · 2026-12-11 · B3a：数据通道（store / useSnap / loadScene+postDoc / perf）+ 空壳能读 `/scene`

**做了什么**
- `host/store/createStore.ts`：`get/set/subscribe` 三个方法；同引用不通知。
- `host/store/useSnap.ts`：`useSyncExternalStore` + 选中值缓存；`shallowEqual` 另导出；**默认比较器下对对象做一次浅比较兜底**并 `console.warn` 一次。
- `host/store/dispatch.ts`：`Scene`/`WriterTarget`/`SceneError`、`loadScene`（返回 `{scene, ms}`）、`postDoc`（带 `base` 乐观锁，返回 `{doc, ms}`）。所有请求带 `X-Project-Root`。
- `host/perf.ts`：`installPerf()`/`perf()`/`noteError()`，字段只五个 + `errors`。
- `host/app/openProject.ts`：`?root=` / `sessionStorage` / `?writer=` 三级来源；不碰任何目录选择框。
- `host/app/state.ts`：`sceneStore` + `drawStore`/`rigStore`/`timelineStore` 四棵分开。
- `host/app/AppShell.tsx` + `main.tsx`：壳最小形态（no-root / loading / error / ready 四态），`data-state`/`data-clips` 供探针读。
- `tools/probe.mjs`：`--page .../app/index.html` 时自动走 app 判据（读 `data-state` 与 `data-clips`，不要求 frames/mounts），URL 自动带 `root`。
- 测试：`tests/integration/store.test.tsx` 扩到 6 条（createStore 2 + useSnap 4）；`tests/integration/dispatch.test.ts` 5 条（真 writer）。

**为什么**
- **四棵树不堆一起**（arch-4 G10 / 待确定点 2）：堆成一个 `AppState`，"改选中"会把"改绘制层"的订阅者一起叫醒，可拆性测试也会变成"编译过但语义错"。
- **`loadScene` 把耗时带回来**：假设 2 要的是数不是感觉，顺手测，不用另造一个计时器。
- **探针判据按页面分**：app 页没有画布，用 `frames/mounts` 判它就是一条永远红的假探针；反过来 play 页不读 `data-state`。判据跟着页面走，不靠调用方记得加参数。

**怎么验的**

```
npx vitest run tests/integration/store      → 6 passed
npx vitest run tests/integration/dispatch   → 5 passed
  热往返 GET /scene 5 次：28.5 / 30.2 / 27.3 / 29.6 / 25.7 ms（中位数 28.5）
  POST /op 往返 24.6 ms；首次含建连 71.3 ms
node tools/probe.mjs --page host/app/index.html --duration 3000
  → ok：7 s，壳 state=ready clips=1 renders=3 · 无 pageerror
pnpm check                                  → exit 0，219 passed
（撞红：把 useSnap 的兜底关掉 → "不传比较器…"那条红：Maximum update depth exceeded；改回即绿）
```

**踩的坑**
- `useSnap` 不传比较器又返回对象字面量会**白屏**（`Maximum update depth exceeded`）。缓存只挡"相等"，`Object.is` 对新对象永远不等。兜底 + 警告，撞红验过。
- app 页 favicon 404 被探针记成 `console.error`；`<link rel="icon" href="data:,">`。
- `const perf` 与 `function perf()` 同名，tsc 报重声明；常量改名 `state`。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `useSnap` 默认比较 | "只认 `Object.is`，返回对象自己传比较器" | 仍默认 `Object.is`，但**多一层浅比较兜底 + 一次 warn**（代价：嵌套对象仍要自己传） |
| 探针判据 | play 页一套（frames/mounts/hash） | 按 `--page` 分：app 页读 `[data-testid=shell]` 的 `data-state`/`data-clips` |
| 入口 StrictMode | 未定 | 不用（会让 A7 的 `renders===0` 永远要减 2，见 `main.tsx` 头注释） |

**下一步**：b 段——`AppShell` 真壳（rail/sidePanel/CanvasHost/docks 骨架）+ 画布孤岛 + 命中，能播、能点选。

---

## #023 · 2026-12-11 · B3 前置：runtime 纯度核查 + happy-dom 能否撑 store（假设 1 成立）

**做了什么**
- 查 runtime 纯度：`^let |^const … = new (Map|Set|WeakMap)` 全仓只命中 `interpreters/code.ts` 的两个只读白名单 `Set`，无模块级可变状态、无图元缓存。
- `tests/integration/store.test.tsx`（新，3 条）：`createRoot` + `useSyncExternalStore`，渲染 → 外部 `set` → DOM 变；`unmount` 后订阅清空；同快照 `set` 两次不多渲染。
- `todo-4.md` 阶段一写结论与假设表（1 已验、2 待 a 段、3 改验法、4 待 c 段）。

**为什么**
- 前置只该回答"这套工具成不成立"，不该顺手写产品代码。`useSnap` 要包的就是 `useSyncExternalStore`，成不成立决定 B3 是"用 React 自带"还是"自己写订阅器"——后者就是 R17 那个 720 行函数的起点。
- 假设 3 从"待验"改成"验法已改"：happy-dom 没有布局引擎，`ResizeObserver` 永远不会因为坞收起而触发。不写清这一条，c 段会写一条永远绿的假测试。

**怎么验的**

```
npx vitest run tests/integration/store  → 3 passed
pnpm check                              → exit 0，211 passed
```

**踩的坑（写进 todo-4 阶段一）**：`// @vitest-environment happy-dom` 必须是文件第一行；放在别处等于没写，报 `document is not defined`，而错误信息完全不提环境。

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| 假设 3 | "`ResizeObserver` 在坞收起时触发（happy-dom 可验）" | happy-dom 无布局；只能在 `probe` 真浏览器验 |
| dom 测试环境声明 | "文件头写一行" | 必须**第一行** |

**下一步**：a 段——`useSnap` + `dispatch` + `perf` + 空壳能开、能读 `/scene`；顺带实测 `dispatch → op → reload` 的耗时（假设 2）。

---

## #022 · 2026-12-11 · B2 验收第 1 条落地：`POST /op` 改 `dur` → 重读 → 画面变

**做了什么**
- `tests/integration/op-dur.test.ts`（新，4 条）：复制 `projects/demo` 到临时目录 → `startWriterServer` → `GET /scene` → 算改前帧 → `POST /op`（整份 `clips/intro.json`，`b2.dur` 0.8→1.5）→ 重新 `GET /scene` → 重建 stage → 同一 t 的 `callHash` 与盒子都得变。
- 补的两条配角断言：改前 x = −191、改后 x = −290（smoothstep）；`base` 给错值 → 409 且文件不动。

**为什么**
- 单元测试"改个对象再渲染"只能证明传参对，证不了"写进文件 → 重读 → 校验 → 重建 → 画面变"。中间断在任何一段（schema 不认、重读没生效、hash 只算指令不算值），单元测试都仍是绿的。
- 用临时目录而不是 `projects/demo`：验收用例不许改用户工程，也避免第二次运行基线错位。
- demo 有 `engine:'code'` 的 spark，测试里给了一个 `import()` 加载器——否则 `buildStage` 在加载期就拒绝，而那不是这条验收要测的东西。

**怎么验的**

```
npx vitest run tests/integration/op-dur  → 4 passed
（撞红：删掉写盘后的 `await readScene()` → 2 条红；改回即绿）
pnpm check                                → exit 0，208 passed
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| #021 的判断 | "落盘生效要等 B3a" | 错判：`POST /op` 在 B0b 已交付；B2 结束前就验完，不等 B3 |
| `ease:"inOut"` 的曲线 | 只写"平滑" | 实测是 smoothstep `3p²−2p³`：p=0.4 → 0.352、p=0.75 → 0.84375；断言按这个算，不按线性 |

**下一步**：B3（编辑器壳）——选工程弹窗、坞属性面板接 op、着色；先把 B3 的段表读过再动手。

---

## #021 · 2026-12-11 · B2 收工反思：五问逐条自评；补两条"不该报"用例

**做了什么**
- `tests/unit/conflict.test.ts` 补 2 条：三块同刻写同一组（证明 i→j 全配对，3 对）、同组时间窗完全隔开（0–1 与 2–3）。
- `todo-3.md` 阶段三五问逐条答，附证据与两条触发线（`evaluate.ts` 到 8 动词 / 350 行再分；`fig.ts` 只在"某类部件怎么取数据"变化时才改）。

**为什么**
- 第 1 问原来只有"必冲突"6 条对"不该报"3 条，缺"隔开"与"三块"两种边界；补完是 6 : 5。
- 第 3 问要防的是误读：`type` 改了 `fig.ts` 15 行，碰的是 text 部件取字，不是"加一个 type 分支"；不划这条线，B6 会被逼着改渲染器。

**怎么验的**

```
npx vitest run tests/unit/conflict  → 20 passed（撞红：删 `if (b.at >= end) break;` → 6 红）
pnpm check                          → exit 0，204 passed
```

**口径（留旧值）**
| 位置 | 旧值 | 新值 |
|---|---|---|
| `evaluate.ts` 拆分阈值 | 500 行硬线 | 8 动词或 350 行先切；现在 225 行不分 |
| B2 验收"落盘生效" | 计划在 B2 内验 | ~~作废，依赖 `POST /op`，归 B3a~~ → **更正**：`POST /op` 在 B0b 就有，这条不需要等 B3；当天补 `tests/integration/op-dur.test.ts` 验完（见 #022） |

**下一步**：~~B3a——`POST /op` 落盘链路~~ → 落盘链路一直通着，缺的是验收用例，已补；下一步进 B3 的编辑器壳（选工程 / 坞 / 着色）。

---
