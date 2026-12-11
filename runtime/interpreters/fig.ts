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

const DEG = Math.PI / 180;

/** 姿态：`{ 骨id: 增量度 }`；没给就是静息姿态。与 draw 的 `state.pose` 同形（增量、度、不改骨的结构）。 */
type Pose = Readonly<Record<string, number>> | undefined;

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
function framesOf(proto: FigProto, pose: Pose): Map<string, Frame> {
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
export function measureFig(proto: FigProto, pose: Pose): Box {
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
 * 骨架树：按根到叶返回 `{id, parent, depth, len}`。
 *
 * 只给字符串与数字，不给 `Bone`：侧栏要画的是"谁是谁的子"，坞里要改的是 `len` 这一个数。
 * 顺序沿用 `bones` 的书写顺序（schema 已保证父在子前），缩进由 `depth` 决定。
 */
export function figTree(
  proto: FigProto,
): readonly { readonly id: string; readonly parent: string | null; readonly depth: number; readonly len: number }[] {
  const depth = new Map<string, number>();
  return proto.bones.map((bone) => {
    const level = bone.parent === null ? 0 : (depth.get(bone.parent) ?? 0) + 1;
    depth.set(bone.id, level);
    // `len` 是原型里的原值（不含 unit）：坞里给人改的就是这个数，乘过 unit 再显示会改一次漂一次。
    return { id: bone.id, parent: bone.parent, depth: level, len: bone.len };
  });
}

/** 改骨长 / 加子骨：两条都是"结构"，落 proto.json，不落 clip。 */
export type BoneEdit =
  | { readonly k: 'len'; readonly bone: string; readonly len: number }
  | { readonly k: 'add'; readonly parent: string; readonly len?: number };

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
  if (edit.k === 'len') {
    const index = proto.bones.findIndex((bone) => bone.id === edit.bone);
    if (index < 0) throw new Error(`原型里没有骨 "${edit.bone}"`);
    if (!Number.isFinite(edit.len) || edit.len < 0) throw new Error(`骨长必须是有限非负数，收到 ${edit.len}`);
    const old = proto.bones[index]!;
    const bones = proto.bones.map((bone, i) => {
      if (i === index) return { ...bone, len: edit.len };
      // 接在**末端**的直接子骨跟着走：`at` 恰好是旧末端（x = 旧长、y = 0）就挪到新末端。
      // 挂在骨中间的子骨（x < 旧长）不动——它不是"接着长出来"的，跟着动就是把整只臂拽变形。
      if (bone.parent === old.id && bone.at[1] === 0 && bone.at[0] === old.len) {
        return { ...bone, at: [edit.len, 0] as [number, number] };
      }
      return bone;
    });
    return { proto: { ...proto, bones }, bone: edit.bone };
  }

  const parentIndex = proto.bones.findIndex((bone) => bone.id === edit.parent);
  if (parentIndex < 0) throw new Error(`原型里没有骨 "${edit.parent}"`);
  const parent = proto.bones[parentIndex]!;
  const taken = new Set(proto.bones.map((bone) => bone.id));
  const id = freshBoneId(proto, taken);
  const len = edit.len ?? NEW_BONE_LEN;
  // 子骨的 `at` 是父骨局部坐标：沿父骨方向走到它的末端，就是 `[父长, 0]`。
  const born = { id, parent: edit.parent, at: [parent.len, 0] as [number, number], angle: 0, len };
  const at = lastOfSubtree(proto.bones, parentIndex) + 1;
  const bones = [...proto.bones.slice(0, at), born, ...proto.bones.slice(at)];
  return { proto: { ...proto, bones }, bone: id };
}

/** 画一个部件：已经处在它的骨局部坐标系里，只按画法分派。`label` 是实例级文案（content 组）。 */
function paintPart(part: Part, raster: Raster, label: string | undefined): void {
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
      // 实例级文案（`type` 写的 content）优先；没写就用原型自己的（静态文案）。
      // `undefined` 与 `''` 是两件事：前者"没覆盖"，后者"明确画空"。
      const text = label ?? paint.text;
      if (text === '') return;
      const anchorX =
        paint.align === 'center'
          ? box.x + box.w / 2
          : paint.align === 'right'
            ? box.x + box.w
            : box.x;
      raster.text(text, anchorX, box.y + box.h / 2, {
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

  raster.save();
  raster.translate(at.x, at.y);

  for (const part of proto.parts) {
    const frame = frames.get(part.bone);
    if (frame === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);

    raster.save();
    raster.translate(frame.x, frame.y);
    raster.rotate(frame.ang * DEG);
    raster.scale(unit);
    paintPart(part, raster, label);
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
