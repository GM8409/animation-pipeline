// B1 · fig 解释器：proto.json → 骨链变换 → 部件绘制 / 盒子 / 派生能力
//
// 引擎私有区（tools/check-layers.mjs 守着）：Bone / Part / Paint 只出现在这里与
// contract/schema/fig.ts。渲染器要的是盒子与像素，不是骨——这条边界让"骨架语义错了"
// 只值得改这一个文件加一份样例，而不是重写变换链。
//
// 纯函数：不读时钟、不读随机、不碰 DOM（Raster 是 contract 里的最小画布面）。
import type { Box, Material, Raster, World } from '../../contract/types.ts';
import round4 from '../round.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { FigSpecSchema } from '../../contract/schema/fig.ts';
import { PoseParamsSchema } from '../../contract/schema/verbs.ts';
import { isLayerEdit, layerEditOf, orderedPartsOf } from './layers.ts';
import type { LayerEdit } from './layers.ts';

// 骨链解算（DEG / Pose / Frame / framesOf / 取帧）在 fig-frames.ts：与"部件怎么画"分开读。
import { DEG, framesOf, frameOfPart, pivotOf } from './fig-frames.ts';
import { skinFramesOf, skinMeshOf } from './fig-skin.ts';
import { paintFramePart } from './fig-paint.ts';
import { addChainOf, addRootOf, bindPartOf, deleteBoneOf, dragTipOf, reparentAllOf, reparentOf, setAttrsOf } from './fig-struct.ts';
import { bindChainOf } from './fig-bind.ts';
import { rigTransformOf } from './fig-rig.ts';
import type { RigSim } from './fig-rig.ts';
// 部件的"形"（量盒 / 改盒 / 圆角）在 fig-part.ts：对象态能改的就是这两样。
import { editPartOf, partBoxesOf } from './fig-part.ts';
import type { PartEdit } from './fig-part.ts';
import type { Frame, Pose } from './fig-frames.ts';

/**
 * 盒子 = 所有部件经骨链变换后的包围盒并集（H1-3 的 measure：刚体挂骨，不做蒙皮）。
 * 旋转后的部件取四角的外接轴对齐盒，不是原来的宽高。
 */
export function measureFig(proto: FigProto, pose: Pose): Box {
  const boxes = figPartBoxes(proto, pose);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const { box } of boxes) {
    x0 = Math.min(x0, box.x);
    y0 = Math.min(y0, box.y);
    x1 = Math.max(x1, box.x + box.w);
    y1 = Math.max(y1, box.y + box.h);
  }
  // 空白素材（0 部件）量出 0×0：它是"新建素材"的合法起点，画布空着，但不该让量盒抛错。
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: round4(x0), y: round4(y0), w: round4(x1 - x0), h: round4(y1 - y0) };
}

/**
 * 每个部件的世界包围盒（B8h，对象态"点中哪一块"与选中框用）。
 *
 * 与 `measureFig` 同一套帧解算，只是不取并集——两处各算一遍等于两条几何链，
 * 画面上选中的框和量出来的盒子迟早会对不上。
 */
export function figPartBoxes(
  proto: FigProto,
  pose: Pose,
): readonly { readonly id: string; readonly box: Box }[] {
  return partBoxesOf(proto, pose);
}

/**
 * 骨链的可见几何：每根骨从关节（父链变换后的 `at`）沿自身朝向画 `len` 长。
 *
 * 坐标是**相对实例原点**的世界量（不含实例的 `at`），取景与缩放交给画布层。
 * `len` 到这一版才第一次有消费者——在那之前 schema 允许写、没有任何人读，
 * 于是"骨有多长"在画布上是不可见的（B7c 之前骨架态画布全空就是这个原因）。
 *
 * 零长的骨返回两端相同的线段：画布层据此画成关节圆点，不当作"没这根骨"。
 */
export function figSticks(
  proto: FigProto,
  pose: Pose,
): readonly { readonly id: string; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }[] {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);

  return proto.bones.map((bone) => {
    const frame = frames.get(bone.id);
    if (frame === undefined) throw new Error(`骨 "${bone.id}" 没有变换：framesOf 应该覆盖全部骨`);
    const rad = frame.ang * DEG;
    const reach = bone.len * unit;
    return {
      id: bone.id,
      x1: frame.x,
      y1: frame.y,
      x2: frame.x + reach * Math.cos(rad),
      y2: frame.y + reach * Math.sin(rad),
    };
  });
}

