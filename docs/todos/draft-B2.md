# draft-B2 · 编排（12-20 → 12-25）

> 依据：arch-0/1/1.5/1.6/1.7/2/3/4 与 todo-0。本批只交付 T2·B2 那一件事。

## 要动的文件

- `clips/` 下的 `clip.json`（E3：工程目录含 `clips/`，切片 = 时间基 + 行为集）：本批手改与落盘对象；文件内只有行为表，**不写 `instances: []` 层**（B8；A6）。
- `schema/` 中 Clip / Behavior 的 zod（T2·B0 已建五份；D3 给出形状）：本批补行为级校验与属性集相交检测（B9）。
- `runtime/`：behaviors 解析、三个动词 `appear` / `move` / `emphasize` 求值、冲突检测（T2·B2；D7 writes 表）。
- 时间轴最小组件：行为块显示 + 拖右端改 `dur`（T2·B2；G8）。G8 说它是放平级 `ui/` 的零状态普通组件，但 B3 才交付 React shell，本批载体未定（见待确定点 5）。

## 数据结构形状

存盘（doc）侧，视图侧不进文件（D2）：

```ts
Behavior  { id: InstanceId; action: string; at: Secs; dur: Secs; params: unknown }  // D3
Clip      { id: ClipId; duration: Secs; entry: readonly InstanceId[];
            behaviors: readonly Behavior[] }                                        // D3
AttrGroup = 'position' | 'shape' | 'opacity' | 'content'
          | 'attention' | 'structure' | 'relation'                                  // D3
```

本批三个动词的 `writes`（D7）：

| 动词 | writes |
|---|---|
| `appear` | `position`, `opacity` |
| `move` | `position` |
| `emphasize` | `attention` |

冲突判定：同一实例、同一时刻两条行为的 `writes` 交集非空即报错（B9；D3 `ActionSpec.writes`）。能力表归原型，状态归实例，动作归编排，三者不混（B3）。`InstanceView { id, box, alpha, focus, z, spec }` 是 `render(t)` 中间产物，每帧算、只读、不落盘（D2；D3）。

## 验收怎么跑

1. 手改 `clip.json` 的 behaviors（改 `at` / `dur` / `params`），重新 load，`render(t)` 画面跟着变（T2·B2；E5：读完校验、写完重新 load，不带病渲染）。
2. 冲突负例：同一实例同一时刻两条行为 writes 相交（如 `appear` + `move` 都写 `position`），加载期拒绝，并**指出是哪两条行为**（B9；T2·B2；E5：校验失败停在模型外）。
3. 拖右端改 `dur` → 落盘 → 刷新仍在（T2·B2；G8：右端改 `dur`）。
4. 批末 `npm run check` 绿 + 一个能打开的东西（T3·1）。

## 风险

- T4：私有动作由谁执行，死线 B2 前、现状未定（B11；T4）。本批三动词均为通用动作，不直接依赖；但 T4 规则是死线未拍板不许开工（T4）。
- 属性集粒度未决（B11）：D3 已按属性组定 `AttrGroup`，B9 举例按属性名 `{x,y}`；判定键若中途改口，本批校验返工（B11；D3；B9）。
- op 载荷形状未给，拖右端落盘在 B3 的 command 表之外，可能被迫写临时通道（E5；G6；待确定点 1）。
- 上游风险：B1 若 `render(t)` 纯度返工，本批行为求值没有干净底盘（T2·B1）。

## 待确定点

1. 信息不足：缺 `POST /op` 的载荷形状（命令名、patch 形状、撤销粒度）（卡住第 3 步"拖右端改 `dur` 落盘"）。出处：A8/E5/G6 只规定 op 是唯一写入口，未给 body；B8 说撤销天然粒度是一条行为；command 表归 B3（T2·B3）。
2. 属性集粒度：B11 未决"按属性名（`x`/`y`）还是属性组（`position`）"；D3 用组（D3），B9 举例 `move → {x,y}`（B9）。两处出处冲突，不自行调和。卡住冲突判定键。
3. Clip 形状出入：B8 说切片四成分含"出口缝"，D3 `Clip` 只有 `id/duration/entry/behaviors`、无缝字段（B8 vs D3）。本批不做缝，但 schema 形状需对齐。
4. 动词表出入：A12/B5 七动词含 `morph`、无 `fade`；D7 表含 `fade`、未列 `morph`（A12；B5；D7）。本批只用三动词，不阻塞。
5. 信息不足：缺 B2 时间轴的挂载载体（React shell 与 `useSnap`/`dispatch` 归 B3，T2·B3；G7）（卡住第 3 步的交互实现）。
6. 信息不足：缺冲突报错的可断言形状（如何携带两条行为的定位，id/at）（卡住验收 2）。

## 已知坑

- 数据里没有"实例对象"，只有 id 作为跨行为的键；`instances` 层不许进文件（B8；A6）。
- 同刻相交即报错，没有"后写覆盖/谁赢"，别实现仲裁赢家（B9）。
- 静态构图也必须是一条 `appear` 行为带初值，不能省（B8）。
- 数据里只有 `at`+`dur` 块，没有"绑在 b2"的字段；拍子不进渲染器；本批不做折叠、多选、吸附可视化（E11；T2·B2 不碰清单）。
- `InstanceView`（box/alpha/focus/z）每帧算，不进文件（D2）。
- 行为求值保持 `render(t)` 纯函数：禁止帧内累积、禁止读 `Date.now` / 未播种 `Math.random`（A5；D6）。
- 不许面板直接改内存再同步文件，写回只走 op（G6；A8）。
- 左端拖改 `at` 保持时长不做，本批只做右端改 `dur`（G8；T2·B2）。
- 冻结/反查、导入导出、轨道编辑器、3D 均不在本月范围（T7）。
