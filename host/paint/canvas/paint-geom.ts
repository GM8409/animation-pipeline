// B8e · 绘画台的几何：把"素材摆进画布"这件事只算一次
//
// 与 `canvas/view.ts` 分开：那边管"编排时人怎么看片子"（缩放/平移/命中实例），
// 这边只有一份 **static** 适配——素材没有时间轴，画布永远停在静息态。
import type { Box } from '../../../contract/types.ts';
import { shapeEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { partAbilitiesOf, partPointsOf } from '../../../runtime/interpreters/part-kind.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Stick } from '../../../runtime/bones.ts';

/** 素材局部坐标 → 画布像素：`p * scale + o`。 */export interface Fit {
  readonly scale: number;
  readonly ox: number;
  readonly oy: number;
}

/**
 * 把素材包围盒居中塞进画布，四周各留 22% 边（draw 的 `view.js:132-141`：`pad = 0.22`，
 * 即内容占画布的 `1 / (1 + 0.22*2) ≈ 69.4%`）。盒宽高为 0 时按 1 处理（空素材不炸）。
 */
export function fitOf(box: Box, width: number, height: number): Fit {
  const w = box.w === 0 ? 1 : box.w;
  const h = box.h === 0 ? 1 : box.h;
  const pad = 0.22;
  const scale = Math.min(width / (w * (1 + pad * 2)), height / (h * (1 + pad * 2)));
  return {
    scale,
    ox: width / 2 - (box.x + box.w / 2) * scale,
    oy: height / 2 - (box.y + box.h / 2) * scale,
  };
}

/** 画布像素 → 素材局部坐标（命中的逆运算，与 `fitOf` 成对）。 */
export function toLocal(x: number, y: number, fit: Fit): { x: number; y: number } {
  return { x: (x - fit.ox) / fit.scale, y: (y - fit.oy) / fit.scale };
}

/** 点到最近一段骨的距离（像素）：零长的骨按圆点算。命中不了返回 null。 */
export function hitBone(sticks: readonly Stick[], point: { x: number; y: number }, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const stick of sticks) {
    const d = segDist(point, stick);
    if (d <= tol && (best === null || d < best.d)) best = { id: stick.id, d };
  }
  return best === null ? null : best.id;
}

function segDist(point: { x: number; y: number }, stick: Stick): number {
  const dx = stick.x2 - stick.x1;
  const dy = stick.y2 - stick.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(point.x - stick.x1, point.y - stick.y1);
  const t = Math.max(0, Math.min(1, ((point.x - stick.x1) * dx + (point.y - stick.y1) * dy) / len2));
  return Math.hypot(point.x - (stick.x1 + t * dx), point.y - (stick.y1 + t * dy));
}

/** 指针相对关节的角度（度，画布坐标系顺时针为正，与 `Bone.ang` 同向）。 */
export function angleAt(joint: { x: number; y: number }, point: { x: number; y: number }): number {
  return (Math.atan2(point.y - joint.y, point.x - joint.x) * 180) / Math.PI;
}

/**
 * 一根骨的父链世界角（度）：`Bone.ang` 是相对父骨的角度，指针量出来的是世界角，
 * 两者差一个"父链累计"。找不到骨时按 0（根骨）。
 */


/** 拖骨预览：只改这一根的 `ang`，其余原样。不改入参。 */
export function withAng(proto: FigProto, bone: string, ang: number): FigProto {
  return {
    ...proto,
    bones: proto.bones.map((item) => (item.id === bone ? { ...item, ang } : item)),
  };
}


/**
 * 对象态"拖角改盒"的四个把手（世界坐标）与反算；编辑态的点 / 边 / 面命中也走这套正反变换。
 *
 * 画法（draw `instVisualPoint` / `instLocalPoint`）：原始点（盒局部、自转之前）→ 绕支点正转 `rot`
 * → 上骨帧（含 `unit`）= 世界点；逆过程 = 世界点 → 下骨帧 → 绕支点反转 `rot`。`rot` 保留在
 * 部件上不烘焙，点集仍是权威。角柄照给（OBB 斜框）；边中柄只对 `rot === 0` 给——转过之后
 * "往上拖"落到轴对齐盒上是斜着改宽高，只能替人猜。
 */
