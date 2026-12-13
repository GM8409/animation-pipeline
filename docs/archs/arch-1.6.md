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

于是 `prototypes/<name>/proto.json` 里那份默认值是**这一份原型自己的**，骨架数据在工程里只存一份。

口径补丁（2026-12-11）：`spec` 这个字段只对**参数化原型**（`card` / `code`）有意义——那是"构造参数 + 默认值"。`fig` 没有 `spec`，它的参数面就是骨与 part 的静息数据（`bones` / `parts`）。这两句原先混在一起，会让人以为 fig 也要写 `spec`。

---

## H2 · 形状

> **口径变更（2026-12-11 · B8a，旧值留档；2026-12-12 更正坐标口径）**
>
> 旧：`Bone { at: [dx,dy]（父骨局部）, angle }`；`bones` 至少 1 根；`Part.bone` 必填；H2.2 第 1 条写"一个实例一根主骨"。
>
> 废的理由：这三条一起把"骨"写成了**素材的私产**——无骨原型在契约层就被拒（`min(1)`），部件必挂骨，实例没有任何"绑不绑"的选择。draw 的事实是反的：`skeleton.bones` 可以与几何平级存在、可为空；`shape.binds` 是**实例**的字段、可为 null。
>
> **更正（2026-12-12）**：B8a 原文还写了"骨的位置是静息绝对坐标，所以 reparent 只改层级、不动任何子骨的数值"。这句读错了 draw：`lib/rig.js` 的 `solve` 是 `x: px + b.x*cs - b.y*sn`（b.x 是父局部偏移），`rig/bone.js` 的 `reparentBone` 换父时也重算这一根骨的局部偏移；`test_rig.js` 的 `edit2`（父角 90°、子 `x:1`、拖到世界 (0,3) 断言 `len===2`）只有"局部偏移"才成立。照绝对坐标算会把区间差再转一次父角，父角非 0 时子骨被多转——`todo-8` 同一句一并改。
>
> 新：见下方 `FigProto`。`x/y` 是**父局部偏移**（原型单位；根骨的父是世界原点，故根骨的 x/y 即世界坐标）、`ang` 相对父；`bones` 可为空；`part.bone` 可选（缺省＝部件按实例局部画，等同 draw 的 `binds:null`）；`part.bone` 的语义收窄为"该部件全部顶点权重 1、绑这一根骨"，是 `wts` 的退化形式，**不是从属关系**。权重不进 schema（H1-3）。
>
> **再更正（2026-12-12）· 绑定不落实例。** 上一版这句写的是"实例侧的 `binds` 与权重在 B8b/B8e 落 `InstanceView`，不进 `proto.json`"，`arch-1.6:53` 的序号指的就是它——作废。现在的口径：**绑定是素材事实**，`Part.bone` 就是 draw 的 `shape.binds`；`InstanceView` 没有 `binds` 字段，clip 的 `appear.params` 也不再出现骨名。判据是职责线（用户第 4 次强调）：画素材的人从画实例到出素材，完全不知道视频剪辑存在；剪辑侧只从工程拿素材、按素材给出的 `pose:<骨>` 接口编排。**剪辑时若还要动骨架结构，说明前置素材没装好。** 绑 / 解绑因此是 `figEdit({k:'bone'})` 的一次原型编辑（几何保持不动）。