/**
 * 骨架树：按根到叶返回 `{id, parent, depth, len, ang, name, wtR}`。
 *
 * 只给字符串与数字，不给 `Bone`：侧栏要画的是"谁是谁的子"，坞里要改的是 `len` / 静息 `ang` /
 * `name` / 范围归点半径这几个数。顺序沿用 `bones` 的书写顺序（schema 已保证父在子前），缩进由 `depth` 决定。
 */
export function figTree(proto: FigProto): readonly {
  readonly id: string;
  readonly parent: string | null;
  readonly depth: number;
  readonly len: number;
  readonly ang: number;
  readonly name: string | null;
  readonly wtR: number;
}[] {
  const depth = new Map<string, number>();
  return proto.bones.map((bone) => {
    const level = bone.parent === null ? 0 : (depth.get(bone.parent) ?? 0) + 1;
    depth.set(bone.id, level);
    // `len` / `ang` 是原型里的原值（不含 unit 、不含姿态）：坞里给人改的就是这两个数。
    return { id: bone.id, parent: bone.parent, depth: level, len: bone.len, ang: bone.ang, name: bone.name ?? null, wtR: bone.wtR ?? 0 };
  });
}

/**
 * 部件的绑定表：`{id, bone}`，`bone` 空 = 没绑（按实例局部画）。
 *
 * 给宿主用的中立形态：绑定入口（draw 的对象态）要列出"这个素材里有哪些部件、各挂哪根骨"，
 * 但它不许拿到 `Part`（引擎私有类型，check-layers 守着）。
 */
export function figPartBinds(proto: FigProto): readonly { readonly id: string; readonly bone: string | null }[] {
  return proto.parts.map((part) => ({ id: part.id, bone: part.bone ?? null }));
}

