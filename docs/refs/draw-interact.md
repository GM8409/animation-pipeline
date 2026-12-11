# draw 交互清单（只读勘察）

证据来源：`DRAWLAB.capabilities()` 实取 58 条命令（`docs/shots/draw-capabilities.json`）；`apps/paint/src/modePolicy.js`（模式能力与作用域）、`interact/dragKinds.js`（折叠表）、`interact/keys.js`（键盘）；`tests/studio/test_drag_kinds.py`、`test_commands.py`（行为契约）。

飞轮：**命令是稳定接口，DOM 会变**。要复刻交互，照命令不照按钮。

## 1. 命令表（58 条：29 条落盘 + 29 条本地）

### 1.1 读（不落盘）

| 命令 | args | 说明 |
| --- | --- | --- |
| `project.info` | `{}` | 工程摘要：图层、选中、视图、`skeleton:{bones,bound}` |
| `layer.list` / `layer.get` | `{}` / `{layer}` | 图层列表 / 单层 |
| `shape.list` / `shape.get` | `{layer}` / `{layer,shape}` | 实例列表 / 单个 |
| `skeleton.bones` | `{}` | 骨列表（含世界坐标与屏幕坐标） |
| `view.get` | `{}` | 视图（scale/cx/cy） |
| `shape.binds` | `{shape}` | 该实例绑的骨 id 数组 |
| `shape.weights` | `{shape}` | 点绑定状态、统计、手动数组 |
| `shape.points.state` | `{shape,index}` | 单点状态与有效权重 |
| `dock.list` | `{}` | 当前开着的坞 |

### 1.2 改（落盘，29 条中的主体）

| 组 | 命令 | 关键 args |
| --- | --- | --- |
| 图层 | `layer.add` / `update` / `remove` / `reorder` / `duplicate` / `transform` / `style` / `import` | `add{name?,slot?,index?,shapes?,select?}`；`transform{dx?,dy?,sx?,sy?,rotate?,origin?}`；`import{layers:[…]}` |
| 实例 | `shape.add` / `update` / `transform` / `remove` / `duplicate` / `reorder` / `moveToLayer` | `add{kind?,points?,strokes?,faces?,wires?,closed?,fill?,line?,lw?,tension?}` |
| 手绘 | `paint.add` | `{strokes:[{points,color?,width?,alpha?}]}` |
| 绑定 | `shape.bind` / `shape.unbind` | `{shape,bone}` / `{shape}` |
| 点权 | `shape.points.pick` / `points.apply` / `points.all` | `pick{shape,x,y,bone,radius?,mode?}`；`apply{shape,indices,op?,bone?}` |
| 骨架 | `skeleton.bone.add` / `bone.remove` / `bone.set` / `bone.parent` / `bone.children` | `add{parent?}`；`set{bone,x?,y?,ang?,len?}`；`parent{bone,parent}` |
| 骨架 IK | `skeleton.ik.set` / `ik.clear` / `ik.toggle` | `set{bone?}`（沿单链子骨自动延伸） |

### 1.3 视图 / 模式（不落盘）

`view.fit` `view.focusLayer` `view.set` `mode.set{mode}` `mode.sub{sub}` `mode.tab{tab}` `dock.open{dock}` `dock.close{dock}` `dock.toggle{dock}` `layer.select{layer}` `shape.select{shape}` `skeleton.pose{pose:{bone:deg}}` `skeleton.resetPose` `skeleton.ik.solve`

### 1.4 编辑事务（不落盘）

`edit.commit` `edit.cancel` `history.undo` `history.redo`

## 2. 三模式能力矩阵（`modePolicy.js` 原文语义）

| 能力 | 对象 | 编辑（点/线/面） | 编辑·骨架 | 骨架 |
| --- | --- | --- | --- | --- |
| 绑定 `bind` | ✅ | — | — | — |
| 创建 `create` | ✅ | — | — | — |
| 编辑实例几何 `editShapes` | — | ✅ | — | — |
| 编辑骨 `editBones` | — | — | ✅ | — |
| 权重笔刷 `weightBrush` | — | — | ✅ | — |
| 姿态 `pose` | — | — | — | ✅（`subMode=pose`） |
| 选实例 | ✅ | ✅ | — | — |
| 选骨 | ✅ | — | ✅ | ✅ |
| 可见实例 `visibleShapes` | `all` | `active`（当前层当前实例） | `tree`（绑定到该骨树的） | `bound`（所有已绑定的） |