```ts
// proto.json（engine: 'fig'）
interface FigProto {
  kind: string;                 // 'card' | 'person' | 'arrow' …
  unit?: number;                // 基本单位（draw 的 unit: 头高），缺省 1
  bones: Bone[];                // 可为空；根在前，父必须已出现
  parts: Part[];                // 绘制顺序 = 数组顺序
  sockets?: Socket[];           // 命名挂点：别的实例的根挂上来（变换父级，见 H2.1）
}

interface Bone {
  id: string;                   // 'root' | 'left' | 'left:fore'
  parent: string | null;
  x: number;                    // 静息位置：相对父骨的偏移（原型单位；根骨 = 世界坐标，draw 同名）
  y: number;
  ang: number;                  // 静息角度，单位：度，**相对父骨**
  len: number;
  limit?: [number, number];     // 可选角度限制（度），照抄 draw 的做法
  name?: string;                // 骨名（给人看）；2026-12-12 补，抄 draw 的 `boneNameInp` / `setBoneMeta('name')`
}

interface Part {
  id: string;
  bone?: string;                // 可空（无骨原型）；给了就必须存在。语义＝全点权重 1 绑这一根
  box: Box;                     // 骨局部坐标：画法放在哪、多大（按 paint.type 分权威，见 H2.2）
  paint: Paint;                 // 画法：三种型，对应 arch-0 A11 的 shape / text / media
}

// 画法三型：共同点只有一件事——能在骨局部给出一块几何。
// 旧的 Part.shape 只能装第一型，第二、三型无处可落，骨绑不上任何真素材。
type Paint = ShapePaint | TextPaint | MediaPaint;

interface ShapePaint {
  type: 'shape';
  path?: string;                // SVG path d，坐标即骨局部；给了 path 时 box 是它的派生包围盒
  radius?: number;              // 圆角；只对 box 那个矩形生效，与 path 互斥
  fill?: string; stroke?: string; lineWidth?: number;
}

interface TextPaint {
  type: 'text';
  text: string; fontSize: number; align?: 'left' | 'center' | 'right';
  fill?: string;
}

interface MediaPaint {
  type: 'media';
  src: string;                  // media/…，相对工程根（E12.4 的产物规则同一套）
  anchor?: [number, number];    // 骨局部锚点，缺省取 box 左上
  fit?: 'box' | 'intrinsic';    // 'box'（缺省）按 box 拉伸；'intrinsic' 保持原比例内切
  frames?: { count: number; cols: number; from?: number };  // 帧序列；静帧不写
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

### H2.1 绑定与挂接（两件事，不共用一个词）

draw 的实现在 `apps/paint/src` 里是三层（`rig/pose.js` §"点权重"注释原文）：

```
shape.binds     关系：这个实例能受哪几根骨影响（空 = 不受任何骨影响）
bone.wtR        范围：范围归点用的半径（0 = 不参与范围归点）
shape.wts[i]    结果：[{ bone, w }]，已归一；null = 无权重（点静止）
```

关系是**对称多对多**（`binding.js` 头两行："不引入谁绑谁的从属语义"），权重是**点级**的（`doc/normalize.js:200` 归一化到 1），变形是**每点加权**（`pose.js:101`：`p' = Σ wᵢ · rigidAt(p, restᵢ, nowᵢ)`）。所以 draw 里**没有 skin 这个对象**——那是旧 `kind:'skin'` 实例类型的名字，已在 `doc/normalize.js:15` 降级成 `geo`。

我们取其中两层，并把两件事分开命名：

| 关系 | 形状 | 作用范围 | 会不会改像素 |
|---|---|---|---|
| **形变 / 绑定** | `Part.bone`（基准帧）→ `Bone.id`；`Part.binds`（能受哪些骨影响）；`Part.wts`（逐点权重） | 同一实例内部 | 会，唯一的入口 |
| **挂接** | 实例根 → 另一个实例的 `Socket` | 跨实例，1 : N | 不会，只给坐标系 |

`Part.bone` 是**坐标基准帧**（点集 / box 写在这根骨的静息局部坐标里）；`Part.binds` 是 draw 的 `shape.binds`（对称多对多，不引入从属语义）；`Bone.wtR` 是范围归点半径；`Part.wts[i] = [{bone, w}]` 是点级结果（归一）。

**多骨绑定（2026-12-13 用户拍板）。** `binds` 放开的组合只有**同一条骨链**（选中的骨两两互为祖先/后代）；分属两支的兄弟子骨混进来整批拒绝并说明原因（`runtime/interpreters/fig-bind.ts` 的 `chainOrderOf`）。一个实例仍只有一个基准帧：已绑的骨在链里就沿用它，没绑才按链首落位。权重照 draw 的 `bindShape`（`rig/weights.js:44`）：首次绑定铺全刚体基线（逐点 1/N），**已有 `wts` 只追加 `binds`、一个权重数都不动**——所以一次绑 N 节骨，逐点权重仍只落在锚骨上（1.0），其余骨等笔刷写入，这是 draw 的落盘结果，不是漏写。

