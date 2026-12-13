# 文字实例与实例属性面板设计（草案）

> 范围：剪辑页里的文字实例（含字幕）与实例检查器。
> 基线：`animation-pipeline@f6ad134`；现有 `Inspector.tsx` 只做行为参数，还没有实例模板。
> 结论先行：**文字实例 = 文本框（布局盒）+ 字号（排版量），两者分开；实例检查器 = 通道公共模板 + 素材自述字段，不让素材返回任意 UI。**

---

## 1. 文字实例：框是框，字是字

### 1.1 两个量，不许互相推

| 量 | 语义 | 谁改 |
| --- | --- | --- |
| `box` | 文本框的布局矩形：`x / y / w / h` | 拖动、框手柄、对齐、自动换行 |
| `fontSize` | 字号（世界单位/屏幕单位，按 channel） | 字号输入、样式预设 |
| `lineHeight / align / padding / wrap` | 排版参数 | 文字属性组 |

**拖文本框的手柄只改 `box`，不改 `fontSize`。** 框变窄 → 文字换行/溢出；框变高 → 多行有空间；字号不变。  
要字变大，改 `fontSize`；要整体放大，先明确是“改字号”还是“镜头推近”。

### 1.2 不要把“框缩放”映射成实例 `scale`

文字实例在剪辑页**不暴露通用 `scale` 手柄**，或者把手柄语义固定成“改 box”：

- 角手柄 = 改 `box.w / box.h`，字号不动；
- 边手柄 = 改单边，字号不动；
- 想缩放字形 = 改 `fontSize`；
- 想整体变大 = 改 `fontSize` 或推镜头，不偷偷乘 `scale`。

这样和一般剪辑/设计软件的理解一致：**文本框尺寸和字体大小是两个属性**。  
如果以后确实要“整体缩放文字对象”，再单独加一个 `textScale`，不要复用 box 手柄。

### 1.3 相机缩放不是字号

镜头 `s` 变大时，画面上所有东西都会视觉变大，包括文字；那是 camera，不是 `fontSize`。  
检查器里显示字号时，要区分：

- `fontSize`：作者值；
- 屏幕实际字号：`fontSize × camera.s`（只读诊断，不给编辑）。

### 1.4 文字布局

最小字段：

```text
text      内容
box       布局矩形
fontSize  字号
lineHeight 行高（倍率或绝对值）
align     left / center / right
wrap      none / box
padding   内边距
overflow  clip / autoHeight
```

规则：

- `wrap: 'box'`：按 `box.w` 换行；`wrap: 'none'`：不换行，允许溢出。
- `overflow: 'clip'`：超出 `box.h` 裁掉；`autoHeight`：向下长高，长高后要不要回写 `box.h` 由编辑事务决定。
- 字幕建议 `align: center`、`wrap: box`、固定安全区宽度；舞台文字可以 `wrap: none`。
- 测量走 `measure(view)`：返回布局盒；文字宽度用实际字体量，等宽字才用 `0.6em` 估算。

### 1.5 两种文字 channel

| channel | 用途 | 坐标 |
| --- | --- | --- |
| `stage` + `text` | 画面内的标签/注释/代码旁文字 | 世界坐标，跟镜头缩放 |
| `overlay` + `caption` | 字幕、屏幕提示 | 屏幕坐标/安全区，不跟世界缩放 |

两者共用同一套文字布局，不共用“世界盒”假设；`caption` 不参与世界命中。

---

## 2. 实例属性面板：模板 + 字段，不返回 UI

### 2.1 三层，不要混

| 层 | 内容 | 谁负责 |
| --- | --- | --- |
| **公共模板** | 身份、生命周期、变换、通道、层 | 宿主按 channel 给，素材不许重写 |
| **素材字段** | 文字内容/字号、音频源、骨的只读列表、可添加行为 | 素材自述（`fields()` / `bones()` / `actions`） |
| **行为参数** | `appear / move / pose / audio.gain` 的 `at/dur/params` | 现有 `params.ts` 从 schema 生成 |