export interface PartHandles {
  /** 顺序 = 盒的四角：左上 / 右上 / 右下 / 左下（绕支点转过 `rot`、上骨帧后的世界坐标）。 */
  readonly corners: readonly { readonly x: number; readonly y: number }[];
  /** 四边中点（上 / 右 / 下 / 左）：只对 `rot === 0` 给，拖它只改一个轴（draw 单实例的 8 柄）。 */
  readonly sides: readonly { readonly x: number; readonly y: number }[];
  /** 世界点 → 原始点空间：先下骨帧（含 `unit`），再绕支点反转 `rot`（`toWorld` 的逆）。 */
  toLocal(point: { x: number; y: number }): { x: number; y: number };
  /** 原始点 → 世界点：绕支点正转 `rot` 后再上骨帧（`toLocal` 的逆）。 */
  toWorld(point: { readonly x: number; readonly y: number }): { x: number; y: number };
  /** 拖第 `index` 个角到 `point`：对角固定，宽高至少 1。 */
  boxFrom(index: number, point: { x: number; y: number }): Box;
  /** 显式点集的世界坐标（没有最终点集 = null）：原始点绕支点转过 `rot` 再上骨帧；顺序 = `local` 下标。 */
  readonly points: readonly { readonly x: number; readonly y: number }[] | null;
  /** 原始点（骨局部、自转之前）：拖点快照 / 边面命中 / 加点落点都在这套坐标里。 */
  readonly local: readonly (readonly [number, number])[] | null;
  /** 面环 / 洞环 / wire 的无向边（没有最终点集 = null）；给"双击边加点"做命中。索引指向 `local`。 */
  readonly edges: readonly (readonly [number, number])[] | null;
  /** 面（含洞）；给"点选面"做命中。索引指向 `local`。 */
  readonly faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[] | null;
}

/** 一块部件的"摆位帧"：静息原型空间 ↔ 世界，只有 `unit`（2026-12-18 脱钩后不再含骨帧；自转仍绕支点做）。 */
export interface PartFrame {
  /** 摆位角恒为 0；组框朝向直接取 `part.rot`。 */
  readonly ang: number;
  toWorld(point: { readonly x: number; readonly y: number }): { x: number; y: number };
  toLocal(point: { readonly x: number; readonly y: number }): { x: number; y: number };
}

export function partFrameOf(proto: FigProto, partId: string): PartFrame | null {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) return null;
  const unit = proto.unit ?? 1;
  return {
    ang: 0,
    toLocal: (point) => ({ x: point.x / unit, y: point.y / unit }),
    toWorld: (point) => ({ x: point.x * unit, y: point.y * unit }),
  };
}

