# arch-5 · 代码结构：仓库长什么样

> 状态：**初版**（2026-12-11）。这一份定"东西放哪、谁能 import 谁"，不定写法。
> 承 arch-0 A10（四层单向依赖）、arch-2 E3（工程目录）、arch-4 G2（两块模块）。

---

## I1 · 一棵树

```
animation-pipeline/
├─ package.json
├─ tsconfig.json                 strict + noUncheckedIndexedAccess
├─ tsconfig.host.json            jsx, DOM lib
├─ tsconfig.node.json            writer / tools，只有 node types
├─ vite.config.ts                两个入口：app（编辑）/ play（放映）
├─ vitest.config.ts
│
├─ contract/                     ← 纯。只许 import zod
│  ├─ types.ts                   World / Screen / Box / Secs / brand；InstanceView / FrameInfo
│  ├─ validate.ts                唯一校验入口：zod 错误 → [{path, message}]
│  └─ schema/
│     ├─ project.ts   clip.ts   behavior.ts   prototype.ts   baseline.ts
│     └─ index.ts                五份汇总 + registry
│
├─ runtime/                      ← 纯。不认识 React、不认识 fs
│  ├─ time.ts                    Secs 工具、缓动
│  ├─ ledger.ts                  从 behaviors 重建实例
│  ├─ evaluate.ts                动词求值（appear / move / type / emphasize …）
│  ├─ cam.ts                     keys 插值 + fit(boxes, pad)
│  ├─ framing.ts                 世界矩形 → 输出像素（letterbox + depth）
│  ├─ render.ts                  render(t, {edit}) / frameAt / ledger()
│  └─ interpreters/
│     ├─ registry.ts             engine → 解释器
│     └─ fig.ts                  读 proto.json → draw / measure / actions
│
├─ host/                         ← 只依赖 contract + runtime
│  ├─ components/                ← 跨模块共享的组件（原子 / 构件 / 坞的壳）
│  │  ├─ dock/
│  │  │  ├─ DockFrame.tsx        坞的壳：标题、折叠、宽度、空态、边缘拖拽
│  │  │  └─ defineDock.ts        一条登记 = id + requires + Component
│  │  ├─ atoms/                  Field · NumberInput · Toggle · Segmented · Empty
│  │  ├─ widgets/
│  │  │  ├─ BehaviorTrack.tsx    行为块轨（编排用）
│  │  │  ├─ KeyTrack.tsx         关键帧轨（摄像用）
│  │  │  └─ Scale.tsx            刻度尺
│  │  └─ canvas/
│  │     └─ CanvasHost.tsx       只渲染一次：<canvas> + ref + mount(island)
│  ├─ app/                       绘画区（世界侧）
│  │  ├─ main.tsx                入口：createRoot(<AppShell/>)
│  │  ├─ AppShell.tsx            外壳：rail + side panel + canvas + docks
│  │  ├─ state.ts                draw / rig / timeline 三棵树
│  │  ├─ commands.ts             behav.* / shape.* / rig.*
│  │  ├─ docks/                  PropsDock · TimelineDock · SceneDock（一个坞一个文件）
│  │  └─ canvas/
│  │     ├─ island.ts            命令式：mount / resize / render(t)
│  │     └─ interact.ts          选中与命中，读 runtime.ledger()
│  ├─ cam/                       摄像区（取景侧）
│  │  ├─ main.tsx   CamShell.tsx
│  │  ├─ state.ts（cam 树）   commands.ts（cam.*）
│  │  ├─ CamDock.tsx             摄像区的坞，也只写内容
│  │  └─ mask.ts                 挖洞蒙版，画在 CanvasHost 的 overlay 上
│  ├─ play/
│  │  ├─ main.tsx                play.html 的入口
│  │  └─ clock.ts                rAF 时钟，供给 t
│  ├─ store/
│  │  ├─ useSnap.ts              useSyncExternalStore 薄封装
│  │  └─ dispatch.ts             命令 → op（唯一出口）
│  └─ perf.ts                    window.__perf.renders
│
├─ writer/                       ← Node。只依赖 contract。无状态
│  ├─ server.mjs                 三路由
│  ├─ read.mjs   write.mjs       tmp → rename → .bak
│  └─ paths.mjs                  路径白名单（不许 ../ 出工程）
│
├─ tools/                        ← 构建期，随便 import 谁
│  ├─ compile.mjs                npm run build:film
│  ├─ check-layers.mjs           依赖方向与跨模块门禁
│  └─ check-baseline.mjs         基线帧比对
│
├─ projects/demo/                ← 工程：唯一可编辑的源
│  ├─ project.json
│  ├─ clips/intro.json …
│  ├─ prototypes/card/proto.json
│  └─ assets/
│
├─ tests/
│  ├─ contract/                  正负例
│  ├─ unit/                      runtime 纯函数
│  ├─ integration/               op 往返、undo、加载期校验
│  ├─ baseline/                  callHash 表
│  └─ fixtures/
│
├─ dist/                         gitignore
└─ docs/                         archs/ todos/
```