素材只返回**字段描述**，不返回 React 组件，也不在 `draw` 里藏检查器逻辑。否则每加一种素材，检查器就要改一次，最后又变成一堆散装面板。

### 2.2 公共模板按 channel 分

#### `stage` 实例

```text
身份：id / proto / channel / 生命周期（只读）
变换：x / y / w / h / rotation / alpha / depth / z
内容：素材字段
能力：可添加行为 / 骨列表（只读）
当前状态：t 时刻的只读快照 + “记录为行为”
```

#### `overlay` 实例（字幕、圈注、提示、开窗）

```text
身份：id / proto / channel / 生命周期（只读）
布局：anchor（目标实例/屏幕矩形）/ box / z / alpha
内容：素材字段（text / style / relation）
能力：可添加行为
当前状态：只读快照
```

#### `audio` 实例

```text
身份：id / proto / channel / 生命周期（只读）
音频：src / gain / fadeIn / fadeOut / loop
能力：可添加行为（audio.gain）
当前状态：只读快照
```

`audio` 不显示 x/y/w/h，也不显示深度；不是“把没有的字段灰掉”，是**模板里根本没有**。

### 2.3 静态属性 vs 动画属性

这是检查器最容易做错的一层。

| 类型 | 例子 | 编辑落点 |
| --- | --- | --- |
| **静态** | 文字内容、字号、音频源、字体 | 实例 spec / appear 的初值；改一次影响整个生命周期 |
| **动画** | x/y、rotation、alpha、pose 角度、gain | 在当前播放头创建/更新 behavior，不静默改 `appear` |
| **派生只读** | 当前 box、当前世界位置、屏幕字号 | 只读；提供“记录为行为”按钮 |

所以检查器里 `x/y` 不能既像静态属性又像关键帧：

- 选中实例、没有选中行为时：显示“当前状态”，只读，旁边一个“记录为行为”；
- 选中 `move` 行为时：编辑的是这条行为的 `to`；
- 选中 `appear` 时：编辑的是出生初值；
- 文字内容/字号：直接改实例静态字段，不生成行为。

### 2.4 复杂实例：骨与 pose 通道

无骨实例走公共 `transform + fields`；有骨实例不把骨结构塞进公共模板，而是多一个“能力”组：

```text
能力
├─ 骨（只读）：head / neck / arm.L / arm.R ...
├─ pose 通道：pose:head / pose:arm.L ...
└─ 可添加行为：appear / move / pose:<骨> / emphasize ...
```

- 剪辑页只读骨列表和通道；加骨/删骨/换父/绑定/权重留在绘画台。
- 角度编辑不直接写实例状态，写 `pose:<骨>` 行为；检查器显示当前角度是只读。
- 骨多时分组/搜索；不要把所有骨的角度控件一次性铺满侧栏。

### 2.5 字段描述的数据形状

```ts
type InspectorChannel = 'stage' | 'overlay' | 'audio';

interface InspectorTemplate {
  channel: InspectorChannel;
  groups: InspectorGroup[];       // 只放素材自述组；公共组由宿主拼
}

interface InspectorGroup {
  id: string;
  label: string;
  fields: InspectorField[];
}

interface InspectorField {
  key: string;                    // spec/content 的键
  label: string;
  control: 'number' | 'text' | 'textarea' | 'select' | 'color'
         | 'toggle' | 'media' | 'boneAngle' | 'anchor';
  valuePath: 'spec' | 'content' | 'state';
  unit?: 'px' | 'deg' | '%' | 's';
  min?: number;
  max?: number;
  step?: number;
  options?: readonly string[];
  readOnly?: boolean;
  animated?: boolean;             // true = 编辑时落 behavior，不落 spec
  visibleWhen?: { key: string; equals: unknown };
}
```

宿主只认 `control` 这一组固定控件；素材新增字段只加描述，不加 UI 代码。

