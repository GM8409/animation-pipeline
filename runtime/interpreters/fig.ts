// B1 · fig 解释器：proto.json → 骨链变换 → 部件绘制 / 盒子 / 派生能力
//
// 引擎私有区（tools/check-layers.mjs 守着）：Bone / Part / Paint 只出现在这里与
// contract/schema/fig.ts。渲染器要的是盒子与像素，不是骨——这条边界让"骨架语义错了"
// 只值得改这一个文件加一份样例，而不是重写变换链。
//
// 纯函数：不读时钟、不读随机、不碰 DOM（Raster 是 contract 里的最小画布面）。
import type { Box, Material, Raster } from '../../contract/types.ts';
import type { FigProto, FigSpec, Part } from '../../contract/schema/fig.ts';
import { FigSpecSchema, PoseActionParamsSchema } from '../../contract/schema/fig.ts';

const DEG = Math.PI / 180;

/**
 * 四位小数——照抄 draw 的 `round4`（anim `core.js`）。
 *
 * 不是为了好看：cos(90°) 给的是 6.12e-17，盒子会变成 `w: 200.00000000000003`。
 * 这个数会进 `callHash`（D10），于是同一帧在两条不同的累加顺序下算出不同的 hash，
 * 而人眼看不出差别——最难查的一类漂。
 */
const round4 = (value: number): number => {
  const rounded = Math.round(value * 1e4) / 1e4;
  // -0 与 0 在 `Object.is` 与深比较里不相等，日志里也会显示成 `-0`。盒子只有一个零。
  return rounded === 0 ? 0 : rounded;
};

/** 一根骨在世界里的位置与朝向（度）。矩阵只是这里的中间表示，不进契约（H1-1）。 */
interface Frame {
  readonly x: number;
  readonly y: number;
  readonly ang: number;
}

/**
 * 骨链变换：静息角 + 姿态增量，沿父链累积。
 *
 * `bone.at` 是**父骨局部坐标**、单位是 `unit` 的倍数（R1），所以先乘 unit 再旋转。
 * 父不在表里说明 schema 的"父先出现"被绕过了；这里直接抛，不静默当根骨。
 */
function framesOf(proto: FigProto, pose: FigSpec['pose']): Map<string, Frame> {
  const unit = proto.unit ?? 1;
  const frames = new Map<string, Frame>();

  for (const bone of proto.bones) {
    const parent = bone.parent === null ? undefined : frames.get(bone.parent);
    if (bone.parent !== null && parent === undefined) {
      throw new Error(`骨 "${bone.id}" 的父 "${bone.parent}" 不在它前面：骨必须按根到叶的顺序写`);
    }

    const baseAng = parent?.ang ?? 0;
    const cos = Math.cos(baseAng * DEG);
    const sin = Math.sin(baseAng * DEG);
    const ax = bone.at[0] * unit;
    const ay = bone.at[1] * unit;

    frames.set(bone.id, {
      x: (parent?.x ?? 0) + ax * cos - ay * sin,
      y: (parent?.y ?? 0) + ax * sin + ay * cos,
      ang: baseAng + bone.angle + (pose?.[bone.id] ?? 0),
    });
  }
  return frames;
}

/** 部件盒子的四角，经骨链变换后的世界坐标。 */
function cornersOf(part: Part, frame: Frame, unit: number): [number, number][] {
  const { x, y, w, h } = part.box;
  const local: [number, number][] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const cos = Math.cos(frame.ang * DEG);
  const sin = Math.sin(frame.ang * DEG);

  return local.map(([lx, ly]) => {
    const px = lx * unit;
    const py = ly * unit;
    return [frame.x + px * cos - py * sin, frame.y + px * sin + py * cos];
  });
}

/**
 * 盒子 = 所有部件经骨链变换后的包围盒并集（H1-3 的 measure：刚体挂骨，不做蒙皮）。
 * 旋转后的部件取四角的外接轴对齐盒，不是原来的宽高。
 */
export function measureFig(proto: FigProto, pose: FigSpec['pose']): Box {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;

  for (const part of proto.parts) {
    const frame = frames.get(part.bone);
    if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);
    for (const [px, py] of cornersOf(part, frame, unit)) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
  }

  if (!Number.isFinite(x0)) throw new Error(`原型 "${proto.kind}" 没有部件，量不出盒子`);
  return {
    x: round4(x0),
    y: round4(y0),
    w: round4(x1 - x0),
    h: round4(y1 - y0),
  };
}

/** 画一个部件：已经处在它的骨局部坐标系里，只按画法分派。 */
function paintPart(part: Part, raster: Raster): void {
  const paint = part.paint;
  const box = part.box;

  switch (paint.type) {
    case 'shape':
      if (paint.path !== undefined) {
        raster.path(paint.path, {
          fill: paint.fill,
          stroke: paint.stroke,
          lineWidth: paint.lineWidth,
        });
        return;
      }
      raster.rect(box.x, box.y, box.w, box.h, paint.fill ?? '#000000', paint.radius);
      return;
    case 'text': {
      const anchorX =
        paint.align === 'center'
          ? box.x + box.w / 2
          : paint.align === 'right'
            ? box.x + box.w
            : box.x;
      raster.text(paint.text, anchorX, box.y + box.h / 2, {
        align: paint.align ?? 'left',
        font: `${paint.fontSize}px sans-serif`,
        color: paint.fill ?? '#000000',
      });
      return;
    }
    default:
      // media 在 createFig 就被拒了；走到这里说明有人绕过了那份检查。
      throw new Error(`部件 "${part.id}" 是 media 画法：B1 的 fig 解释器拿不到像素`);
  }
}

/** 在给定的世界偏移上画出整只原型。偏移由调用方按 `view.box` 与 measure 的差算出。 */
export function drawFig(
  proto: FigProto,
  pose: FigSpec['pose'],
  raster: Raster,
  offset: { readonly dx: number; readonly dy: number },
): void {
  const unit = proto.unit ?? 1;
  const frames = framesOf(proto, pose);

  raster.save();
  raster.translate(offset.dx, offset.dy);

  for (const part of proto.parts) {
    const frame = frames.get(part.bone);
    if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);

    raster.save();
    raster.translate(frame.x, frame.y);
    raster.rotate(frame.ang * DEG);
    raster.scale(unit);
    paintPart(part, raster);
    raster.restore();
  }

  raster.restore();
}

function readSpec(spec: Readonly<Record<string, unknown>>): FigSpec {
  return FigSpecSchema.parse(spec);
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
      params: PoseActionParamsSchema,
    })),
    measure(view) {
      return measureFig(proto, readSpec(view.spec).pose);
    },
    draw(raster, view) {
      const pose = readSpec(view.spec).pose;
      const local = measureFig(proto, pose);
      drawFig(proto, pose, raster, {
        dx: view.box.x - local.x,
        dy: view.box.y - local.y,
      });
    },
  };
}
