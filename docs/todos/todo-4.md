# todo-4 · B3 外壳（12-26 → 12-31，6 天）

> 正式版。草稿见 `draft-B3.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**在坞里改，松手写回文件**。这是唯一一批"界面与数据形状互相拉扯"的工作，但形状已在 arch-4 定完。

---

## background（来自 draw 的实测）

1. **draw 的 dock 只接管既有 DOM，不生成**：因为"生成 DOM 是另一笔账"（R13）。我们反过来做，代价是每个控件都要在 JSX 里重写，不能靠复制 HTML 省事。
2. **上框架的正当理由别说错**：draw 停拆是因为"状态→视图只占 6%，中途搬不划算"（R14），它否的是迁移，不是 React。
3. **两路信号必须分开**：合成一路会让列表在第一次 click 就重建整行，inline rename 永远出不来（R15）。
4. **数值输入要非受控 + 提交时 dispatch**：draw 的 `update` 必须自己防打断，否则吞光标（R16）。
5. **720 行函数 + 101 个 addEventListener + 39 处手工同步是反例**（R17）：坞里只许 `dispatch`。
6. **改完 import 先跑探针**（R23/R24）；**门禁口径与结构同批改**（R26）。

---

## 要动的文件

```
host/store/useSnap.ts        useSyncExternalStore 薄封装（订阅 + selector 比较）
host/store/dispatch.ts       命令 → Op → POST /op → 重新 load
host/perf.ts                 window.__perf = { renders: 0, frames: 0 }

host/app/main.tsx            createRoot(<AppShell/>)
host/app/AppShell.tsx        rail + sidePanel + CanvasHost + docks
host/app/state.ts            draw / rig / timeline 三棵树（会话态，不落盘）
host/app/commands.ts         behav.* / shape.* / rig.* 共 8 条
host/app/docks/{PropsDock,TimelineDock,SceneDock}.tsx
host/app/canvas/island.ts    命令式：mount / resize / render(t) / hit
host/app/canvas/interact.ts  选中与命中，读 runtime.ledger()
host/app/ProjectModal.tsx    路径面板：打开 / 新建 / 导出 / 另存，一套控件四种模式
host/app/openProject.ts      root 存 sessionStorage，每个请求带 X-Project-Root

host/components/dock/DockFrame.tsx   标题/折叠/宽度/空态/边缘拖拽
host/components/dock/defineDock.ts   { id, title, requires, Component }
host/components/atoms/{Field,NumberInput,Toggle,Segmented,Empty}.tsx

tools/probe.mjs              真实现：开页面收 pageerror / console.error / 坞挂载数
tools/check-tsx.mjs          .tsx 白名单（也可并进 check-layers）

tests/integration/ui-to-file.test.tsx   happy-dom + 假 writer
tests/integration/perf-render.test.ts
```

---

## 数据结构形状

```ts
// 命令：可枚举，封闭（arch-4 G6）
type Cmd =
  | { k:'select'; id: string }
  | { k:'seek';   t: Secs }
  | { k:'play' } | { k:'pause' }
  | { k:'drag.edge'; bid: string; edge:'l'|'r'; at: Secs; dur: Secs }
  | { k:'toggle.dock'; id: string }
  | { k:'hand.<action>'; id: string; params: unknown };

// dispatch 只做一件事：命令 → 整份文档 → op
// 判空在外面（R15 的教训：commit 不负责判断"这次到底改没改"）