**命名提醒**：口语可以说“槽位”，代码里不要叫 `slot`。draw 的 `slot` 是已废弃的图层分区标签，同名会让下一个读代码的人先想错；用 `field` / `channel` / `group`。

### 2.6 检查器的三种选中态

```text
什么都没选 → 空态
选中实例 → 实例模板：身份 / 变换 / 内容 / 能力 / 当前状态
选中行为 → 行为模板：at / dur / params（现有 params.ts）
```

不要做成“实例面板里嵌所有行为参数”；行为参数只在选中行为时出现。实例面板只列行为块摘要，点一块再展开。

---

## 3. 文字实例的检查器长什么样

```text
cap-01 · caption
[身份]  overlay / 生命周期 3.0–6.4
[布局]  anchor: 底部安全区 / x 0 / y 620 / w 1280 / h 80 / z 10
[文字]  内容 [a 也变了] / 字号 26 / 行高 1.2 / 居中 / 换行 box
[能力]  可添加 appear / vanish / type
[状态]  当前可见 / 当前屏幕字号 26（只读）
```

舞台文字：

```text
label-3 · text
[身份]  stage / 生命周期 0–12
[变换]  x / y / w / h / rotation / alpha / depth / z
[文字]  内容 / 字号 / 行高 / 对齐 / 换行
[能力]  可添加 appear / move / morph / type
[状态]  当前 box（只读） / 记录为 move
```

关键：**框的 w/h 和字号在同一面板，但是两组字段；改框不改字号。**

---

## 4. 与现有代码的接口

### 4.1 素材侧新增只读方法

```ts
interface Material {
  // 现有
  draw(raster, view): void;
  measure?(view): Box;
  actions: readonly ActionSpec[];

  // 新增：检查器自述
  inspect?(view): InspectorTemplate;
  bones?(view): readonly BoneInfo[];        // 只读；没有骨返回 []
  poseChannels?(view): readonly PoseChannel[]; // pose:<骨> 的可编辑通道
}
```

- `inspect` 只返回字段描述，不返回 DOM/React。
- `bones` / `poseChannels` 只读；结构编辑在绘画台。
- `actions` 继续是能力表；检查器“可添加行为”读它。

### 4.2 宿主侧

- `Inspector.tsx` 增加实例模板分支，复用现有 `Field` / `NumberInput` / `TextInput` / `EnumSelect`。
- `params.ts` 继续只负责行为参数；新增 `instanceFields.ts` 把 `InspectorTemplate` 映射成控件。
- 文字实例的 `measure` 走同一个 `box`，不把字号乘进 box。

### 4.3 验收

1. 拖文字框手柄：`box.w/h` 变，`fontSize` 不变，文字换行/溢出符合 `wrap/overflow`。
2. 改字号：`fontSize` 变，`box` 不变；文字重新排版。
3. 镜头推近：屏幕字号变大，但检查器 `fontSize` 不变。
4. 有骨实例：检查器只读骨列表；加 `pose:head` 行为能改角度；不出现加骨/删骨/换父/绑定。
5. 选中实例/选中行为：两种面板不混；实例面板的 x/y 不会静默写 `appear`。
6. 无骨实例：只有公共变换 + 素材字段；没有骨组。

---

## 5. 待拍板

1. **文字框手柄是否完全隐藏 `scale`**：建议隐藏；字号只能从字号字段改。
2. **`overflow: autoHeight` 是否回写 `box.h`**：建议编辑时回写、播放时只读，避免同一次拖动产生两个时间源。
3. **字幕 channel 叫 `caption` 还是 `overlay` 子类型**：建议 `overlay` + `proto: caption`，不新开顶层 channel。
4. **检查器字段描述放哪里**：`code` 素材放 `code.js` 的 `inspect()`；`fig` 素材由引擎生成；不写进 `proto.json` 的第二份默认值。
5. **骨多时怎么显示**：先分组 + 搜索，不做“一骨一行”全铺。