---

## I2 · 六条硬规则（都能被脚本查）

| # | 规则 | 违反后果 |
|---|---|---|
| 1 | `contract` 只 import zod，不许 node / DOM / react | 契约被环境绑死，产物没法复用 |
| 2 | `runtime` 只 import `contract` | 渲染认识界面或文件，纯度立刻破 |
| 3 | `host` 只 import `contract` / `runtime` / `host` 内部 | 界面直连文件系统，A8 破 |
| 4 | `writer` 只 import `contract` | 后端认识画法，A10 破 |
| 5 | `host/app` 与 `host/cam` **互不 import** | 两块拆不开，arch-4 G3 的可拆性测试直接红 |
| 6 | **`.tsx` 只许出现在 `host/components/`、`host/app/`、`host/cam/`、`host/play/`** | 组件化退化成"哪里都能糊一段 JSX" |

第 5 条是这套结构里最容易被"顺手"破坏的一条：摄像区想读一下当前选中了哪个实例，`import { useSelect } from '../app/...'` 一行就通了。所以它必须是脚本查，不是 review 时提。

第 6 条更便宜——只查扩展名与路径。但它挡住的正是"在 `runtime/` 里画个东西试试"这类开头：那种代码一旦写下来，`runtime` 就再也不是纯的了。

---

## I3 · 组件化的三个落点

"一个坞 = 一个组件"这句话要落到目录上，得有三样具体的东西，缺一样就退化成"用 React 写面板"：

**1. 壳与内容分离：`components/dock/DockFrame.tsx`。**

坞的标题、折叠、宽度、空态、边缘拖拽，这五件事每个坞都要，写五遍就是五份会漂的代码。所以壳写一次，坞只写内容：

```tsx
// app/docks/PropsDock.tsx —— 整个文件没有"面板"这个概念，只有一个内容
export default defineDock({
  id: 'props',
  requires: 'instance',
  Component: ({ instanceId }) => <InstanceFields id={instanceId} />,
});
```

`requires` 让"没有选中实例"的空态由壳统一处理，坞里不再出现 `if (!obj) return null`。

**2. 原子层：`components/atoms/`。**

数值输入、开关、分段控件、空态各一个。属性面板不许自己造 `<input>`——一旦允许，第二个面板的数值输入就会有不同的步进、不同的提交时机（一个失焦提交、一个回车提交），然后"为什么这里改了没生效"变成日常问题。

**3. 画布是"只渲染一次的宿主组件"：`components/canvas/CanvasHost.tsx`。**

这是 A7 唯一合法的入口：React 渲染它**一次**，它把 `<canvas>` 的 ref 交给 `island.ts`，之后再不参与绘制。它的存在不是为了托管画布，恰恰是为了给"不许托管"划一条边界——**边界写在类型和目录上，比写在文档里牢**。

于是 `island.ts` 可以乱七八糟地命令式，但它永远拿不到 React 的 state，只能拿 `render(t)` 的入参。

---

## I4 · 四个"为什么这样摆"

**1. 素材数据在工程里，解释器在 runtime。**
`projects/demo/prototypes/card/proto.json` 是数据，`runtime/interpreters/fig.ts` 是唯一会读它的代码。所以"新建一个原型"= 加一个目录，不改代码；"支持一种新引擎"= 加一个解释器，不改工程。这两件事必须能分开做，否则每加一张卡都要动 runtime。

**2. 四棵状态树各自在自己模块里，不住在 `store/`。**
`store/` 只有两个参数化的纯工具（`useSnap` / `dispatch`）。如果四棵树都堆在 `store/states.ts`，删掉 `cam/` 目录时那棵树还留在原地——可拆性测试会以"能编过但语义错"的方式通过，那是最坏的一种通过。