**对象态骨树变换（2026-12-13）。** 对象态只选骨（`parts` 为空）时，画布给骨树 OBB：8 个方柄 + 顶边外伸旋转柄，尺寸/位置照 draw 的 `rigBounds` / `rigBoxWorld`。拖动语义照 draw 实测与 `bakeRigSimilarity`：**动的是整棵选中骨树**——平移由世界相似变换换回各自父局部（只改 `x/y`），旋转改根骨 `ang`、缩放改 `len` 与 `wtR`；子骨相对字段不动，因此已绑定部件的数据一个数不改、只随骨帧变形。编辑入口是 `figEdit({k:'rig', bones, sim})` → `runtime/interpreters/fig-rig.ts`，一次抬手一次落盘，撤销一次全回。有部件选中时不出骨树柄（draw 的 `rigHandleAt`：实例选择优先）。

**骨永远只作用于自己那个实例的几何。** 骨在原型、姿态在个体，所以每根骨的变换只对本实例的 parts 生效；"一根骨绑两个实例"这件事不存在，也不需要存在。

**挂接不是"骨绑实例"。** 一张卡拿在手上 = 卡实例的根变换 = 手骨的世界变换 × 常量偏移。手骨没有子节点被写进卡的数据里，它只是提供了一个被读取的坐标系。这条关系不属于 `proto.json`（它随实例走，不随原型走），落在 `relation` 属性组，B8 实现；B1 只需要 socket 这个字段存在。

一条可比的事实：draw 自己没做这件事。它的用法是 `R.draw(ctx, env, 'human', { props:[{ socket:'handR', draw:fn }] })`——**挂在 socket 上的是绘制回调，不是实例**，没有 id、没有盒子、不进账本、不可选中。我们要求道具能被指、能被编排（arch-1 A2 的四条门槛），所以它必须是实例，于是多出"实例根挂 socket"这条能力。这是**我们比参照多走的一步**，不是抄它的。

**权重：已进 schema（2026-12-13 更新）。** 旧的"不进 schema、导入期拒 multi"口径作废：`Part.binds` / `Part.wts` 已落 `contract/schema/fig.ts`，`assertFig` 校验 `wts` 与 `points` 同长、权重骨 ∈ `binds`、每点权重和为 1；多骨点由 `fig-skin.ts` 逐点混合（draw 的 `softDeformer` 同一条），不再是导入期拒收项。

**骨架多选的共同能力（2026-12-13）。** 编辑 · 骨架里选中多根骨时，选中坞给 draw 的 `selBoneTools`：影响半径多值输入（一次 `wtRAll` 写全部选中骨）、半径内点数（`rangeCountOfMany` 按 `part:index` 去重）、应用（`rangePatchesAllOf` 逐骨在已套上一笔补丁的原型上算，最终仍是一次 `weightsAll` / 一次撤销）、显示缓冲区（按选中骨各画一圈）。只改 `wts / binds`，点集与盒不动；只有显式点集且有绑定目标的骨才开放半径。与 draw 的差别只在草稿制：这批写入落在编辑草稿里，点「完成」才写盘。

**对象态删除选择集（2026-12-13）。** 照 draw 的 `selection.delete`：部件直接删，骨按整棵子树删（`deleteBoneTrees`），被删骨上的 `bone / binds / wts / wtR` 一并摘掉，部件几何保留。整批走一条 `figEdit({k:'selectionDelete', parts, bones})`，一次撤销；对象态 `Delete / Backspace` 与选中坞按钮同源。编辑 · 骨架里的单骨删除仍是有子骨即拒的 `deleteBoneOf`，两条语义不混。

### H2.2 四条校验（不是约定，是 superRefine）

以下四条在 B0 只是注释或没写，B1 落进 schema。理由统一：这些数据一旦合法，B4 的骨链变换与 B5 的编译会拿到无法解释的输入。

