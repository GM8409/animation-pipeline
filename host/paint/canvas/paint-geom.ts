// B8e · 绘画台的几何：把"素材摆进画布"这件事只算一次
//
// 与 `canvas/view.ts` 分开：那边管"编排时人怎么看片子"（缩放/平移/命中实例），
// 这边只有一份 **static** 适配——素材没有时间轴，画布永远停在静息态。
import type { Box } from '../../../contract/types.ts';
import { shapeEdges } from '../../../runtime/interpreters/fig-topo.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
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
 * 对象态"拖角改盒"的四个把手（世界坐标）与反算。
 *
 * 为什么只对 `rot` 为空/0 的部件给把手：`drawFig` 的画法是"骨帧 → 缩放 → 绕盒中心转 `rot`"，
 * 而 `box` 的 x/y/w/h 是**转之前**的轴对齐矩形。带着 `rot` 拖角，屏幕上拖的是斜的边，
 * 落到 `box` 上却要同时改 x/y/w/h 三个量，怎么映射都得替人猜。`rot` 只在删骨解绑时写入，
 * 那种部件用右栏数值改，不给一个会乱跳的把手。
 */
interface PartHandles {
  /** 顺序 = 盒的四角：左上 / 右上 / 右下 / 左下（按**局部**轴，随骨转）。 */
  readonly corners: readonly { readonly x: number; readonly y: number }[];
  /** 四边中点（上 / 右 / 下 / 左）：只对 `rot === 0` 给，拖它只改一个轴（draw 单实例的 8 柄）。 */
  readonly sides: readonly { readonly x: number; readonly y: number }[];
  /** 世界点 → 这块部件的局部坐标（`toLocal` 的逆，含骨帧与 `unit`）。 */
  toLocal(point: { x: number; y: number }): { x: number; y: number };
  /** 局部坐标 → 世界点：画点把手 / 预览时与 `toLocal` 用同一条变换。 */
  toWorld(point: { readonly x: number; readonly y: number }): { x: number; y: number };
  /** 拖第 `index` 个角到 `point`：对角固定，宽高至少 1。 */
  boxFrom(index: number, point: { x: number; y: number }): Box;
  /** 显式点集的世界坐标（没有最终点集 = null）；顺序 = `local` 下标。 */
  readonly points: readonly { readonly x: number; readonly y: number }[] | null;
  /** 原始点（骨局部），拖点时以它为快照。 */
  readonly local: readonly (readonly [number, number])[] | null;
  /** 面环 / 洞环 / wire 的无向边（没有最终点集 = null）；给"双击边加点"做命中。 */
  readonly edges: readonly (readonly [number, number])[] | null;
  /** 面（含洞）；给"点选面"做命中。 */
  readonly faces: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[] | null;
}

/** 一块部件的"摆位帧"：局部（盒 / 点 / 支点）↔ 世界，含骨静息角与 `unit`。不含 `rot`（自转在渲染时绕支点做）。 */
export interface PartFrame {
  /** 骨静息世界角（度）——组旋转的整组框要拿它 + `part.rot` 当朝向。 */
  readonly ang: number;
  toWorld(point: { readonly x: number; readonly y: number }): { x: number; y: number };
  toLocal(point: { readonly x: number; readonly y: number }): { x: number; y: number };
}

export function partFrameOf(proto: FigProto, partId: string): PartFrame | null {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) return null;
  const unit = proto.unit ?? 1;
  const stick = part.bone === undefined ? undefined : boneSticksOf(proto, {}).find((item) => item.id === part.bone);
  const frame = stick === undefined ? { x: 0, y: 0, ang: 0 } : { x: stick.x1, y: stick.y1, ang: angleAt({ x: stick.x1, y: stick.y1 }, { x: stick.x2, y: stick.y2 }) };
  const cos = Math.cos((frame.ang * Math.PI) / 180);
  const sin = Math.sin((frame.ang * Math.PI) / 180);
  return {
    ang: frame.ang,
    toLocal: (point) => {
      const dx = point.x - frame.x;
      const dy = point.y - frame.y;
      return { x: (dx * cos + dy * sin) / unit, y: (-dx * sin + dy * cos) / unit };
    },
    toWorld: (point) => {
      const px = point.x * unit;
      const py = point.y * unit;
      return { x: frame.x + px * cos - py * sin, y: frame.y + px * sin + py * cos };
    },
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
  const turned = rawCorners.map((point) => ({
    x: cx + (point.x - cx) * cosR - (point.y - cy) * sinR,
    y: cy + (point.x - cx) * sinR + (point.y - cy) * cosR,
  }));
  const corners = turned.map((point) => frame.toWorld(point));
  // 边中柄只对没转的盒给：转过之后"往上拖"落到轴对齐盒上是斜着改宽高，只能替人猜。
  const sides = rot === 0
    ? [
        { x: x + w / 2, y },
        { x: x + w, y: y + h / 2 },
        { x: x + w / 2, y: y + h },
        { x, y: y + h / 2 },
      ].map((point) => frame.toWorld(point))
    : [];
  const toLocal = frame.toLocal;
  const toWorld = frame.toWorld;
  // 拖角时指针先退回"没转"的局部系：固定角在局部不动，盒照旧改写；支点不动 → 画出来的固定角也不动。
  const toRaw = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const local = frame.toLocal(point);
    if (rot === 0) return local;
    return {
      x: cx + (local.x - cx) * cosR + (local.y - cy) * sinR,
      y: cy - (local.x - cx) * sinR + (local.y - cy) * cosR,
    };
  };
  const shapePaint = part.paint.type === 'shape' ? part.paint : null;
  const raw = shapePaint !== null && shapePaint.path === undefined && shapePaint.points !== undefined ? shapePaint.points : null;
  const edges = shapePaint !== null && raw !== null ? shapeEdges(shapePaint) : null;
  const faces = shapePaint !== null && raw !== null ? (shapePaint.faces ?? []) : null;
  return {
    corners,
    sides,
    toLocal,
    toWorld,
    // 自转后点编辑没有定义（`editableShapeOf` 也会拒）：只给对象态角柄。
    points: raw === null || rot !== 0 ? null : raw.map(([px, py]) => toWorld({ x: px, y: py })),
    local: rot === 0 ? raw : null,
    edges: rot === 0 ? edges : null,
    faces: rot === 0 ? faces : null,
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
 * 画布上的一点（世界）→ 某根骨局部；骨为空 = 世界局部。
 * 创建线 / 多边形逐点用时，所有点必须先落到同一根骨的坐标里。
 */
export function boneLocalPointOf(
  proto: FigProto,
  boneId: string | null,
  point: { readonly x: number; readonly y: number },
): { x: number; y: number } {
  const unit = proto.unit ?? 1;
  const stick = boneId === null ? undefined : boneSticksOf(proto, {}).find((item) => item.id === boneId);
  const frame =
    stick === undefined
      ? { x: 0, y: 0, ang: 0 }
      : { x: stick.x1, y: stick.y1, ang: angleAt({ x: stick.x1, y: stick.y1 }, { x: stick.x2, y: stick.y2 }) };
  const cos = Math.cos((frame.ang * Math.PI) / 180);
  const sin = Math.sin((frame.ang * Math.PI) / 180);
  const dx = point.x - frame.x;
  const dy = point.y - frame.y;
  return { x: (dx * cos + dy * sin) / unit, y: (-dx * sin + dy * cos) / unit };
}

type FigProto = Extract<Prototype, { engine: 'fig' }>;