/** 改骨长 / 加子骨 / 换父骨 / 拖末端：四条都是"结构"，落 proto.json，不落 clip。 */export type BoneEdit =
  | { readonly k: 'len'; readonly bone: string; readonly len: number }
  | { readonly k: 'add'; readonly parent: string; readonly len?: number }
  /**
   * 一次建一整条骨链（draw `createBoneChain`）：点是**原型局部**折点，首点起点、
   * 后续每段成为上一段的子骨；整条链一次校验、一次落盘，避免写一半。
   */
  | { readonly k: 'chain'; readonly points: readonly (readonly [number, number])[] }
  | { readonly k: 'parent'; readonly bone: string; readonly parent: string | null }
  /**
   * 拖末端（B8d3，draw 的 `test_drag_bone_end_changes_length_and_undo`）：
   * `worldAng` 是**画布上看到的**世界角（含当前姿态），`pose` 是此刻该实例的姿态增量——
   * 结构存的是静息角，所以这里把姿态那一段减掉再落盘，免得"带着 pose 拖一次，静息角就被写歪"。
   */
  | { readonly k: 'end'; readonly bone: string; readonly worldAng: number; readonly len: number; readonly pose?: Pose }
  /**
   * 删骨（B8d4，draw 的 `deleteBone`）：有子骨时**抛**，理由写在 `deleteBoneOf` 里；
   * 骨上的部件由它解绑成无骨（几何保持）。绑定是原型事实（`part.bone`），所以删骨是
   * **一份文件**的编辑——剪辑侧只剩"清掉指向这根骨的姿态轨道"，那是调用方的事。
   */
  | { readonly k: 'delete'; readonly bone: string }
  /**
   * 绑 / 解绑部件（2026-12-12，draw 的 `shape.binds` 的对象态绑定）：`bone` 为 null = 解绑。
   * 几何**一格不动**——`bindPartOf` 把 box 从旧骨的静息局部换算到新骨的静息局部、
   * 朝向差额记进 `part.rot`，世界位置与朝向都保持原样（draw 的 bind 不改变外观）。
   *
   * 这是**素材**的编辑：写 `proto.json`，剪辑侧不参与、也读不到。
   */
  | { readonly k: 'bone'; readonly part: string; readonly bone: string | null }
  /**
   * 批量绑 / 解绑（对象多选）：一次 `boneAll`，逐块 `bindPartOf`，任何一块失败整批不写
   * （例如其中一块已绑在别的骨上 —— 单骨绑定规则见 `bindPartOf`）。
   */
  | { readonly k: 'boneAll'; readonly parts: readonly string[]; readonly bone: string | null }
  /**
   * 多骨绑定（对象态同时选中实例与一条骨链）：`bones` 必须互为祖先/后代，混入无关骨整批抛；
   * 基准骨不换（已绑的骨在链里就沿用），已有 `wts` 一个数不动、只追加 `binds`（draw 的 `bindShape`）。
   */
  | { readonly k: 'bones'; readonly parts: readonly string[]; readonly bones: readonly string[] }
  /** 对象态骨树变换：`bones` 是选中骨（runtime 会展开子树），`sim` 是绕点的一次相似变换。 */
  | { readonly k: 'rig'; readonly bones: readonly string[]; readonly sim: RigSim }
  /**
   * 加一根根骨（F6，draw 的 `#skAddRoot`）：`bones: []` 是合法态，但"显式创建第一根骨"这条路
   * 之前没有入口——删光骨之后这份素材就永远是空骨架。
   */
  | { readonly k: 'root' }
  /**
   * 改静息角 / 骨名（F7，draw 的 `#skAng` 与 `boneNameInp`）。
   * `ang` 是**静息**相对角，不是姿态：坞里的 `deg` 读 `pose:<骨>`，两件事。`name: null` = 删名。
   */
  | { readonly k: 'ang'; readonly bone: string; readonly ang: number }
  | { readonly k: 'name'; readonly bone: string; readonly name: string | null }
  /** 范围归点半径（draw 的 `bone.wtR`）：0 = 不参与范围归点。 */
  | { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }
  /** 一批骨统一写范围半径（draw 的「骨架共同能力」·影响半径，多值一次落盘）。 */
  | { readonly k: 'wtRAll'; readonly bones: readonly string[]; readonly wtR: number }
  /** 一批骨挂到同一父下（F7，draw 的 `reparentChildren`）：整批校验，一根被拒整批不落。 */
  | { readonly k: 'parentAll'; readonly bones: readonly string[]; readonly parent: string | null }
  /** 图层增删 / 排序 / 显隐 / 锁定 / 改名，以及把部件移入另一层。 */
  | LayerEdit
  /**
   * 改部件"形"（B8h/B8k，draw 对象态的 `shape` 面板与编辑态拖点）：
   * 盒 `box` 是**骨局部**坐标，`w/h` 必须为正（退化成线的盒子量出来是 0，看着像部件消失）；
   * `radius` 只对"矩形 + 圆角"的画法有意义；`points` 是显式点集的同数量替换，`box` 由它重算。
   * 三支都落在 `Part` 上，实现在 `fig-part.ts`。
   */
  | PartEdit;


/** 默认子骨长（原型单位）。太短看不见、太长会盖住整只臂，60 是手给的一个顺手值。 */
const NEW_BONE_LEN = 60;