1. **单根**：`bones` 里若有骨，有且只有一根 `parent: null`，且必须是 `bones[0]`；`bones` 为空是合法的（无骨原型）。（2026-12-11：原文是"一个实例一根主骨"，那句把"实例"与"骨"绑死了；2026-12-12 再更正：**部件挂不挂骨由 `part.bone` 决定，实例侧没有 `binds`**，见 H2"再更正"块。）
2. **父先出现**：`parent` 指向的骨必须排在它前面（H2 注释里写了顺序，但没落到校验）。
3. **`part.bone` 若给出必须存在**：指向本原型 `bones` 里的 id；为空 = 该部件不吃骨变换。（2026-12-11：原文是"必须存在"。）
4. **`socket.bone` 必须存在**，且 `bone`/`part`/`socket` 的 id 各自唯一。

**`box` 与几何谁说了算，按画法分支**：`shape` 有 `points` 时**点集是几何权威**，`box` 必须是这组点的包围盒（`assertFig` 校验，不允许两个尺寸来源）；没有 `points` 的紧凑矩形允许 `box + radius`，渲染前由 `fig-shape.ts` 展开成点（仍然只走 mesh 一条路）；`path` 坐标即骨局部，`box` 是派生包围盒；`media` 由 `box` 定位与缩放（`fit` 决定是否保持比例）；`text` 由 `box` 定排版区。一刀切会错在 `path` 和 `media` 上——它们没有可索引的点。

---

## H3 · `card` 是 fig 的最简形态（B1 直接要用）

`card` 没有自己的 spec 表。它的字段落在 `paint` 里：

| 原来的 CardSpec | 现在落点 |
|---|---|
| `w / h` | `part.box`（**`points` 存在时它是派生包围盒，不是第二尺寸来源**） |
| `points / faces / wires` | 几何实例的点集与面（可带洞）、不闭合线；`box` 由点集派生 |
| `r` | 创建/编辑期把圆角点写进 `points`；没有 `points` 的紧凑矩形仍可写 `radius`（渲染前展开） |
| `fill / stroke / lineWidth` | `paint` 的同名键 |
| `text / fontSize / align` | `paint: { type:'text', text, fontSize, align }` |

**注意：位置不在 paint 里。** `x / y` 属于 `position` 属性组，由 `appear` 的初值给出（B8 推论 4：静态构图也是一条行为）。

**姿态也不在 paint 里，更不在 `spec` 里。** 它属于 `structure` 属性组，运行时从 `InstanceView.structure` 读（`{ 骨id: 增量度 }`）。两个理由：`spec` 是"它是什么"（随实例固化），姿态是"它现在什么样"（逐帧改）；混一个通道后，D8 的浅合并与 D7 的 `writes` 冲突检测都失效。

这条不是洁癖，它挡住一种常见的脏：如果 `paint` 或 `box` 里能写世界坐标 `x / y`，那么"挪一下这张卡"就有了两条路——改原型、或加一条 `move`，两条路会打架，而且 undo 只认得其中一条。**位置只有一条来源：`appear`。**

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

---

## H5 · 程序化原型：`engine: 'code'`

除了"参数表 + 解释器"的 `fig`，还有一类原型是**写在工程里的代码**：作者/AI 直接写画法，不再有 `.fig` 这个中间物。它对应 `proto.json` 的 `engine: 'code'` + `file: 'code.js'`（E13 早已留了这两个字段）。

**代码在工程里，引擎在 runtime。** 这看上去和 I4-1"加原型不改代码"冲突，其实没有：`runtime/interpreters/code.ts` 是**唯一的引擎**，写完一次；每个程序化组件是 `prototypes/<name>/code.js`——加组件仍然是加一个目录。工程因此**自洽**：拷走整个工程目录，在别的机器上照样能跑。

### 导出形状（唯一合法形状）

```js
// projects/<p>/prototypes/spark/code.js —— 纯 ESM，不许 import 任何东西
export default {
  spec: { arms: 5, len: 40 },              // 默认值，实例覆盖是浅合并（D8）
  draw(ctx, box, spec) {},                 // 必须有：只画，不 measure；**不收 t**（见下）
  measure(box, spec) { return box; },      // 可选：缺省就是 box
  actions: [                               // 能力表：实例能被怎么控制
    { name: 'pulse', params: { amp: 1 }, writes: ['shape'] },
  ],
};
```