// useSnap：selector 必须返回原始值或稳定引用
useSnap(s => s.timeline.selectedId)      // ✅
useSnap(s => ({ a: s.x }))               // ❌ 每次新对象，订阅永远不等
```

---

## 验收怎么跑

```bash
npm run probe     # ≤3 s，无 pageerror，坞挂载数 ≥3
npm run check
npx vitest run tests/integration
```

1. **写回**：坞里改一个数值 → 画面变 → `GET /scene` 反映出改动 → 刷新后仍在；
2. **A7 打点**：播放 10 秒，`window.__perf.renders === 0`；拖时间轴块 1 秒，`<= 1`；
3. **两路信号**：选中另一个实例时，实例列表**不重建**（断言列表 DOM 节点引用未变）；
4. **输入不被打断**：在 `NumberInput` 里连续输入 `1` `2` `.` `5`，光标不跳、值不被快照覆盖；
5. **远程可用**：用一个**没有** `project.json` 的目录启动，页面必须弹面板；进到 `projects/demo` 点打开 → 画面出来 → 刷新不丢（`sessionStorage`）。新建模式下选父目录 + 输名字 → 能进去开工。全程不出现 `showDirectoryPicker`（门禁 ④ 会红）。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 1 | 核 runtime 是不是真的纯（有没有偷存图元缓存）；happy-dom 能不能跑 `createRoot`；假设表填完 | — |
| a 数据通道 | 0.5 | `useSnap` + `dispatch` + `perf` + 空壳能开、能读 `/scene` | `npm run probe`（无 pageerror） |
| b 画布 | 1 | `AppShell` + `CanvasHost` + 孤岛 + 命中，能播、能点选 | `npm run probe` |
| c 坞 | 1 | `DockFrame` + `defineDock` + 三个坞，改一个数值能落盘 | `npx vitest run tests/integration/ui-to-file` |
| d 路径面板 | 0.5 | 一套控件四种模式：打开 / 新建 / 导出 / 另存；非法目录统一说原因 | `npx vitest run tests/integration/project-modal` |
| 反思 | 2 | A7 打点 + 四条验收；跑一次 debt 报告；五问逐条答 | — |

> 估算约 1,350 行，c 段 450 行是最胖的一段。若 D2 结束还只有一个坞，**砍 `SceneDock`**（它只是列实例，B5 出片用不到），不要砍 `PropsDock`——它是"改数值能落盘"这条验收的唯一载体；也不要砍 d 段，那是 Linux 上唯一的入口。

---

## 风险

1. **A7 试验在生产构建下跑。** React 开发态 StrictMode 故意双渲染，`renders` 会从 0 变 2。要么打点只在提交后计一次，要么验收用 `vite build` 的产物。
2. **坞的开合改变 output 尺寸。** 必须用 `ResizeObserver` 盯 `cvBox`，不能只监听 window resize——坞收起时 window 没变。
3. **`interact.ts` 会想读 React state。** 一旦它会，A7 就没了。它只能拿 `ledger()` 与 `render(t)` 的入参。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| `dispatch` 是"每次改都写整份 doc"还是"合并 100 ms 再写" | 先不合并（几 KB），拖拽结束才 dispatch；等真的卡了再加节流 | D4 |
| `state` 放一个对象还是三棵树分开 | 三棵分开（arch-5 I4 第 2 条：堆一起会让可拆性测试"编过但语义错"） | D1 |

---

## 已知坑

1. **`state` 只在 `store/` 与模块 `commands.ts` 里出现。** 哪个坞 `import { state }`，它就能绕过 dispatch 写数据，G6 的"唯一入口"当场破。
2. **列表重建 vs 选中高亮**是两个 selector；用 `key` 稳定 id，别用 index。
3. **探针要在 CI 里先于单测跑。** 探针 3 秒能报的错，单测要跑到第 3 分钟。
4. **门禁与结构同批改。** 这一批从"没有界面"变成"有组件"，`check-size` 的统计范围要一起改（否则新目录直接红）。
5. **选工程不许用本地文件对话框。** `showDirectoryPicker` / `webkitdirectory` 在远程 Linux 上选的是**客户端**磁盘：功能"看起来能用"，选中的路径服务器上根本不存在，报错还会指向一个不存在的文件。只走 `GET /fs`（门禁 ④ 已拉黑这类 API）。
6. **空目录要能说清下一步。** modal 里没有 `project.json` 时不是报错，是提示一行 `node tools/init.mjs <dir>`——否则第一个用户会以为程序坏了。

---

## 阶段一 · 前置分析（D1 上午 → D2）

**结论（2026-12-11）**

1. **runtime 是纯的**：`Select-String '^let |^const \w+ = new (Map|Set|WeakMap)' runtime/**` 只命中 `interpreters/code.ts` 的两个白名单 `Set`（`EXPORT_KEYS` / `ACTION_KEYS`，构造后只读），没有模块级可变状态、没有图元缓存。B3 的孤岛可以每帧 `frameAt(stage, t)`，不必担心"第二次渲染拿到上一次的残留"。
2. **happy-dom 撑得起 store**：`createRoot` + `useSyncExternalStore` 可用，3 条（`tests/integration/store.test.tsx`）：渲染 → 外部 `set` → DOM 变；`unmount` 后订阅清空；同一快照 `set` 两次不重复渲染。**踩到一次坑：`// @vitest-environment happy-dom` 必须是文件第一行**，写在别的注释后面就等于没写（报 `document is not defined`）。
3. **`ResizeObserver` 换验法**：happy-dom 没有布局引擎，`ResizeObserver` 不会"因为坞收起而触发"，风险 2 只能在 `probe` 的真浏览器里验（`tools/probe.mjs` 已有 CDP，可读 `cvBox` 的宽高前后变化）。这条不是"待办"，是"验法改了"。
4. **draw 的坞不再重读源码**：R13–R17 的摘要（只管既有 DOM / 两路信号 / 非受控输入 / 720 行反例）已够定形状，撞到语义不明再回 `anim/apps/paint/web`。

| 要确认的 | 去哪看 |
|---|---|
| B1/B2 交出的 runtime 是不是真的无状态 | 已查：见结论 1 |
| 坞的最小形态是什么 | `refs/draw-facts.md` R13（dock 只接管既有 DOM）、R15（两路信号）、R16（非受控输入）、R17（720 行反例） |
| 参照处照抄还是改进 | draw 的 `dockRegistry.js` / `dockOps.js` / `reactive.js` 原文；R14 说明它为什么停拆 |
| 我们的 `components/` 与 draw 的 `apps/paint/web/index.html` 布局对应关系 | `#leftDock` / `.rail#rail` / `aside.side.left#sidePanel` / `main#cvBox` / `#docks` |

**本批待验假设**

1. [已验 2026-12-11] happy-dom 能跑 `createRoot` + `useSyncExternalStore`（不必换 jsdom）——`tests/integration/store.test.tsx` 3 条；
2. [已验 2026-12-11] `dispatch → op → reload` 往返 < 100 ms：热连接 `GET /scene` 5 次中位数 **28.5 ms**（25.7–30.2），`POST /op` **24.6 ms**；首次含建连 71 ms。测法在 `tests/integration/dispatch.test.ts`；
3. [验法已改 + 半解决] `ResizeObserver` 在坞收起时确实触发——happy-dom 无布局，只能在 `probe` 里验；**而且 b 段选了另一条路**：画布内部分辨率固定为 `project.output`，坞开合只改 CSS 显示尺寸，因此不需要在坞收起时重设画布像素。风险 2 剩下的部分（CSS 尺寸变了之后命中坐标要跟着变）已由 `toCanvasPoint` 按 `rect / canvas.width` 解决，单测覆盖；
4. [验法已改 2026-12-11] `useSnap` 的 selector 比较能挡住"列表重建但选中没变"这类多余渲染——**c 段没有做实例列表**（YAGNI：坞按 `instanceId` 过滤，没有可重建的列表 DOM），所以这条降级为"`useSnap` 在对象 selector 上不死循环、字段不变不重渲染"，由 `tests/integration/store.test.tsx` 第 2、3 条覆盖。"列表节点引用不变"这条断言等真的有列表（B5 出片/大纲）再补，不在这里假装验过。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 12-11 | 前置：查 runtime 纯度；`tests/integration/store.test.tsx`（3 条，验 happy-dom + `useSyncExternalStore`） | `// @vitest-environment happy-dom` 写在第二行等于没写，报 `document is not defined` | 挪到第一行；记进阶段一结论 2 |
| 12-11 | a 段：`store/createStore.ts`、`store/useSnap.ts`、`store/dispatch.ts`（`loadScene`/`postDoc`）、`perf.ts`、`app/openProject.ts`、`app/state.ts`（四棵树）、`AppShell`/`main` 空壳；`probe` 加 app 判据 | ① `useSnap` 不传比较器 + 返回对象 → `Maximum update depth exceeded`（白屏）；② app 页 favicon 404 被探针记成 console.error；③ `perf` 常量与 `perf()` 同名，tsc 报重声明 | ① 加浅比较兜底 + 一次 `console.warn`（撞红验过）；② `index.html` 加 `href="data:,"`；③ 常量改名 `state` |
| 12-11 | b 段：`canvas/island.ts`（命令式画布）、`canvas/interact.ts`（命中）、`CanvasArea.tsx`、`AppShell` 真壳（rail/画布/侧板）、`hooks/useSceneLoad`+`useStage`、`commands.ts` 会话命令、`clock.ts` 挪到 `components/clock/`；`probe-app.mjs` 拆出 | ① 子组件 effect 先于父执行，`IslandPointer` 挂监听时画布还没建（点了没反应）；② `useSnap` 的兜底让"撞红"失效——把 `lastFrame` 换成 `frameAt(stage,0)` 才是真判据；③ `probe.mjs` 433 行撞 400 硬线；④ AppShell 101 行撞 80 行 | ① 监听改在父 effect 里挂；② 用例改用"盒子左边界 +2px"并换撞红手法；③ 拆 `probe-app.mjs`；④ 拆 `SidePanel` 与 `useSpacebar` |
| 12-11 | c 段：`app/patch.ts`（纯函数改 `at`/`dur` + 三约束）、`app/commit.ts`（patch→`postDoc`→用写回的那份）、`hooks/useEditClip.ts`（壳里唯一落盘点）、`atoms/{NumberInput,Field,Empty}`、`dock/{defineDock,DockFrame}`、`docks/{PropsDock,TimelineDock}`、`AppShell` 底部坞区（grid 三列两行）；三份测试；探针加 `driveEdit` | ① React 19 的 `onBlur` 挂在 **`focusout`** 上，测试里派发 `Event('blur')` 被静默丢掉，2 条红且看不到报错；② 探针点 (769,440) 正好贴在 A 盒左边界外 0.05 px（盒 x=768.75），报成"点了没选中"，查了半天才发现是探针自己的坐标太脆；③ `--project` 指向 `%TEMP%` 副本时 `code` 原型 404（vite `/@fs/` 只放行仓库根） | ① 测试改派 `FocusEvent('focusout',{bubbles:true})` 并写进注释；② 点改盒内侧 (800,470)，避开文字盒也避开边界；③ 副本改放 `projects/.probe-tmp`（跑完删） |
| 12-11 | d 段：`store/fsClient.ts`（`/fs` `/init` `/export`）、`app/ProjectModal.tsx` + `modal/{modes,DirList,Actions}` + `hooks/useListing.ts`、`main.tsx` 首帧前写 root、`useSceneLoad(root)` 改吃参数、壳的 `no-root` 分支挂面板；两份测试；探针 `--no-root`/`--edit` | ① 探针默认跑 `driveEdit` 会真写 `projects/demo`：`dur` 被改成 1.2、多出 `.bak`，仓库脏了两条；② happy-dom 里 `import.meta.url` 不是 `file://`，`new URL(...)` 拷 demo 直接抛 "The URL must be of scheme file" | ① 加 `--edit` 开关，默认只读，要写盘必须配副本；`git checkout` 恢复 + 删 `.bak`；② 测试里改用 `path.join(process.cwd(), …)` |

---

## 阶段三 · 收工反思（D4-D6，五问逐条答）

1. **夹具冒充逻辑**：`ui-to-file` 的假 writer 是不是把 writer 的行为也一起简化了，导致"能写"其实没验到？
2. **兼容层在长**（应为 0；坞里若出现"旧 DOM 那条路也留着"就红）：
3. **散弹式修改**：加一个命令要改几处？>3 处就是枚举没设计好。
4. **超 500 行还在加**：`AppShell.tsx` 与 `commands.ts` 各多长？
5. **作废的假设**：
