# animation-pipeline

动画视频制作管线。一句话定义见 `docs/archs/arch-0.md` A2/A3：**状态是 t 的纯函数，视频是有序 clip 序列 + 缝。**

## 现在在哪一步

**B0a 未开工**：目录形状、依赖、配置、门禁骨架已立住；业务代码全是占位（每个文件头写着它归哪一批哪一段）。

**接手第一件事：读 `change.log`。** 它是交接件，不是流水账——最新状态、下一步、为什么这么定，全在那。然后是排期 `docs/todos/todo-0.md`（含 T10 三阶段动工法），再按批次读 `todo-1` … `todo-6`。

## 命令

| 命令 | 作用 | 现在能不能过 |
|---|---|---|
| `pnpm dev` | 起开发服务器（Vite，多页：`/host/app/` 与 `/host/play/`） | 能起，页面是空的 |
| `pnpm check:types` | 两个 tsconfig 的类型检查 | ✅ 绿 |
| `pnpm test` | vitest（目前只有一条工具链自检） | ✅ 绿 |
| `pnpm check` | 类型 + 结构 + 尺寸 + 测试 | ❌ **故意红**：两条门禁是未实现的占位 |
| `pnpm gate:self` | 门禁自检 | ❌ 同上，故意红 |
| `pnpm build:film` | 编译片子到 `dist/` | ❌ B5c 才实现 |
| `pnpm init <dir>` | 在空目录建工程骨架 | ❌ B0b2 才实现 |

架构在 `docs/archs/`，排期在 `docs/todos/`，参照旧项目核出来的事实在 `docs/refs/draw-facts.md`。

**为什么门禁占位要报红**：占位门禁报绿比不写门禁更贵（`docs/refs/draw-facts.md` R22 —— draw 的退出码被 `if` 块吃掉，几个月的"绿"全部不可信）。宁可见红。

## 目录约定

- `contract/` 只有类型与 zod schema，**不许 import fs / react / express**（A9）
- `runtime/` 纯函数，不许碰 DOM、不许碰文件（A5/A7）
- `host/` React 外壳与 canvas 孤岛；`writer/` Node 读写，**不认识画法**
- `projects/<name>/` 是一个**自洽的工程目录**：`project.json` / `clips/` / `prototypes/` / `media/` / `dist/`。它可以在仓库外面（arch-5 I9）
- 工程根的唯一真源是 `tools/project.mjs` 的 `resolveProject()`，任何地方都不许自己拼 `projects/demo`

## 契约变更

开发期一律**迁移**，不做兼容：加法直接加；破坏性变更 `SCHEMA_VERSION + 1` + 一次性迁移脚本 + golden 用例。不许万能字段，不许并存第二份契约（`docs/archs/arch-0.md` A14）。
