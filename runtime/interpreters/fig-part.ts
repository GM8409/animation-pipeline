// B8e · 部件的"形"：量盒子、改盒子/圆角（从 fig.ts 切出来的一块）
//
// 为什么单独成文件：它是对象态在绘画台上唯一能改的东西（draw 的 `shape` 属性面板：x/y/w/h、
// radius），与"骨链怎么解算"（fig-frames.ts）、"整张 fig 怎么画"（fig.ts）本来就能分开读。
// 仍在 `runtime/interpreters/` 下，`check-layers` 认这个前缀；切文件不等于多一层。
import type { Box } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { cornersOf, frameOfPart, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';
import { meshBoxOf } from './fig-shape.ts';
import round4 from '../round.ts';

/** 每个部件的世界 AABB（骨链变换 + 部件自转后的外接盒）。 */
export function partBoxesOf(
  proto: FigProto,
  pose: Pose,
): readonly { readonly id: string; readonly box: Box }[] {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);
  return proto.parts.map((part) => {
    const frame = frameOfPart(frames, part);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [px, py] of cornersOf(part, frame, unit)) {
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
  | { readonly k: 'radius'; readonly part: string; readonly radius: number }
  /** 拖点：点集是几何权威，`box` 由新点集重算。这一版只允许同数量替换（增删点要重排面环）。 */
  | { readonly k: 'points'; readonly part: string; readonly points: readonly (readonly [number, number])[] }
  /** 新建一块矩形几何（四角四点 + 一个面）；`bone` 空 = 不挂骨。 */
  | { readonly k: 'partAdd'; readonly id: string; readonly box: Box; readonly bone: string | null };

export function editPartOf(proto: FigProto, edit: PartEdit): FigProto {
  if (edit.k === 'partAdd') return addPartOf(proto, edit);
  if (edit.k === 'points') return setPointsOf(proto, edit);
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (edit.k === 'box') {
    if (!(edit.box.w > 0) || !(edit.box.h > 0)) {
      throw new Error(`部件盒必须宽高为正，收到 ${edit.box.w}×${edit.box.h}`);
    }
    if (target.paint.type === 'shape' && target.paint.path !== undefined) {
      throw new Error(`部件 "${edit.part}" 是 path 画法：改盒不知道该怎么改路径，先不给这个入口`);
    }
    const parts = proto.parts.map((part, i) => {
      if (i !== index) return part;
      // 有显式点集：整组点按旧盒 → 新盒做一次仿射缩放，形状（含圆角）保持不变。
      // 只改 box 不改点，会立刻变成"画在这里、选中框在那里"。
      if (part.paint.type === 'shape' && part.paint.points !== undefined) {
        const old = part.box;
        const sx = edit.box.w / old.w;
        const sy = edit.box.h / old.h;
        const points = part.paint.points.map(([px, py]): [number, number] => [
          edit.box.x + (px - old.x) * sx,
          edit.box.y + (py - old.y) * sy,
        ]);
        return { ...part, box: edit.box, paint: { ...part.paint, points } };
      }
      return { ...part, box: edit.box };
    });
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

/**
 * 拖点：替换点集，并从新点集重算 `box`（点集是几何权威，box 只是派生缓存）。
 *
 * 这一版只收**同数量**替换：点索引被 `faces/wires` 引用，增删点要同时重排面环
 * （draw 的 `doc/remap.js` / `topo.js`），等拓扑操作接进来再放开。
 * 有自转的部件也不收：`drawFig` 绕 `box` 中心转，点一动中心就动，整块会跟着漂；
 * draw 有独立的 `pivot`，我们还没有这个字段。
 */
function setPointsOf(proto: FigProto, edit: { readonly part: string; readonly points: readonly (readonly [number, number])[] }): FigProto {
  const index = proto.parts.findIndex((part) => part.id === edit.part);
  if (index < 0) throw new Error(`原型里没有部件 "${edit.part}"`);
  const target = proto.parts[index]!;
  if (target.paint.type !== 'shape' || target.paint.path !== undefined || target.paint.points === undefined) {
    throw new Error(`部件 "${edit.part}" 没有可编辑的最终点集：先把紧凑矩形展开成 points`);
  }
  if ((target.rot ?? 0) !== 0) {
    throw new Error(`部件 "${edit.part}" 带自转：点一动包围盒中心就动，先归零自转再拖点`);
  }
  if (edit.points.length !== target.paint.points.length) {
    throw new Error(`点编辑暂不增删点（${target.paint.points.length} → ${edit.points.length}）：拓扑操作还没接`);
  }
  const points = edit.points.map(([x, y]): [number, number] => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('点的坐标必须是有限数');
    return [round4(x), round4(y)];
  });
  const box = meshBoxOf(points);
  if (!(box.w > 0) || !(box.h > 0)) {
    throw new Error(`点集退化成零宽/零高（${box.w}×${box.h}）：盒必须宽高为正`);
  }
  const nextBox = { x: round4(box.x), y: round4(box.y), w: round4(box.w), h: round4(box.h) };
  const parts = proto.parts.map((part, i) =>
    i === index ? { ...part, box: nextBox, paint: { ...part.paint, points } } : part,
  );
  return { ...proto, parts };
}

/** 新建一块矩形：四角 + 一个面，`box` 是它的骨局部包围盒。 */
function addPartOf(proto: FigProto, edit: { readonly id: string; readonly box: Box; readonly bone: string | null }): FigProto {
  if (!(edit.box.w > 0) || !(edit.box.h > 0)) {
    throw new Error(`新部件盒必须宽高为正，收到 ${edit.box.w}×${edit.box.h}`);
  }
  if (proto.parts.some((part) => part.id === edit.id)) {
    throw new Error(`部件 id "${edit.id}" 已经存在`);
  }
  if (edit.bone !== null && !proto.bones.some((bone) => bone.id === edit.bone)) {
    throw new Error(`原型里没有骨 "${edit.bone}"`);
  }
  const { x, y, w, h } = edit.box;
  const points: [number, number][] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const part: Part = {
    id: edit.id,
    name: `矩形 ${proto.parts.length + 1}`,
    ...(edit.bone === null ? {} : { bone: edit.bone }),
    box: edit.box,
    paint: {
      type: 'shape',
      points,
      faces: [{ loop: [0, 1, 2, 3] }],
      fill: '#e8e8ef',
      stroke: '#1c2431',
      lineWidth: 1,
    },
  };
  return { ...proto, parts: [...proto.parts, part] };
}
