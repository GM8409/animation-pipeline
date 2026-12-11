# draft-B0 · 地基（12-11 → 12-13）TODO 草案

> 本草案只依据 arch-0/1/1.5/1.6/1.7/2/3/4 与 todo-0.md；信息不足处照实标注，不补发明。

## 要动的文件

- `package.json`：vite + ts + vitest + zod（T2）。信息不足：`npm run check` 由哪些命令组成（tsc / vitest / 各跑什么），文档未定义（卡住"验收怎么跑"第 1 步）。
- `tsconfig`：三条 path（contract / runtime / host）（T2）。信息不足：`schema/` 与 `contract/` 是否同一目录、writer 挂哪条 path，文档未统一（见待确定点 2）。
- `schema/` 五份 zod：Film / Clip / Instance / Action / Snapshot（T2、arch-0 §七）。硬约束：`schema/` 只许 import zod，不许 import fs/express/react（arch-0 §四）。
- writer：`GET /scene`、`POST /op` 两个路由（T2；arch-0 §七三路由中先交两个，`POST /undo` 不在本批）；原子写 + `.bak`（T2、A8）。信息不足：HTTP 实现载体（是否走 Vite 扩展、用什么监听）文档未指定（卡住本段）。
- 工程目录骨架（E3：project.json / prototypes/ / clips/ / assets/）是否在 B0 建立，T2 未写；但 `GET /scene` 要有可读对象，其形状受 E12.2 制约（见待确定点 4）。
- 测试：vitest 负例与幂等用例（T2）。信息不足：测试文件放哪个目录，文档未提。
- 明确不碰：任何渲染、任何 React（T2 B0）。

## 数据结构形状

- `Clip`（D3）：`{ id: ClipId, duration: Secs, entry: readonly InstanceId[], behaviors: readonly Behavior[] }`；`Behavior`（D3）：`{ id: InstanceId, action: string, at: Secs, dur: Secs, params: unknown }`。
- `ActionSpec`（D3）：`{ name: string, writes: readonly AttrGroup[], params: ZodType<P> }`；`AttrGroup` = position / shape / opacity / content / attention / structure / relation（D3）。
- brand 坐标：World / Screen / Box / Secs / InstanceId / ClipId（D3）。信息不足：这组类型是否进 B0 的五份 schema，D3 未说。
- `Film` / `project.json`：信息不足：缺形状。E12.2（单片 vs 多片）自注"必须先定，决定 project.json 形状"，未定，卡住本段。
- `Snapshot`：信息不足：缺字段形状。A6 提到 `snapshot() → 校验 → 写盘 → load`，D2 只规定 InstanceView（box / alpha / focus / z）每帧算、不进文件，Snapshot 存盘区由哪些字段组成未给。
- `POST /op` 信封：信息不足：缺请求体形状。E5/A8 规定 op 是唯一写入口、只写文件不写内存，但命令名、目标 clip、载荷包装格式均未定义；D3 的 Behavior 只是载荷候选。
- `GET /scene` 响应：信息不足：缺返回形状（整棵工程树还是单个 clip），E5 只说"读：工程 → 模型"。
- `.bak`：信息不足：缺备份粒度（单份覆盖还是增量链），A8 只说"文件历史（.bak 或 git）"。

## 验收怎么跑

1. `npm run check` 绿（T2）。信息不足：check 组成未定（见上）。
2. schema 负例 ≥5 条被拒，且报错指到字段路径（T2）。信息不足：负例清单未指定，只能按五份 schema 各造；覆盖哪几份、每条打哪个字段待补。
3. `op` 往返幂等：写 → 读 → deep equal（T2）。信息不足：op 信封未定，无法构造请求（卡住本步）；deep equal 用哪个库未定。
4. 写完存在 `.bak`（T2）。
5. 边界自检：不出现渲染与 React 代码（T2 B0）。

## 风险

- E12.2 单片/多片未决就写 Film schema，B1 启动读 project.json 时形状返工（E12.2 自注"必须先定"）。
- op 信封空白，往返幂等验收无构造对象，B0 验收可能悬空。
- Instance schema 与 B8"数据里没有实例对象"方向冲突，硬写一份实例 schema 会在 B1 重建账本时返工（B8 推论 1、A6）。
- zod 单真源是 T6 不可砍项：五份 schema 一份出处，不许另写校验函数（arch-0 §四、T6）。

## 待确定点

1. **Instance schema 校验什么**：T2 / arch-0 §七 五份含 Instance（T2），但 B8 明确"clip.json 里根本不该有 `instances: []` 这一层"，D3 的 Clip 无实例层——两处冲突，待对齐 Instance 是"原型覆盖面"还是不存在。
2. **目录命名**：arch-0 §七 与 T2 叫 `schema/`，A10 与 D3 叫 `contract/`；tsconfig 三条 path 只有 contract / runtime / host，无 schema、无 writer。
3. **Action vs Behavior**：B0 清单叫 Action（T2），D3 存盘行为叫 Behavior；ActionSpec（D3）是原型能力声明，与存盘 Behavior 是否同一份 schema 未定。
4. E12.2 单片/多片（arch-2，自注必须先定）→ Film/project.json 形状；E12.1 原型目录平铺 vs 分目录未定（arch-2）。
5. undo：T4 死线在 B0 内、先 `.bak`（arch-0 §八、T4），但 B0 不交付 `POST /undo`（T2 只两个路由）；.bak 单份覆盖 vs 增量历史链未定。
6. writer 挂载位置与 HTTP 载体未定（见信息不足）。

## 已知坑

- `schema/` 纯化：只许 import zod，不许 fs/express/react（arch-0 §四）；测试与路由不得反向依赖进 schema。
- E5：op 写完必须重新 load，禁止就地改内存模型；A8：后端不持运行时状态。
- A6：写出去的任何 patch 都必须能反序列化回合法 clip，不许长第二真源。
- B9 / D7 的 writes 冲突判定属 B2，B0 只把 writes 字段形状落进 ActionSpec，不写判定逻辑。
- T7：跨工程导入导出（E8 的 kind / version / requires / origin）B0 不实现，字段不要自行补进 schema。
- D8 未决（FrameInfo、深/浅合并、dry-run）与 B11 未决项不在 B0 范围，不顺手定。