**关键推论**：骨架模式下画布只显示「已绑定的实例」，没绑定的全部隐藏——所以「椅子（无骨架素材）」工程切到骨架模式是**空画布**（截图 `draw/030-skeleton-tree.png`）。这不是 bug，是作用域。

## 3. 视觉降暗（同一个 `layerBaseDim`）

| 场景 | 系数 |
| --- | --- |
| 实色预览 `solidView` | 1 |
| 骨架 / 编辑·骨架 | 0.34 |
| 编辑（点线面）：当前层 / 非当前层 | 0.6 / 0.18 |
| 对象模式：当前层 / 非当前层 | 1 / 0.34 |
| 对象模式：当前层里非选中实例 | 0.5 |

## 4. 选择模型

- 选中是两类并集：`objSel = { shapes: [], bones: [], active }`。
- 「已选 N 项」拆成「N 实例 / N 骨」，活动操作按这个比例给（截图 `draw/040-selection.png`：1 实例 / 0 骨 → 解绑、删除、清空；`draw/110`：2 实例 + 有骨 → 绑定、解绑、组合、删除、清空）。
- 组合 = 一个对象：点任一成员整组选中，绑定也整组绑（`binding.js` 的 `bindShapesOf`）。
- 超级选择 / 框选：`box`、`objbox` 两种拖拽。
- 同级互斥：图层选中与实例选中互斥（`layer.select` / `shape.select`）。

## 5. 拖拽种类（20 种，`interact/dragKinds.js`）

| 组 | kind | 含义 |
| --- | --- | --- |
| 对象 | `move` `scale` `rotate` | 拖实例 / 缩放手柄 / 旋转手柄 |
| 对象 | `verts` `field` | 编辑态拖点线面 / 拖引力场子 |
| 对象 | `box` `objbox` | 框选 / 拖整对象选择框 |
| 群拖 | `gmove` `gscale` `grotate` | 多选整体位移/缩放/旋转 |
| 骨架 | `pose` `ik` | 拖骨末端做 FK / 拖 IK 末端整链解算 |
| 骨架 | `weights` | 权重笔刷涂抹 |
| 骨架 | `rigmove` `rigscale` `rigrotate` | 拖整副骨 |
| 装配 | `boneEnd` `boneOrigin` | 拖末端改长度/角度 / 拖起点改父骨位置 |

## 6. 绑定语义（和我们此前假设不同，务必看这段）

`binding.js` 头注释原文：**「对称绑定关系：bind(bones[], shapes[])，顺序无关，内部按笛卡尔积写 shape.binds。不引入「谁绑谁」的从属语义。」**

- 一个实例**可以绑多根骨**：`shape.binds` 是数组（`shape.binds` 返回 `{id, binds:[…]}`）。
- 绑定是**关系集合**，不是父子树：骨有 `parent` 构成骨树；实例与骨之间是集合关系。
- 粒度还能更细：`shape.wts` 存**逐点权重**，一个实例的不同顶点可以分属不同骨（`shape.points.*` + 归点笔刷）。
- 绑定落盘；姿态 `skeleton.pose` **不落盘**（预览用），`resetPose` 归零。
- 实测数据：`ds鲸鱼娘 副本3 测试骨架` 工程 = 5 层 / **14 根骨** / **21 个已绑定实例**；选中「头发后」→ `binds: ['b45']`；骨 `b52` 的已绑定列表 16 项。

所以「一个实例只有一根主骨、底下都是子骨」在 draw 里不成立：**骨有树，绑定没有树**。我们若要「一实例一主骨」必须自己加约束，并说明为什么比 draw 窄。

变形公式与「draw 没有 skin」这两件事已记在 `docs/refs/draw-facts.md` 的 R2.1 / R2.2（`p' = Σ wᵢ·rigidAt(p, restᵢ, nowᵢ)`），本清单不重复推导，只补界面侧看到的数据形态。

## 7. 骨架完整流程（可照抄的动作序）

