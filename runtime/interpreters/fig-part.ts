// B8e · 部件的"形"：量盒子、改盒子/圆角（从 fig.ts 切出来的一块）
//
// 为什么单独成文件：它是对象态在绘画台上唯一能改的东西（draw 的 `shape` 属性面板：x/y/w/h、
// radius），与"骨链怎么解算"（fig-frames.ts）、"整张 fig 怎么画"（fig.ts）本来就能分开读。
// 仍在 `runtime/interpreters/` 下，`check-layers` 认这个前缀；切文件不等于多一层。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import type { ShapeTextureOf } from './fig-texture.ts';
import { orderedPartsOf } from './layers.ts';
import { addPartOf } from './fig-part-add.ts';
import type { Pose } from './fig-frames.ts';
import { rotatePartOf } from './fig-part-rotate.ts';
import { scalePartOf } from './fig-part-scale.ts';
import { meshBoxOf } from './fig-shape.ts';
import { partPointsInSpaceOf, skinFramesOf } from './fig-skin.ts';
import type { Weight } from './fig-skin.ts';
import { connectAndSplit, cutByEdges, fillFaceByEdges } from './fig-cut.ts';
import { dissolveEdges } from './fig-dissolve.ts';
import { deleteEdgesWithPoints } from './fig-edge-points.ts';
import { addPoint, connectPoints, deleteEdges, deletePoint, insertPointOnEdge, subdivideEdges } from './fig-topo.ts';
import { deleteFaces, deleteFacesClean } from './fig-face-delete.ts';
import { dissolveFaces } from './fig-face-dissolve.ts';
import { splitFacesOf } from './fig-face-split.ts';
import { strokeEditOf } from './fig-stroke-edit.ts';
import type { Stroke } from './fig-strokes.ts';
import { reboxPart } from './fig-part-box.ts';
import { meltFaces } from './fig-face-melt.ts';
import { filletEdges, filletFaces } from './fig-fillet.ts';
import { resetWeightsOf, setWeightsOf } from './fig-weight-edit.ts';
import { partAlphaOf, styleOf } from './fig-part-style.ts';
import { pruneGroupsOf } from './layer-groups.ts';
import round4 from '../round.ts';
import { refitWts, trimDroppedWts, subdivideWts, insertPointWts } from './fig-weight-trim.ts';
import { triangulatePartOf } from './fig-tri.ts';
import { partAbilitiesOf } from './part-kind.ts';

/** 每个部件的世界 AABB（骨链变换 + 部件自转后的外接盒）。 */
export function partBoxesOf(
  proto: FigProto,
  pose: Pose,
): readonly { readonly id: string; readonly box: Box }[] {
  const unit = proto.unit ?? 1;
  const skin = skinFramesOf(proto, pose);
  return orderedPartsOf(proto).map((part) => {
    // 有逐点权重时不能再按单帧取外接盒：`partPointsInSpaceOf` 与 `drawFig` 吃同一份点。
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [px, py] of partPointsInSpaceOf(part, skin, unit)) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
    return { id: part.id, box: { x: round4(x0), y: round4(y0), w: round4(x1 - x0), h: round4(y1 - y0) } };
  });
}