/** 找下一个没被占用的 `boneN`：不猜用户想要什么名字，也不复用已删的 id（旧姿态块会跟错骨）。 */
function freshBoneId(proto: FigProto, taken: ReadonlySet<string>): string {
  for (let n = proto.bones.length + 1; ; n += 1) {
    const id = `bone${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * 父骨子树在数组里的最后一位。
 *
 * 为什么要算它：`assertFig` 要求**父必须排在子前面**。新骨直接 push 到末尾虽然也合法，
 * 但"树"从此是断的——侧栏按数组顺序缩进，`upper` 的子会排在 `fore` 的孙后面，读起来像另一只。
 */
function lastOfSubtree(bones: readonly { id: string; parent: string | null }[], start: number): number {
  const inside = new Set([bones[start]!.id]);
  let last = start;
  bones.forEach((bone, index) => {
    if (index <= start) return;
    if (bone.parent !== null && inside.has(bone.parent)) {
      inside.add(bone.id);
      last = index;
    }
  });
  return last;
}

/**
 * 改结构：返回**新原型**（不改入参）与被改/新加的骨 id。
 *
 * 只返回 `Prototype` 公共类型给调用方：host 拿不到 `bones` 的字段，也就没法在坞里"顺手"改别的。
 * 校验不在此处做——`write.mjs` 的 `schemaForFile` 会对整份文档重跑 `assertFig`，这里只保证形状对。
 */
export function figEdit(proto: FigProto, edit: BoneEdit): { proto: FigProto; bone: string } {
  if (isLayerEdit(edit)) {
    const out = layerEditOf(proto, edit);
    return { proto: out.proto, bone: out.layer ?? '' };
  }
  if (edit.k === 'bone') return bindPartOf(proto, edit.part, edit.bone);
  if (edit.k === 'boneAll') {
    const next = edit.parts.reduce((out, id) => bindPartOf(out, id, edit.bone).proto, proto);
    return { proto: next, bone: edit.bone ?? '' };
  }
  if (edit.k === 'bones') return bindChainOf(proto, edit.parts, edit.bones);
  if (edit.k === 'rig') return { proto: rigTransformOf(proto, edit.bones, edit.sim), bone: edit.bones[0] ?? '' };
  if (edit.k === 'root') return addRootOf(proto);
  if (edit.k === 'chain') return addChainOf(proto, edit.points);
  if (edit.k === 'ang') return setAttrsOf(proto, edit.bone, { ang: edit.ang });
  if (edit.k === 'name') return setAttrsOf(proto, edit.bone, { name: edit.name });
  if (edit.k === 'wtR') return setAttrsOf(proto, edit.bone, { wtR: edit.wtR });
  if (edit.k === 'wtRAll') {
    const next = edit.bones.reduce((out, bone) => setAttrsOf(out, bone, { wtR: edit.wtR }).proto, proto);
    return { proto: next, bone: '' };
  }
  if (edit.k === 'parentAll') return reparentAllOf(proto, edit.bones, edit.parent);
  if (edit.k === 'parent') return reparentOf(proto, edit.bone, edit.parent);
  if (edit.k === 'end') return dragTipOf(proto, edit.bone, edit.worldAng, edit.len, edit.pose);
  if (edit.k === 'delete') return { proto: deleteBoneOf(proto, edit.bone), bone: edit.bone };
  if (edit.k === 'weightsReset') return { proto: editPartOf(proto, edit), bone: '' };
  if (edit.k === 'weightsAll') return { proto: editPartOf(proto, edit), bone: '' };
  if (
    edit.k === 'box' ||
    edit.k === 'radius' ||
    edit.k === 'style' ||
    edit.k === 'rename' ||
    edit.k === 'partDelete' ||
    edit.k === 'points' ||
    edit.k === 'weights' ||
    edit.k === 'pointAdd' ||
    edit.k === 'pointConnect' ||
    edit.k === 'pointInsert' ||
    edit.k === 'pointDelete' ||
    edit.k === 'edgeDelete' ||
    edit.k === 'faceDelete' ||
    edit.k === 'holeCut'
  ) {
    return { proto: editPartOf(proto, edit), bone: edit.part };
  }
  if (edit.k === 'partAdd') return { proto: editPartOf(proto, edit), bone: edit.bone ?? '' };
  if (edit.k === 'rotate' || edit.k === 'rotateAll' || edit.k === 'scale' || edit.k === 'scaleAll') return { proto: editPartOf(proto, edit), bone: '' };
  if (edit.k === 'len') {
    const index = proto.bones.findIndex((bone) => bone.id === edit.bone);
    if (index < 0) throw new Error(`原型里没有骨 "${edit.bone}"`);
    if (!Number.isFinite(edit.len) || edit.len < 0) throw new Error(`骨长必须是有限非负数，收到 ${edit.len}`);
    const old = proto.bones[index]!;

    const bones = proto.bones.map((bone, i) => {
      if (i === index) return { ...bone, len: edit.len };
      // 接在**末端**的直接子骨跟着走；挂在骨中间的（位置不等于旧末端）不动——
      // 它不是"接着长出来"的，跟着动就是把整只臂拽变形。
      // 局部坐标下"接在末端"就是 x === 旧长度、y === 0（draw 的 `syncConnectedChildren` 同一条判据）。
      if (bone.parent === old.id && Math.abs(bone.x - old.len) < 1e-6 && Math.abs(bone.y) < 1e-6) {
        return { ...bone, x: edit.len, y: 0 };
      }
      return bone;
    });
    return { proto: { ...proto, bones }, bone: edit.bone };
  }

  const parentIndex = proto.bones.findIndex((bone) => bone.id === edit.parent);
  if (parentIndex < 0) throw new Error(`原型里没有骨 "${edit.parent}"`);
  const taken = new Set(proto.bones.map((bone) => bone.id));
  const id = freshBoneId(proto, taken);
  const len = edit.len ?? NEW_BONE_LEN;
  // 子骨的静息位置 = 父的末端。局部坐标下就是 (父骨长, 0)，不用先算世界角——
  // draw 的 `addChildBone` 也是 `x: parent.len, y: 0, ang: 0`。
  const born = {
    id,
    parent: edit.parent,
    x: proto.bones[parentIndex]!.len,
    y: 0,
    ang: 0,
    len,
  };
  const at = lastOfSubtree(proto.bones, parentIndex) + 1;
  const bones = [...proto.bones.slice(0, at), born, ...proto.bones.slice(at)];
  return { proto: { ...proto, bones }, bone: id };
}

/** 在实例原点 `at` 上画出整只原型。原点只由 position 组决定，与姿态无关（H3 / D6）。 */
export function drawFig(
  proto: FigProto,
  pose: Pose,
  raster: Raster,
  at: World,
  label?: string,
): void {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);
  const skin = skinFramesOf(proto, pose);

  raster.save();
  raster.translate(at.x, at.y);

  for (const part of orderedPartsOf(proto)) {
    // 只有出现逐点权重 / 多骨绑定才走蒙皮：单骨、无权重仍按旧的单帧变换画，
    // 栅格调用顺序与已有产物不变。
    const skinned = part.wts !== undefined || (part.binds?.length ?? 0) > 1;
    if (skinned && part.paint.type === 'shape' && part.paint.path === undefined) {
      const mesh = skinMeshOf(part, skin, unit);
      if (mesh === null) continue;
      const paint = part.paint;
      raster.mesh(mesh.points, mesh.faces, mesh.wires, {
        fill: paint.fill ?? '#000000',
        stroke: paint.stroke,
        // 原来在 `scale(unit)` 下画，线宽也是原型单位；点已经乘过 unit，这里跟着乘。
        lineWidth: (paint.lineWidth ?? 1) * unit,
      });
      continue;
    }
    const frame = frameOfPart(frames, part);

    raster.save();
    raster.translate(frame.x, frame.y);
    raster.rotate(frame.ang * DEG);
    raster.scale(unit);
    const rot = part.rot ?? 0;
    if (rot !== 0) {
      // 绕支点自转：`scale` 之后 translate 仍在原型单位里，正好对上 box / pivot 的坐标
      const [cx, cy] = pivotOf(part);
      raster.translate(cx, cy);
      raster.rotate(rot * DEG);
      raster.translate(-cx, -cy);
    }
    paintFramePart(part, raster, label);
    raster.restore();
  }

  raster.restore();
}

/**
 * 把一份 `proto.json` 变成素材。加载期就把"画不出来的东西"拦掉（D1）：
 * 没有 media 加载器就不许有 media 部件，不做占位框——占位框会让一部片子看起来是好的。
 */
export function createFig(proto: FigProto): Material {
  const media = proto.parts.find((part) => part.paint.type === 'media');
  if (media !== undefined) {
    throw new Error(
      `原型 "${proto.kind}" 的部件 "${media.id}" 用 media 画法：B1 的解释器拿不到像素。` +
        '素材加载器在 B5（arch-1.6 H2 / arch-2 E12.4）；没有画法就进不了片子，不做占位框。',
    );
  }

  return {
    kind: proto.kind,
    spec: FigSpecSchema,
    // 能力表由结构派生（C4/D5）：一根骨一条 pose，作者手写不出来别的。
    actions: proto.bones.map((bone) => ({
      name: `pose:${bone.id}`,
      writes: ['structure'] as const,
      params: PoseParamsSchema,
    })),
    measure(view) {
      return measureFig(proto, view.structure);
    },
    draw(raster, view) {
      drawFig(proto, view.structure, raster, view.at, view.content.text);
    },
  };
}
