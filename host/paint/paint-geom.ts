// B8e · 绘画台的几何：把"素材摆进画布"这件事只算一次
//
// 与 `canvas/view.ts` 分开：那边管"编排时人怎么看片子"（缩放/平移/命中实例），
// 这边只有一份 **static** 适配——素材没有时间轴，画布永远停在静息态。
import type { Box } from '../../contract/types.ts';
import { shapeEdges } from '../../runtime/interpreters/fig-topo.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { boneSticksOf, boneTreeOf } from '../../runtime/bones.ts';
import type { Stick } from '../../runtime/bones.ts';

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
export function parentWorldAng(proto: Prototype, bone: string): number {
  if (proto.engine !== 'fig') return 0;
  const nodes = boneTreeOf(proto);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let cursor = byId.get(bone)?.parent ?? null;
  let sum = 0;
  // 树的深度有限，但坏数据成环时别死循环：走满一圈就停。
  for (let guard = 0; cursor !== null && guard < nodes.length; guard += 1) {
    const node = byId.get(cursor);
    if (node === undefined) break;
    sum += node.ang;
    cursor = node.parent;
  }
  return sum;
}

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

export function partHandlesOf(proto: FigProto, partId: string): PartHandles | null {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined || (part.rot ?? 0) !== 0) return null;
  const unit = proto.unit ?? 1;
  const stick = part.bone === undefined ? undefined : boneSticksOf(proto, {}).find((item) => item.id === part.bone);
  const frame = stick === undefined ? { x: 0, y: 0, ang: 0 } : { x: stick.x1, y: stick.y1, ang: angleAt({ x: stick.x1, y: stick.y1 }, { x: stick.x2, y: stick.y2 }) };
  const cos = Math.cos((frame.ang * Math.PI) / 180);
  const sin = Math.sin((frame.ang * Math.PI) / 180);
  const { x, y, w, h } = part.box;
  const corners = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ].map((point) => {
    const px = point.x * unit;
    const py = point.y * unit;
    return { x: frame.x + px * cos - py * sin, y: frame.y + px * sin + py * cos };
  });
  const toLocal = (point: { x: number; y: number }): { x: number; y: number } => {
    const dx = point.x - frame.x;
    const dy = point.y - frame.y;
    return { x: (dx * cos + dy * sin) / unit, y: (-dx * sin + dy * cos) / unit };
  };
  const toWorld = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const px = point.x * unit;
    const py = point.y * unit;
    return { x: frame.x + px * cos - py * sin, y: frame.y + px * sin + py * cos };
  };
  const shapePaint = part.paint.type === 'shape' ? part.paint : null;
  const raw = shapePaint !== null && shapePaint.path === undefined && shapePaint.points !== undefined ? shapePaint.points : null;
  const edges = shapePaint !== null && raw !== null ? shapeEdges(shapePaint) : null;
  const faces = shapePaint !== null && raw !== null ? (shapePaint.faces ?? []) : null;
  return {
    corners,
    toLocal,
    toWorld,
    points: raw === null ? null : raw.map(([px, py]) => toWorld({ x: px, y: py })),
    local: raw,
    edges,
    faces,
    boxFrom: (index, point) => {
      const fixed = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }][(index + 2) % 4]!;
      const moving = toLocal(point);
      const x0 = Math.min(fixed.x, moving.x);
      const y0 = Math.min(fixed.y, moving.y);
      return {
        x: round1(x0),
        y: round1(y0),
        w: Math.max(1, round1(Math.abs(moving.x - fixed.x))),
        h: Math.max(1, round1(Math.abs(moving.y - fixed.y))),
      };
    },
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 画布上拖出的两点（世界）→ 某根骨局部里的正盒。
 * 与 `partHandlesOf` 的 `toLocal` 同一条逆变换；骨为空 = 世界局部。
 * 创建矩形时用：新部件的点集必须落在它将要绑的那根骨的坐标里。
 */
export function boneLocalBoxOf(
  proto: FigProto,
  boneId: string | null,
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): Box {
  const unit = proto.unit ?? 1;
  const stick = boneId === null ? undefined : boneSticksOf(proto, {}).find((item) => item.id === boneId);
  const frame =
    stick === undefined
      ? { x: 0, y: 0, ang: 0 }
      : { x: stick.x1, y: stick.y1, ang: angleAt({ x: stick.x1, y: stick.y1 }, { x: stick.x2, y: stick.y2 }) };
  const cos = Math.cos((frame.ang * Math.PI) / 180);
  const sin = Math.sin((frame.ang * Math.PI) / 180);
  const toLocal = (point: { readonly x: number; readonly y: number }): { x: number; y: number } => {
    const dx = point.x - frame.x;
    const dy = point.y - frame.y;
    return { x: (dx * cos + dy * sin) / unit, y: (-dx * sin + dy * cos) / unit };
  };
  const p1 = toLocal(a);
  const p2 = toLocal(b);
  const x0 = Math.min(p1.x, p2.x);
  const y0 = Math.min(p1.y, p2.y);
  return {
    x: round1(x0),
    y: round1(y0),
    w: Math.max(1, round1(Math.abs(p2.x - p1.x))),
    h: Math.max(1, round1(Math.abs(p2.y - p1.y))),
  };
}

type FigProto = Extract<Prototype, { engine: 'fig' }>;