/** 部件"形"的两类编辑：盒（缩放几何）、圆角（只对紧凑写法的矩形）。都只改 `Part`，不碰骨。 */
export type PartEdit =
  | { readonly k: 'box'; readonly part: string; readonly box: Box }
  /** 整组平移（M3-08 方向键微移）：一组 box 原子提交，一次按键一步撤销。 */
  | { readonly k: 'boxAll'; readonly edits: readonly { readonly part: string; readonly box: Box }[] }
  /**
   * 刚性自转：绕局部点 `origin` 转 `deg` 度（正 = 屏幕上顺时针，与 draw 同向）。
   *
   * 与 `box` 平级的一次几何编辑，不是"只改 rot"：draw 的
   * `applySimilarityToInstance` 在纯旋转时把原始点整体平移 `P1 - P0`、支点搬到 `P1`、
   * `rot += deg`，三件事一起做才等价于"整块绕 origin 刚性转"。
   * 只改 rot 会把旋转中心留在原地，画面表现为"原地自转 + 位置漂移"。
   */
  | { readonly k: 'rotate'; readonly part: string; readonly deg: number; readonly origin: readonly [number, number] }
  /** 整组旋转：一组 rotate 原子提交，任何一块失败就整批不写（撤销也是一步）。 */
  | { readonly k: 'rotateAll'; readonly edits: readonly { readonly part: string; readonly deg: number; readonly origin: readonly [number, number] }[] }
  /**
   * 等比缩放：绕局部点 `origin` 缩放 `factor` 倍（draw 组框 8 个方柄都是绕组中心等比缩放）。
   * 原始点 / 盒 / 支点一起缩，`rot` 不变——自转在原始点之外生效，两者可交换。
   */
  | { readonly k: 'scale'; readonly part: string; readonly factor: number; readonly origin: readonly [number, number] }
  /** 整组缩放：一组 scale 原子提交，任何一块失败就整批不写。 */
  | { readonly k: 'scaleAll'; readonly edits: readonly { readonly part: string; readonly factor: number; readonly origin: readonly [number, number] }[] }
  | { readonly k: 'radius'; readonly part: string; readonly radius: number }
  /** 拖点：点集是几何权威，`box` 由新点集重算。这一版只允许同数量替换（增删点要重排面环）。 */
  | { readonly k: 'points'; readonly part: string; readonly points: readonly (readonly [number, number])[] }
  /**
   * 整表替换逐点权重（draw 的 `shape.wts`）：与 `paint.points` 同长，`null` = 该点静止。
   * `binds` 缺省时沿用部件现有的关系，并把权重里出现的骨并进去；显式给就整表替换。
   * 蒙皮在同一份点上做，改权重不改点集，所以 `box` 不重算。
   */
  | {
      readonly k: 'weights';
      readonly part: string;
      readonly wts: readonly (readonly Weight[] | null)[];
      readonly binds?: readonly string[];
    }
  /** 批量写权重（范围归点一次改多个部件）：每个条目与 `weights` 同一套校验。 */
  | {
      readonly k: 'weightsAll';
      readonly edits: readonly {
        readonly part: string;
        readonly wts: readonly (readonly Weight[] | null)[];
        readonly binds?: readonly string[];
      }[];
    }
  /**
   * 整个骨架打回全刚体（draw 的「重置权重」）：所有骨 `wtR` 归零，
   * 有 `binds` 的部件按 binds 铺 1/N 基线，没有 binds 的删 `wts`。
   */
  | { readonly k: 'weightsReset' }
  /** 在已有边上插一个点；共享这条边的面环 / 洞环 / wire 一起重排。 */
  | { readonly k: 'pointInsert'; readonly part: string; readonly a: number; readonly b: number; readonly point: readonly [number, number] }
  /** 闭合环挖洞 / 切缺口：环边必须是已有边（面边 + wire）。 */
  | { readonly k: 'holeCut'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
  /** 两点连线（wire）；已是边 / wire 就拒绝。 */
  | { readonly k: 'pointConnect'; readonly part: string; readonly a: number; readonly b: number }
  /** 面内自由加点：追加孤立点，不进任何环。 */
  | { readonly k: 'pointAdd'; readonly part: string; readonly point: readonly [number, number] }
  /** 删一个点；破环的面把剩余边降级成 wire。 */
  | { readonly k: 'pointDelete'; readonly part: string; readonly index: number }
  /** 边细分（M1-01，draw 的快速细分）：选中边均分 n 段；rom 非空 = 先还原基准快照再刷（改 N 重刷）。 */
  | { readonly k: 'edgeSubdivide'; readonly part: string; readonly edges: readonly (readonly [number, number])[]; readonly n: number; readonly from?: ShapePaint }
  /** 从选中独立边建面（M1-02）：wire 围成闭合环 → 收进面环。 */
  | { readonly k: 'faceFill'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
  /** 融并边（M1-03）：两侧面沿边合并；边界边按删除。 */
  | { readonly k: 'edgeDissolve'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
  /** 删边 + 两端点（M1-04）：一起硬删、不修环；含被删点的面销毁。 */
  | { readonly k: 'edgePointsDelete'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
  /**
   * 边圆角（M1-05，draw `meshFilletEdges`）：按选中边集精确倒角，`pct` 是内收百分比（1–50），
   * `segs` 是弧段数。`from` 非空 = 从这份基准快照重算（拖滑块每帧都从同一起点算，不层层累加）。
   */
  | { readonly k: 'edgeFillet'; readonly part: string; readonly edges: readonly (readonly [number, number])[]; readonly pct: number; readonly segs: number; readonly from?: ShapePaint }
  /** 面圆角（M1-06，draw `meshFilletFaces`）：对选中面的外环和洞环分别内收插点。 */
  | { readonly k: 'faceFillet'; readonly part: string; readonly faces: readonly number[]; readonly pct: number; readonly segs: number; readonly from?: ShapePaint }
  /** 删边：面退化为 wire，点保留；洞环边只解除洞标记。 */
  | { readonly k: 'edgeDelete'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
  /** 删面：只移除面，边界边保留成 wire；点不动。 */
  | { readonly k: 'faceDelete'; readonly part: string; readonly faces: readonly number[] }
  /** 删面清边（M1-07，draw `meshDeleteFacesClean`）：面 + 只属于它的边一起清；公共边与已有 wire 保留。 */
  | { readonly k: 'faceDeleteClean'; readonly part: string; readonly faces: readonly number[] }
  /** 消融面（M1-08，draw `meshMeltFaces`）：删面清边 + 收走只剩它用的点（全选面时拒绝）。 */
  | { readonly k: 'faceMelt'; readonly part: string; readonly faces: readonly number[] }
  /** 融并面（M1-08，draw `meshDissolveFaces`）：化掉选中面之间的公共边，合成一个面。 */
  | { readonly k: 'faceDissolve'; readonly part: string; readonly faces: readonly number[] }
  /** 拆面（M1-09，draw `splitFacesOf`）：选中面复制成新部件，源部件消融这几面。 */
  | { readonly k: 'faceSplit'; readonly part: string; readonly faces: readonly number[] }
  /** 三角化：把面 / 网格边界直接烘成真三角面（points 追加内部点，faces 变成多个三角面）；`from` 是实时会话基准。 */
  | { readonly k: 'triangulate'; readonly part: string; readonly density: number; readonly from?: ShapePaint }
  /**
   * 调画法（draw 实例属性坞的 填色 / 描边 / 线宽 / 平滑）：`null` = 删掉这一项、回到默认。
   * `tension` 只在有显式点集时成立（schema 同一条线）；线宽必须有限非负。
   */
  | {
      readonly k: 'style';
      readonly part: string;
      readonly fill?: string | null;
      readonly stroke?: string | null;
      readonly lineWidth?: number | null;
      readonly tension?: number | null;
      /** 静息纹理：传对象 = 设置 / 替换，`null` = 清除。 */
      readonly texture?: ShapeTextureOf | null;
    }
  /** 新建一块矩形几何（四角四点 + 一个面）；`bone` 空 = 不挂骨，`layer` 空 = 当前默认层。 */
  | { readonly k: 'partAdd'; readonly id: string; readonly box: Box; readonly bone: string | null; readonly layer?: string; readonly points?: readonly (readonly [number, number])[]; readonly faces?: readonly { readonly loop: readonly number[] }[]; readonly wires?: readonly (readonly [number, number])[]; readonly name?: string; readonly fill?: string | null; readonly stroke?: string | null; readonly tension?: number; readonly rot?: number; readonly pivot?: readonly [number, number]; readonly texture?: ShapeTextureOf }
  /** 改别名；空串 = 删掉别名、显示退回 id（与骨名同一条）。 */
  | { readonly k: 'rename'; readonly part: string; readonly name: string | null }
  /**
   * 素材页整实例透明度（M3-07，draw `shapeAlpha`）：0–1，`null` = 删键回到 1。
   * 与剪辑 `InstanceView.alpha` 相乘（见 schema `PartShape.alpha` 的注释），不是第二个权威。
   */
  | { readonly k: 'partAlpha'; readonly part: string; readonly alpha: number | null }
  /**
   * 往已有部件上追加手绘笔迹（M2-02，draw `finishPaint` 的"追加 / 绑定"两支）：
   * 手绘实例合并后重算盒；几何实例挂 `paint.strokes`、几何盒不动。笔迹坐标与 `part.box` 同坐标系。
   */
  | { readonly k: 'strokeAdd'; readonly part: string; readonly strokes: readonly Stroke[] }
  /**
   * 新建手绘实例（M2-01，draw 的 `makePaintShape`）：`strokes` 是画布局部坐标，
   * 盒按笔迹包围盒算；插在层末（`layer` 空 = 默认层）。
   */
  | { readonly k: 'strokeCreate'; readonly id: string; readonly strokes: readonly Stroke[]; readonly bone: string | null; readonly layer?: string; readonly name?: string }
  /** 橡皮落盘（M2-03）：整表替换剩余笔迹；擦空的手绘实例删块、几何实例丢 `strokes`。 */
  | { readonly k: 'strokeErase'; readonly part: string; readonly strokes: readonly Stroke[] }
  /** 一次拖动擦到多件：按表逐件擦除并原子提交，擦空的手绘实例一并删块（一步撤销）。 */
  /** 精细橡皮：按顺序给部件追加擦除掩码笔（挖洞），可一次拖动原子写入多个部件。 */
  | { readonly k: 'strokeCutAll'; readonly edits: readonly { readonly part: string; readonly cuts: readonly Stroke[] }[] }
  | { readonly k: 'strokeEraseAll'; readonly edits: readonly { readonly part: string; readonly strokes: readonly Stroke[] }[] }
  /** 删整块部件（素材内的一个实例）；模型里点集 / 面 / 线随部件一起消失。 */
  | { readonly k: 'partDelete'; readonly part: string };

export function editPartOf(proto: FigProto, edit: PartEdit): FigProto {
  if (edit.k === 'strokeCreate' || edit.k === 'strokeAdd' || edit.k === 'strokeErase' || edit.k === 'strokeEraseAll' || edit.k === 'strokeCutAll') return strokeEditOf(proto, edit);
  if (edit.k === 'partAdd') return addPartOf(proto, edit);
  if (edit.k === 'rename') return renameOf(proto, edit);
  if (edit.k === 'partAlpha') return partAlphaOf(proto, edit);
  if (edit.k === 'partDelete') return deletePartOf(proto, edit.part);
  if (edit.k === 'points') return setPointsOf(proto, edit);
  if (edit.k === 'rotate') return rotatePartOf(proto, edit.part, edit.deg, edit.origin);
  if (edit.k === 'rotateAll') return edit.edits.reduce((out, item) => rotatePartOf(out, item.part, item.deg, item.origin), proto);
  if (edit.k === 'scale') return scalePartOf(proto, edit.part, edit.factor, edit.origin);
  if (edit.k === 'scaleAll') return edit.edits.reduce((out, item) => scalePartOf(out, item.part, item.factor, item.origin), proto);
  if (edit.k === 'weights') return setWeightsOf(proto, edit);
  if (edit.k === 'weightsAll') return edit.edits.reduce((out, item) => setWeightsOf(out, item), proto);
  if (edit.k === 'weightsReset') return resetWeightsOf(proto);
  if (edit.k === 'triangulate') {
    const index = proto.parts.findIndex((part) => part.id === edit.part);
    if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
    const next = triangulatePartOf(proto.parts[index]!, edit.density, edit.from);
    return { ...proto, parts: proto.parts.map((part, i) => (i === index ? next : part)) };
  }
  if (edit.k === 'style') return styleOf(proto, edit);
  if (edit.k === 'edgeFillet' || edit.k === 'faceFillet') return filletOf(proto, edit);
  if (edit.k === 'faceSplit') return splitFacesOf(proto, edit.part, edit.faces).proto;
  if (edit.k === 'faceDeleteClean' || edit.k === 'faceMelt' || edit.k === 'faceDissolve') return wipeFacesOf(proto, edit);
  if (edit.k === 'pointAdd' || edit.k === 'pointConnect' || edit.k === 'pointInsert' || edit.k === 'pointDelete' || edit.k === 'edgeDelete' || edit.k === 'edgeSubdivide' || edit.k === 'faceDelete' || edit.k === 'holeCut' || edit.k === 'faceFill' || edit.k === 'edgeDissolve' || edit.k === 'edgePointsDelete') {
    const next = topoOf(proto, edit);
    if (edit.k === 'pointDelete' || edit.k === 'edgePointsDelete') {
      const dropped = edit.k === 'pointDelete' ? [edit.index] : [...new Set(edit.edges.flat())];
      return trimDroppedWts(next, edit.part, dropped);
    }
    if (edit.k === 'pointAdd') return refitWts(next, edit.part, [], 1);
    if (edit.k === 'pointInsert') return insertPointWts(next, edit.part, edit.a, edit.b);
    if (edit.k === 'edgeSubdivide') {
      const current = editableShapeOf(proto, edit.part).paint;
      const base = edit.from ?? current;
      return subdivideWts(next, edit.part, current.points ?? [], base.points ?? [], edit.edges, edit.n);
    }
    return next;
  }
  if (edit.k === 'boxAll') {
    // 复用单块那条路：校验、path 画法拒绝、盒 → 点集重算都只写一遍。
    return edit.edits.reduce((out, item) => editPartOf(out, { k: 'box', part: item.part, box: item.box }), proto);
  }
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (edit.k === 'box') {
    if (!(edit.box.w > 0) || !(edit.box.h > 0)) {
      throw new Error(`部件盒必须宽高为正，收到 ${edit.box.w}×${edit.box.h}`);
    }
    if (!partAbilitiesOf(target).rebox) {
      throw new Error(`部件 "${edit.part}" 是 path 画法：改盒不知道该怎么改路径，先不给这个入口`);
    }
    const parts = proto.parts.map((part, i) => (i === index ? reboxPart(part, edit.box) : part));
    return { ...proto, parts };
  }
  if (!Number.isFinite(edit.radius) || edit.radius < 0) {
    throw new Error(`圆角必须是有限非负数，收到 ${edit.radius}`);
  }
  if (target.paint.type !== 'shape' || target.paint.path !== undefined) {
    throw new Error(`部件 "${edit.part}" 不是"矩形 + 圆角"的画法：圆角只对它有意义`);
  }
  if (target.paint.points !== undefined) {
    throw new Error(`部件 "${edit.part}" 已有最终点集：圆角应在创建/编辑时写进 points，不能再改 radius`);
  }
  const parts = proto.parts.map((part, i) =>
    i === index ? { ...part, paint: { ...part.paint, radius: edit.radius } } : part,
  );
  return { ...proto, parts };
}

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
function renameOf(proto: FigProto, edit: Extract<PartEdit, { k: 'rename' }>): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const name = edit.name === null ? null : edit.name.trim();
  if (name !== null && (name === '' || name.length > 24)) {
    throw new Error('部件别名必须是 1–24 个字符；清空请传 null');
  }
  const parts = proto.parts.map((part, i) => {
    if (i !== index) return part;
    if (name === null) {
      const next = { ...part };
      delete next.name;
      return next;
    }
    return { ...part, name };
  });
  return { ...proto, parts };
}

/** 删整块部件；允许删到最后一块（空素材是合法起点，画布会提示怎么建第一块）。 */
function deletePartOf(proto: FigProto, partId: string): FigProto {
  if (!proto.parts.some((part) => part.id === partId)) throw new Error(`原型里没有部件 "${partId}"`);
  return pruneGroupsOf({ ...proto, parts: proto.parts.filter((part) => part.id !== partId) });
}

interface EditableShape {
  readonly index: number;
  readonly paint: ShapePaint;
}

/** 点编辑的共同前置：必须是显式点集（path / 紧凑矩形拒绝）。自转 `rot` 保留不烘焙——
 * 点集仍是权威，世界点 = 原始点绕支点转过 rot，编辑在原始点空间做，命中 / 拖点由 handles 正反变换。 */
function editableShapeOf(proto: FigProto, partId: string): EditableShape {
  const index = proto.parts.findIndex((part) => part.id === partId);
  if (index < 0) throw new Error(`原型里没有部件 "${partId}"`);
  const target = proto.parts[index]!;
  if (target.paint.type !== 'shape' || target.paint.path !== undefined || target.paint.points === undefined) {
    throw new Error(`部件 "${partId}" 没有可编辑的最终点集：先把紧凑矩形展开成 points`);
  }
  return { index, paint: target.paint };
}

/** 三档删面（M1-07 / M1-08）：清边 / 消融（收点 + 权重删行）/ 融并面。 */
function wipeFacesOf(
  proto: FigProto,
  edit:
    | { readonly k: 'faceDeleteClean'; readonly part: string; readonly faces: readonly number[] }
    | { readonly k: 'faceMelt'; readonly part: string; readonly faces: readonly number[] }
    | { readonly k: 'faceDissolve'; readonly part: string; readonly faces: readonly number[] },
): FigProto {
  const { index, paint } = editableShapeOf(proto, edit.part);
  if (edit.k === 'faceDeleteClean') return withShapeOf(proto, index, deleteFacesClean(paint, edit.faces).paint);
  if (edit.k === 'faceDissolve') return withShapeOf(proto, index, dissolveFaces(paint, edit.faces).paint);
  const out = meltFaces(paint, edit.faces);
  return trimDroppedWts(withShapeOf(proto, index, out.paint), edit.part, out.dropped);
}

/** 把新形状写回部件，并从点集重算 `box`（点集是权威，box 只是派生缓存）。 */
function withShapeOf(proto: FigProto, index: number, paint: ShapePaint): FigProto {
  const points = paint.points;
  if (points === undefined) throw new Error('形状没有点集：不能写回');
  const box = meshBoxOf(points);
  if (!(box.w > 0) || !(box.h > 0)) {
    throw new Error(`点集退化成零宽/零高（${box.w}×${box.h}）：盒必须宽高为正`);
  }
  const nextBox = { x: box.x, y: box.y, w: box.w, h: box.h };
  const parts = proto.parts.map((part, i) => (i === index ? { ...part, box: nextBox, paint } : part));
  return { ...proto, parts };
}

/**
 * 拖点：替换点集，并从新点集重算 `box`（点集是几何权威，box 只是派生缓存）。
 *
 * 这一版只收**同数量**替换；增删点走 `pointInsert` / `pointDelete`，由 fig-topo
 * 同步重排 `faces / wires`，这里不自己改索引。
 */
function setPointsOf(proto: FigProto, edit: { readonly part: string; readonly points: readonly (readonly [number, number])[] }): FigProto {
  const { index, paint } = editableShapeOf(proto, edit.part);
  if (edit.points.length !== paint.points!.length) {
    throw new Error(`拖点不能改点数量（${paint.points!.length} → ${edit.points.length}）：加点/删点走拓扑操作`);
  }
  const points = edit.points.map(([x, y]): [number, number] => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('点的坐标必须是有限数');
    return [round4(x), round4(y)];
  });
  return withShapeOf(proto, index, { ...paint, points });
}


/** 加点 / 删点 / 删边 / 删面：索引重排在 fig-topo，写回仍由 `withShapeOf` 统一重算盒。 */
function topoOf(
  proto: FigProto,
  edit:
    | { readonly k: 'pointAdd'; readonly part: string; readonly point: readonly [number, number] }
    | { readonly k: 'pointConnect'; readonly part: string; readonly a: number; readonly b: number }
    | { readonly k: 'pointInsert'; readonly part: string; readonly a: number; readonly b: number; readonly point: readonly [number, number] }
    | { readonly k: 'pointDelete'; readonly part: string; readonly index: number }
    | { readonly k: 'edgeDelete'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
    | { readonly k: 'edgeSubdivide'; readonly part: string; readonly edges: readonly (readonly [number, number])[]; readonly n: number; readonly from?: ShapePaint }
    | { readonly k: 'faceFill'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
    | { readonly k: 'edgeDissolve'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
    | { readonly k: 'edgePointsDelete'; readonly part: string; readonly edges: readonly (readonly [number, number])[] }
    | { readonly k: 'faceDelete'; readonly part: string; readonly faces: readonly number[] }
    | { readonly k: 'holeCut'; readonly part: string; readonly edges: readonly (readonly [number, number])[] },
): FigProto {
  const { index, paint } = editableShapeOf(proto, edit.part);
  const next =
    edit.k === 'pointAdd'
      ? addPoint(paint, edit.point)
      : edit.k === 'pointConnect'
        ? connectAndSplit(paint, edit.a, edit.b)
        : edit.k === 'pointInsert'
        ? insertPointOnEdge(paint, edit.a, edit.b, edit.point)
        : edit.k === 'pointDelete'
          ? deletePoint(paint, edit.index)
          : edit.k === 'edgeDelete'
            ? deleteEdges(paint, edit.edges)
            : edit.k === 'edgeSubdivide'
              ? subdivideEdges(edit.from ?? paint, edit.edges, edit.n)
            : edit.k === 'faceDelete'
              ? deleteFaces(paint, edit.faces)
              : edit.k === 'faceFill'
                ? fillFaceByEdges(paint, edit.edges)
                : edit.k === 'edgeDissolve'
                  ? dissolveEdges(paint, edit.edges).paint
                  : edit.k === 'edgePointsDelete'
                    ? deleteEdgesWithPoints(paint, edit.edges).paint
                : cutByEdges(paint, edit.edges);
  return withShapeOf(proto, index, next);
}

/** 新建一块矩形：四角 + 一个面，`box` 是它的骨局部包围盒。 */

/** 圆角两类写回：几何在 `fig-fillet`，这里只接 `withShapeOf`（重算盒）并把权重表对齐新点表。 */
function filletOf(
  proto: FigProto,
  edit:
    | { readonly k: 'edgeFillet'; readonly part: string; readonly edges: readonly (readonly [number, number])[]; readonly pct: number; readonly segs: number; readonly from?: ShapePaint }
    | { readonly k: 'faceFillet'; readonly part: string; readonly faces: readonly number[]; readonly pct: number; readonly segs: number; readonly from?: ShapePaint },
): FigProto {
  const { index, paint } = editableShapeOf(proto, edit.part);
  const base = edit.from ?? paint;
  const out =
    edit.k === 'edgeFillet'
      ? filletEdges(base, edit.edges, edit.pct, edit.segs)
      : filletFaces(base, edit.faces, edit.pct, edit.segs);
  return refitWts(withShapeOf(proto, index, out.paint), edit.part, out.drop, out.added);
}