**3. `ui/` 是平级的，不属于任何一块。**
时间轴、关键帧轨、刻度尺谁 import 谁用。它不是"共享层"，因为它零状态（G8 已定）。**平级目录 ≠ 共享层**：共享层意味着有生命周期和所有权，它没有。

**4. `tools/` 是唯一允许乱 import 的地方。**
它是构建期的一次性程序，不属于运行时架构，用依赖方向约束它没有意义，只会逼着人把逻辑塞进 writer。

---

## I5 · 命名

- 文件名小写，多个词用连字符：`check-layers.mjs`、`use-snap.ts`；
- React 组件用大驼峰文件名，与导出同名：`PropsDock.tsx`；
- 一个文件一个主要导出；同层内部工具可以多导出，但不许超过 8 个（门禁会数）；
- 目录名一律复数容器（`docks/`、`clips/`），单个概念用单数（`runtime/`、`writer/`）。

命名不是审美问题：`check*.mjs` 一看就知道是门禁，`utils.js` 一看就知道里面是债。

---

## I6 · 不建的东西

- **不建 `lib/` 或 `shared/`**：arch 里那条"拒绝抽共享层"的偏好，在这里的落点就是"没有这个目录可以建"。想复用就去 `contract`（类型）或 `ui`（无状态组件），两者都不装状态。
- **不建 `core/`**：它的边界永远是"什么都装一点"。
- **不建 `pages/`**：两个入口（`app` / `play`）已经写在 vite config 里，多一层目录只增加跳转成本。
- **不建 monorepo**：一个 tsconfig path 够用（A9 那条"不采用 turbo / pnpm workspace"）。

---

## I7 · 目录的成长方向

这套树只保证一件事：**新东西有唯一该去的地方**。

| 想加什么 | 去哪 |
|---|---|
| 一个新动词 | `runtime/ledger.ts` 的求值开关 + `contract/types.ts` 的 `AttrGroup`（若开新组） |
| 一种新素材 | `projects/<p>/prototypes/<name>/proto.json` |
| 一种新引擎 | `runtime/interpreters/<engine>.ts` + registry 一行 |
| 一个新面板 | 模块下 `<X>Dock.tsx`（`defineDock` 一条登记），壳用 `DockFrame` |
| 一个新原子控件 | `components/atoms/`，别在坞里现造 `<input>` |
| 一个跨模块构件 | `components/widgets/`，必须无状态 |
| 一条新命令 | 对应模块的 `commands.ts` + 门的白名单 |
| 一条新门禁 | `tools/check-*.mjs` + `package.json` 的 check 链 |

反过来说：**一个改动如果说不清该去哪，那是架构漏洞，不是"先放着"的理由。**

---

## I8 · 未决

| 事项 | 待定什么 |
|---|---|
| `writer` 用不用 HMR 扩展 | Vite middleware 还是独立 node 进程。前者省一个端口，后者让 writer 与前端彻底无关（更贴 A10） |
| `app` 与 `play` 是同一个 vite 多页入口，还是两个 html | 影响"产物是不是同一个 bundle" |

---

## I9 · 工程目录自治与 `resolveProject`

目标形态：**一个命令 + 一个工程目录**，目录可以在仓库外面。装到哪台机器、`cd` 到哪个文件夹，行为一样。

**1. 工程目录自治。** 一个工程目录只含 `project.json` / `clips/` / `prototypes/` / `media/` / `baseline/` / `dist/`。`tools/`、`node_modules/`、门禁、`docs/` 一律不进工程目录。于是"导出给别人"= 拷这个目录，不需要新功能。

**2. 根只有一处真源。** `tools/project.mjs` 只做一件事：

```js
resolveProject(argv) → { root, out, allow[], fsRoot }   // 全部 realpath 过的绝对路径
```

三个消费者：`writer/server.mjs`、`vite.config.ts`、`tools/compile.mjs`。**任何一处都不许自己拼 `projects/demo`**。这条与 arch-6 ② 同源：路径拼接散在三处，改一次就要改三处。

**3. 根的优先级：`X-Project-Root` 请求头 > `--project` > `cwd`。** 每次请求都重新校验（realpath，且在 `--fs-root` 之内），后端**不缓存**当前工程。所以"换工程"是一次前端 reload，不是后端状态切换（A8 不破）。