export function partHandlesOf(proto: FigProto, partId: string): PartHandles | null {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) return null;
  const frame = partFrameOf(proto, partId);
  if (frame === null) return null;
  const { x, y, w, h } = part.box;
  const rawCorners = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  // 自转后的把手：draw 的 OBB 框。盒仍是轴对齐的（局部权威），只是画出来 / 命中时绕组支点转。
  const rot = part.rot ?? 0;
  const tick = (rot * Math.PI) / 180;
  const cosR = Math.cos(tick);
  const sinR = Math.sin(tick);
  const [cx, cy] = part.pivot ?? [x + w / 2, y + h / 2];
  // 原始点（盒局部）绕支点正转 rot：显示点 / 角柄先过这一步，再上骨帧（draw `instVisualPoint`）。
  const turnRaw = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => ({
    x: cx + (point.x - cx) * cosR - (point.y - cy) * sinR,
    y: cy + (point.x - cx) * sinR + (point.y - cy) * cosR,
  });
  const corners = rawCorners.map((point) => frame.toWorld(turnRaw(point)));
  // 边中柄只对没转的盒给：转过之后"往上拖"落到轴对齐盒上是斜着改宽高，只能替人猜。
  const sides = rot === 0
    ? [
        { x: x + w / 2, y },
        { x: x + w, y: y + h / 2 },
        { x: x + w / 2, y: y + h },
        { x, y: y + h / 2 },
      ].map((point) => frame.toWorld(point))
    : [];
  // 世界点 → 原始点空间：先下骨帧（含 unit），再绕支点反转 rot（draw `instLocalPoint`，与 turnRaw 互逆）。
  const toLocal = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const local = frame.toLocal(point);
    if (rot === 0) return local;
    return {
      x: cx + (local.x - cx) * cosR + (local.y - cy) * sinR,
      y: cy - (local.x - cx) * sinR + (local.y - cy) * cosR,
    };
  };
  // 原始点 → 世界点：绕支点正转 rot 后再上骨帧，与 toLocal 互逆。
  const toWorld = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => frame.toWorld(turnRaw(point));
  // 拖角时指针先退回"没转"的局部系：固定角在局部不动，盒照旧改写；支点不动 → 画出来的固定角也不动。
  const toRaw = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const local = frame.toLocal(point);
    if (rot === 0) return local;
    return {
      x: cx + (local.x - cx) * cosR + (local.y - cy) * sinR,
      y: cy - (local.x - cx) * sinR + (local.y - cy) * cosR,
    };
  };
  const shapePaint = partAbilitiesOf(part).geometry
    ? (part.paint as Extract<Extract<Prototype, { engine: 'fig' }>['parts'][number]['paint'], { type: 'shape' }>)
    : null;
  const raw = shapePaint === null ? null : (partPointsOf(part) ?? null);
  const edges = shapePaint !== null && raw !== null ? shapeEdges(shapePaint) : null;
  const faces = shapePaint !== null && raw !== null ? (shapePaint.faces ?? []) : null;
  return {
    corners,
    sides,
    toLocal,
    toWorld,
    // 点集是权威：rot 不烘焙，世界点 = 原始点绕支点转过 rot 再上骨帧；local / edges / faces 永远给原始空间。
    points: raw === null ? null : raw.map(([px, py]) => toWorld({ x: px, y: py })),
    local: raw,
    edges,
    faces,
    boxFrom: dragBoxOf({ x, y, w, h }, toRaw),
  };
}

/** 拖柄 → 新盒：0–3 四角（对角固定）、4–7 上/右/下/左边中（只动一个轴）；宽高至少 1。 */
function dragBoxOf(
  box: Box,
  toRaw: (point: { readonly x: number; readonly y: number }) => { x: number; y: number },
): (index: number, point: { x: number; y: number }) => Box {
  const { x, y, w, h } = box;
  return (index, point) => {
    const moving = toRaw(point);
    if (index >= 4) {
      const j = index - 4;
      const x0 = j === 3 ? moving.x : x;
      const x1 = j === 1 ? moving.x : x + w;
      const y0 = j === 0 ? moving.y : y;
      const y1 = j === 2 ? moving.y : y + h;
      return {
        x: round1(Math.min(x0, x1)),
        y: round1(Math.min(y0, y1)),
        w: Math.max(1, round1(Math.abs(x1 - x0))),
        h: Math.max(1, round1(Math.abs(y1 - y0))),
      };
    }
    const fixed = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ][(index + 2) % 4]!;
    return {
      x: round1(Math.min(fixed.x, moving.x)),
      y: round1(Math.min(fixed.y, moving.y)),
      w: Math.max(1, round1(Math.abs(moving.x - fixed.x))),
      h: Math.max(1, round1(Math.abs(moving.y - fixed.y))),
    };
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 画布上的一点（世界）→ 新几何的存储坐标（静息原型空间，只除 unit）。
 * 脱钩后新部件不再按选中骨的局部坐标存，绑骨只写关系。
 */
export function boneLocalPointOf(
  proto: FigProto,
  _boneId: string | null,
  point: { readonly x: number; readonly y: number },
): { x: number; y: number } {
  const unit = proto.unit ?? 1;
  return { x: point.x / unit, y: point.y / unit };
}

type FigProto = Extract<Prototype, { engine: 'fig' }>;