1. 骨架模式 → `骨架树` tab → 结构坞「添加根骨」（无骨架时画布空 + 右下提示「工程还没有骨架，请先创建骨…」）。
2. 「添加子骨」逐层长；或「创建几何」里类型选**骨**直接画。
3. 结构坞改 `长度` `角度` `父骨`；画布拖 `boneEnd`（改长度角度）/ `boneOrigin`（改父骨位置）。
4. 回对象模式，选中实例 + 选中骨 →「绑定」（或先选骨再点画布上的实例）。
5. 权重：「归点方法 范围 / 手动」+ 影响半径 + `应用`；或编辑·骨架态用归点笔刷（加影响 / Alt 移除 / 0 权）。
6. 姿态 tab → 拖骨关节做 FK（`pose`）或设 IK 链后拖末端（`ik`）→ 「复位姿态」清空。
7. 全过程 `Ctrl+Z` 可退；姿态不进撤销栈、不落盘。

## 8. 编辑会话事务（点线面编辑的核心约束）

- 进入编辑 = 开草稿：改动只存在内存，**不落盘**（`test_edit_session.py`：草稿不落盘、按编辑前状态渲染）。
- 「完成」= `edit.commit`，整轮合成**一步**撤销；「取消」= `edit.cancel`，整轮回滚。
- 编辑态下 `layer.add` 这类命令被拒，提示先 `edit.commit`（`test_commands.py`）。
- `Ctrl+Z` 在草稿内退回最后一个点/步，不外溢。
- 非法/空操作整批回滚（`undo:'once'` 合并语义）。

## 9. 其它流程

| 流程 | 动作序 |
| --- | --- |
| 创建几何 | 对象模式 → `创建` → 类型（线/矩形/圆形/多边形/骨）+ 形状（自由/正方形）+ 圆角 + 插值点 → 画布拖框（左键拖出包围框，框内生成四点）→ `完成` / `Esc` / Enter |
| 手绘 | `手绘` → 笔刷/橡皮 + 颜色/粗细/浓度 → 画布涂抹 → `完成`（生成手绘实例）或 `清空`；侧栏自动收起 |
| 参考图 | 参考图坞 → 选图片 →「三线定标」（依次点头顶、脚底、身体中线，自动换算角色空间）→ 显隐/透明度 |
| 右键 | 画布右键 → 超级选择 / 显示·视图 / 置于顶层 / 置于底层 / 复制实例 / 镜像复制 / 删除实例；步长 + 方向键微调 |

## 10. 快捷键

| 键 | 作用 |
| --- | --- |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | 撤销 / 重做（创建逐点时先退点） |
| `Ctrl+0` | 适配视图（fit） |
| `Tab` | 对象 ↔ 编辑 |
| `1` `2` `3` | 编辑态切点 / 线 / 面 |
| `Enter` | 完成当前创建 |
| `Esc` | 逐级取消：换父骨拾取 → 绑定拾取 → 拆面 → 附加拾取 → 姿态回结构 → 编辑回对象 |
| `Delete` / `Backspace` | 删除选中 |
| `空格`（按住） | 抓手平移画布 |
| 方向键 | pop 打开时按步长微调 |

## 11. 落盘时机

- 29 条写命令即时落盘（`project:true`），没有「保存按钮才写」这回事；保存按钮只是显式 flush。
- 光标类状态（选中、模式、坞、视图、姿态）**不落盘**，重载回到默认（对象模式、fit 视图）。
- 撤销栈按「操作」为单位，批量命令可合并为一步。

## 12. draw 没有的（= 我们要加的部分）

- 时间轴 / 关键帧 / 行为块 / 播放条：完全没有，draw 是静态素材工坊。
- 摄像页 / 取景框 / 视差：没有。
- 视频导出：没有（只有 `导出全部` = 导出工程 JSON）。
- 素材编译：没有「产物」概念，工程 JSON 即全部。

## 13. 可迁移的抽象（建议，不是结论）

1. 检查器矩阵：一个 `选中类型 → 坞` 表，按 `{shapes, bones}` 比例切面板；我们的行为块参数面板应挂进同一张表。
2. 作用域三态：`all / active / bound` 是「画什么」的唯一开关，正好对应我们的「编排视图 / 当前素材 / 已绑定」。
3. 视觉降暗表：一个函数返回 dim 系数，别在各处散着写 0.34。
4. 编辑事务：草稿 → commit/cancel → 合成一步撤销；我们的「改行为参数」也应走同一形态。
5. 对称绑定：`binds: string[]` + 可选 `wts` 逐点；若我们要「一主骨」，加在契约层校验，不要改数据形态。
6. 命令即接口：58 条命令的 name/args 可以逐个映射成我们的 `DRAWLAB` 等价物，DOM 只做壳。