**4. 仓内开发只是特例。** 仓库里跑时，`package.json` 的 dev 脚本显式写 `--project projects/demo`，不靠"默认就是 demo"这种隐式约定——隐式约定一旦存在，`cd` 到别处就跑不起来，而报错会指向一个不存在的文件。

**5. `paths.mjs` 的基准是解析后的 root。** 越界判断用 realpath 之后再比较：绝对路径、`..`、指向 root 外的软链一律拒。根能指向仓库外之后，这条比以前更重要——否则一个软链就是任意文件读。

**为什么根不能"启动即固定"**：Linux 上没有本地文件对话框，切工程必须能在浏览器里完成。所以根必须按请求可换；但"可换"不等于"后端存根"，两者差一个状态。

**6. 一个面板，四种用途。** `ProjectModal` 是唯一的路径界面，四种模式共用一套控件（目录列表 + "这个目录合法吗" + 底部动作）：

| 模式 | 干什么 | 调谁 |
|---|---|---|
| 打开 | 选一个含 `project.json` 的目录，reload 过去 | `GET /fs`，然后前端换 `X-Project-Root` |
| 新建 | 选父目录 + 输名字，生成骨架 | `POST /init` |
| 导出 | 选目标目录，编译产物写过去 | `POST /export` |
| 另存 | 选目标目录，连工程一起拷过去 | `POST /export`（`mode: 'project'`） |

四种模式共用同一套"这个目录能不能用"的判断（空 / 已有工程 / 无权限 / 出 `--fs-root`），所以面板只有一个，不是四个对话框。

**新建工程顺手建一份素材（2026-12-12 落地，B8j 订正口径）。** draw 里一个工程就是一份素材（一套骨、一张画布）；我们不是——`arch-4` 第 30 行那条是"一个工程 = 多个素材 + 多个 clip → 一部片"。所以 `POST /init` 写的 `prototypes/<id>/proto.json` **只是省一步**：让新建完的工程能直接画，不等于"工程 = 素材"，也不等于"一个工程只能有一份素材"。

- 已有工程里加素材走 `POST /proto`（B8j）：自动编号 `proto1`、`proto2`…（跳过已占用的名字），写一份**空白 fig**（0 骨 0 部件）并把路径追加进 `project.json.prototypes`。登记与建文件在 writer 里一次做完：落一半就是"存在但未登记"（arch-2 E13 第 4 条）。`parts` 因此允许为空，空白素材量出 0×0 盒（`measureFig`），不是"读不回来的工程"。
- 素材是**自足**的：每份素材自己一张骨，剪辑侧只认素材给的接口，不回头改骨架（用户第 4 次讲的职责线）。

**7. 路由分两层，永远别混。**

| 层 | 路由 | 碰什么 | 进撤销 |
|---|---|---|---|
| 文档层 | `GET /scene` · `POST /op` · `POST /undo` | 工程内的文档 | 进（`.bak`） |
| 工程层 | `GET /fs` · `POST /init` · `POST /proto` · `POST /export` | 目录：列、建工程、建素材、写产物 | **不进** |

工程层四条共同约束（`/proto` 多一条：它写的那半份 `project.json` 仍走 `writeDoc`，所以有 `.bak`，但不进撤销）：realpath + 在 `--fs-root` 内、不缓存、不返回文件内容（`/fs` 只返目录名与"有没有 project.json"）。

**工程层永远不许写进 `op`。** `op` 只承载一整份文档（A14 / arch-1.7 D9），把 init / export 塞进去，就会让"撤销一次导出"变成合法操作——那条一旦成立，撤销链里就有了一半文件一半目录的东西。

**8. 工程目录里可以有代码，只有一处。** `prototypes/<name>/code.js`（arch-1.6 H5 的 `engine:'code'`）。这是"工程自洽"的代价：想看别人的片子，得连代码一起拷。除此之外，工程目录里不出现可执行文件。

**9. 仓库与工程分开管。** `projects/*` 进 `.gitignore`，只白名单 `projects/demo/`——demo 是脚手架的验收载体，不入库则 clone 下来 `pnpm check` 全红。自己的片子工程不进仓库；将来 demo 不再是验收载体时，整体迁到 `examples/demo` 并删掉这条白名单即可。
