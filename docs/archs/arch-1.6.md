# arch-1.6 · 几何实例：绘画台产物的最小模型

> 状态：**定稿**（2026-12-11）。上一版空着等读代码，现在改为先定语义——B1 需要它，而"读完 `apps/paint/src` 再写"会把排期卡死在这个文件上。
> 承 arch-1.5 C4（能力表由结构派生）、arch-1.7 D3 / D5。

---

## H1 · 四个问题的答案

**1. 一根骨的可变参数是角度，不是矩阵。**

`pose(bone, deg)` 之所以能是一个**动作**（能被面板列出来、能被人手控、能被 op 写进文件），前提就是它只有一个标量。矩阵不能。

矩阵是解释器的内部表示——由骨链累积算出来，不进契约、不进文件、不出现在面板上。**契约只暴露人能说出口的量**：这一根骨转多少度。

**2. 部件与格不是同一个东西。**

| | 是什么 | id 长什么样 |
|---|---|---|
| 部件（part） | 长在某根骨上的一个几何形 | `A:left:1` |
| 格（cell） | 按表结构派生出来的一组部件 | `A:grid:2:3` |

规则：冒号分层，父在前；最后一段是序号或键。派生出来的格仍然遵守同一条规则（C5：id 层级规则统一）。

**3. 权重不参与，也不进 schema。**

一个月内的几何实例是**刚体挂在骨上**：每个部件跟着它那根骨做一次刚体变换，不做蒙皮变形。

所以 `measure` 就是"所有部件变换后的包围盒并集"——一个纯的、便宜的、稳定的算法。权重一旦进来，盒子要算变形后的顶点，`measure` 的成本与可调试性都会掉一档，而教学片用的东西（卡、字、箭头、表格、人物姿态）没有一个需要弯曲。

注意口径：**这不是"暂不支持"**。D1 说没有就进不了片子、不存在降级兼容，所以 `weight` 字段根本不出现。将来要蒙皮，那是加一种新的原型引擎（`engine: 'skin'`），不是给现有字段补语义。

**4. 一份 `.fig` 工程可以产出多个原型，但共享同一套骨架。**

同一张人物做三种配色、三种体型默认值——高频需求，且它们必然是同一副骨架。反之"不同骨架"就是不同工程。

于是 `prototypes/<name>/proto.json` 里的 `spec` 是**这一份原型的默认值**，骨架数据在工程里只存一份。

---

## H2 · 形状

```ts
// proto.json（engine: 'fig'）
interface FigProto {
  kind: string;                 // 'card' | 'person' | 'arrow' …
  unit?: number;                // 基本单位（draw 的 unit: 头高），缺省 1
  bones: Bone[];                // 根在前，父必须已出现
  parts: Part[];                // 绘制顺序 = 数组顺序
  sockets?: Socket[];           // 命名挂点：道具 / 特效 / 其它实例挂上来
}

interface Bone {
  id: string;                   // 'root' | 'left' | 'left:fore'
  parent: string | null;
  at: [number, number];         // 静息位置（父骨局部坐标）
  angle: number;                // 静息角度，单位：度
  len: number;
  limit?: [number, number];     // 可选角度限制（度），照抄 draw 的做法
}

interface Part {
  id: string;
  bone: string;                 // 挂在哪根骨上
  box: Box;                     // 骨局部坐标
  shape: ShapeSpec;             // 矩形 / 圆 / 折线 / 文本（arch-0 A11 的 shape 型）
}

interface Socket {
  id: string;                   // 'handR' | 'head' …
  bone: string;
  at: [number, number];         // 骨局部坐标
  rot?: number;
  world?: boolean;              // true = 只跟位置不跟旋转（杯子保持竖直）
}
```

**`sockets` 是从 draw 抄来的第三个概念（R2）**：骨只描述运动，part 描述长相，socket 描述"东西挂在哪"。缺了它，第一件要挂的东西（一张卡挂在人物手上、一条箭头指向某个点）就会各写一处魔数偏移。它也不进动作表——挂点是数据，不是能力。

**派生能力**（C4）：每根骨长出一条 `pose(<boneId>, deg)`，`writes = ['structure']`。作者不许手写这张表，手写就漂。

**盒子**：所有 part 经骨链变换后的包围盒并集。骨链变换在这里是纯数学（A5 允许），不读环境。

---

## H3 · `card` 的 spec 键表（B1 直接要用）

```ts
interface CardSpec {
  w: number; h: number;
  r?: number;                     // 圆角
  fill?: string; stroke?: string; lineWidth?: number;
  text?: string; fontSize?: number; align?: 'left' | 'center' | 'right';
}
```

**注意：位置不在 spec 里。** `x / y` 属于 `position` 属性组，由 `appear` 的初值给出（B8 推论 4：静态构图也是一条行为）。

这条不是洁癖，它挡住一种常见的脏：如果 `spec` 里有 `x`，那么"挪一下这张卡"就有了两条路——改 spec、或加一条 `move`，两条路会打架，而且 undo 只认得其中一条。

`card` 是 `engine: 'fig'`，骨架只有一根 `root`，无角度——所以它的能力表里不该出现任何 `pose`。这是 C7 判据（结构固定靠姿态 → 绘画台；固定且只有一根骨 → 其实就是 fig 的最简形态）的一个自然结果。

---

## H4 · 与绘画台的边界

| 层 | 谁管 | 产物 |
|---|---|---|
| 绘画台（`apps/paint`） | 人画、人摆骨 | `.fig` 工程 |
| 编译（`tools/compile.mjs`） | 把 `.fig` 转成 `proto.json` | `prototypes/<name>/proto.json` |
| 解释器（runtime） | 读 `proto.json` → 骨链变换 → 调 `draw` | 像素 |

**绘画台不参与 runtime**，runtime 也不认识 `.fig`。中间只有一份 `proto.json` 是契约。这条和 E4"编译 = 把 fetch 变内联"是同一件事的两面：绘画台是**离线的**，产物是数据。

一个月内 `.fig` 的编译器可以只支持"矩形 + 文本 + 一根 root 骨"——因为 B1 只需要 `card`。骨架型原型等到第二部片子再说，但它现在就有 `proto.json` 的形状可落。