- **参数默认值只有一处：`code.js` 里的 `spec`。** `proto.json` 的 `spec` 对 `engine:'code'` 必须是空对象（schema 层 strict 拒）。理由和"尺寸只认 `part.box`"一样：同一个量两个来源，分不清谁赢的时候两份一定漂。（口径变更见 change.log #012）
- **`draw` 不收 `t`。** 给了 `t`，素材就能自己随时间变形，而那条通道不对应任何属性组——`writes` 判不到、`measure` 与 `box` 也对不上。随时间变的东西一律走行为：`pose:<骨>` 写 `structure`、`move` 写 `position`。（口径变更见 change.log #012）
- **`content` 通道目前只有 `fig` 解释器读**（B2 记录）。`type` 写 `content`、`fig` 的 text 部件用 `view.content.text` 覆盖原型文案；`code` 的 `draw(ctx, box, spec)` 还拿不到 `content`，所以对程序化原型发 `type` 只会进账本与 `callHash`，画面上不变。这不是漏，是签名还没扩：等 B5 真出现"代码组件要显示文字"，再把第四参加上，那时一并改 H5 的导出形状与 `code.ts` 的调用点。
- `actions` 是能力表，**加载时全量校验**（B11）：名字不重复、不许占用通用动词名、`writes` 必须是已知属性组、`params` 只能是纯数据。校验不过的原型不许进工程，不许"先跑起来再说"。
- `draw` 里不许出现 `Date.now` / `Math.random` / `document`——用与 `runtime/` 同一套环境门禁规则**扫工程代码**（arch-6 ④ 的规则表照搬）。
- 两句都是硬要求，因为它们是 `callHash` 成立的前提（D10）。

### 加载与内联是同一个文件

dev 用动态 `import()` 直接加载工程里的 `code.js`；编译期把它**内联进** `film.js`。**不许出现"dev 版实现"和"产物版实现"两份**——那是第二条渲染路径，也是最贵的一种漂（arch-6 ⑤ 查的就是这个）。

### 确定性的边界，说清楚

代码是作者写的，我们不保证它内在确定。我们保证的是：**同一份代码 + 同一个 t，得到同一个 `callHash`**。跨机比较要求工程目录整体拷走（`code.js` 跟着走），这正是"工程自洽"的意义。

**任意代码 = 本机执行。** 不做沙箱：工程里的 `code.js` 等价于装一个本地 npm 包，用户是自己。所以 `--fs-root` 不是安全边界，只是"别让我手滑打开整个磁盘"（arch-5 I9）。

### 注册：登记表 + 一致性检查

原型登记在 `project.json.prototypes`（数组，顺序即面板顺序）。加载时按表读；同时扫 `prototypes/*/`，**"未登记"与"登记但不存在"都报错**（arch-2 E13 第 4 条）。没有"扫到就自动注册"。

刷新即见——`GET /scene` 每次都从磁盘读，后端不缓存（A8）。**不做 watch**：一个月内"改完按 F5"够用，watch 会把"文件是权威"悄悄变成"进程里有一份镜像"。

### 两个区看到的不一样

| 区 | 看到什么 |
|---|---|
| 绘画区（原型面板） | 全部登记的原型，可实例化、可改默认值 |
| 摄像区 | **什么都不看到**：只有视口与输出 |

摄像区一旦列出素材，就等于把第三个编辑面塞进取景侧，arch-4 的"两块隔离"当场破。所以"注册后在哪可见"的答案不是"两边都可见"，是**注册是工程级的一件事，可见性由区域职责决定**。

### 与 `host` 的区别

`engine: 'host'` 是"别人算好，我们贴上去"（A13 的在线 3D 层），它不由我们调 `draw`。`engine: 'code'` 是"我们调它的 `draw`"，在 2D 画布内，属我们自己算的那一侧。两者不是同一层的东西，别合并。
