// B1c · 一帧：账本 → 求值 → 量盒子 → 画 → 一个 hash（arch-1.7 D10 / D11）
//
// 顺序不能换：先 `measure` 再 `draw`。盒子是位置的派生量，而 `draw` 要用它；
// 反过来（先画再量）就会出现"画在 A、盒子在 B"，而选中框只在特定缩放下偏 2 px。
//
// `frameAt` 与 `render` 是同一个计算的两种出口（D11：编辑态是参数，不是第二套渲染器）：
//   frameAt → FrameInfo（不强求画布）；render → 像素（不强求 hash 之外的东西）。
import type { Box, DrawCall, FrameInfo, InstanceView, Material, Raster } from '../contract/types.ts';
import type { Clip } from '../contract/schema/clip.ts';
import type { Behavior } from '../contract/schema/behavior.ts';
import type { Project } from '../contract/schema/project.ts';
import type { Prototype } from '../contract/schema/prototype.ts';
import { IMPLEMENTED_VERBS } from '../contract/schema/verbs.ts';
import { buildLedger } from './ledger.ts';
import { evaluateAt } from './evaluate.ts';
import type { InstanceState } from './evaluate.ts';
import { frameHashOf } from './hash.ts';
import { camAt } from './cam.ts';
import { seedsOf } from './carry.ts';
import { drawArrows } from './annotate.ts';
import { seamFadeOf } from './seam.ts';
import { camBlocksOf, textBlocksOf } from './channels.ts';
import { layoutOf, parallaxCam, toScreen } from './framing.ts';
import type { Layout } from './framing.ts';
import { createMaterial } from './interpreters/registry.ts';
import type { MaterialDeps } from './interpreters/registry.ts';
import { assertNoConflicts } from './conflict.ts';
import { assertMarks, marksOf } from './marks.ts';
import { drawSubs } from './subs.ts';
import round4 from './round.ts';
import { rotatePoint } from './angle.ts';

export interface Stage {
  readonly project: Project;
  readonly clips: readonly Clip[];
  /** 原型名（`kind`）→ 素材。名字是实例与原型之间唯一的键。 */
  readonly materials: ReadonlyMap<string, Material>;
  /**
   * 原型原文。素材只要"量与画"，但骨架态要把骨链叠在画布上——那是引擎几何，
   * 不是 `Material` 的面（B7c），所以原样留一份给编辑器层按 `kind` 查。
   */
  readonly prototypes: readonly Prototype[];
}

/**
 * 这条行为点了哪些骨名（只对有骨名的动词）。
 *
 * 两类都要查：`pose:<骨>` 的骨名藏在 action 里，`derive` 的 from/to 在参数里。
 * 查的理由同一条：名字写错时求值只会往 `structure` 里塞一个没人读的键——画面不变、也不报错。
 */
function bonesOf(behavior: Behavior): readonly string[] | null {
  if (behavior.action === 'derive') {
    const params = IMPLEMENTED_VERBS.derive.parse(behavior.params);
    return [params.from, params.to];
  }
  if (behavior.action.startsWith('pose:')) return [behavior.action.slice('pose:'.length)];
  return null;
}

/**
 * 建台：把登记的每个原型变成素材，同时把"文档里写了但画不出来"的东西拦在加载期（D1）：
 *   · `appear.params.proto` 必须能在素材表里找到；
 *   · 一个 clip 的多关键帧取景要 B4，B1 直接拒。
 */
export async function buildStage(
  project: Project,
  clips: readonly Clip[],
  prototypes: readonly Prototype[],
  deps: MaterialDeps = {},
): Promise<Stage> {
  const materials = new Map<string, Material>();
  for (const proto of prototypes) {
    if (materials.has(proto.kind)) {
      throw new Error(`原型名 "${proto.kind}" 重复：实例靠这个名字找素材，重名等于有两个答案`);
    }
    materials.set(proto.kind, await createMaterial(proto, deps));
  }

  // 实例 id → 原型名。**跨段累加**：carry（`clip.entry`）的实例在本段没有 appear，
  // 它的原型要回到上游那一段的 appear 去找；找不到才是数据错。
  const protoOf = new Map<string, string>();

  for (const clip of clips) {
    // 冲突与落点都在加载期查一次：它们只跟 clip + project 有关，与 t 无关（B2）。
    assertNoConflicts(clip);
    assertMarks(clip, marksOf(project));
    for (const behavior of clip.behaviors) {
      if (behavior.action !== 'appear') continue;
      const proto = behavior.params.proto;
      if (typeof proto !== 'string') continue;
      protoOf.set(behavior.id, proto);
      if (!materials.has(proto)) {
        throw new Error(
          `clip "${clip.id}" 的行为 "${behavior.bid}" 让实例 "${behavior.id}" 用原型 "${proto}"，` +
            '但工程里没有这个原型：出生必须点名一份存在的素材',
        );
      }
    }

    // 骨名要在原型的 pose 能力表里：`pose:<骨>` 与 `derive` 的 from/to 都查。
    for (const behavior of clip.behaviors) {
      const bones = bonesOf(behavior);
      if (bones === null) continue;
      const proto = protoOf.get(behavior.id);
      if (proto === undefined) {
        throw new Error(
          `clip "${clip.id}" 的 "${behavior.action}"（${behavior.bid}）改实例 "${behavior.id}"，` +
            '但这个实例在本段没有 appear，前面几段也没有：不知道该去哪个原型上查骨名',
        );
      }
      const material = materials.get(proto);
      for (const bone of bones) {
        if (material?.actions.some((action) => action.name === `pose:${bone}`) === true) continue;
        throw new Error(
          `clip "${clip.id}" 的 "${behavior.action}"（${behavior.bid}）点了骨 "${bone}"，` +
            `但原型 "${proto}" 没有这根骨：写进去只会留在 structure 里，画面不会变`,
        );
      }
    }
  }

  return { project, clips, materials, prototypes };
}

/** 时间 t 落在哪一段的哪一刻。超出末尾就停在最后一帧——播放器不该因为多按一次而炸。 */
export function clipAt(stage: Stage, t: number): { clip: Clip; local: number; index: number } {
  let start = 0;
  for (const [index, clip] of stage.clips.entries()) {
    if (t < start + clip.duration || index === stage.clips.length - 1) {
      return { clip, local: Math.max(0, Math.min(t - start, clip.duration)), index };
    }
    start += clip.duration;
  }
  throw new Error('工程里没有任何 clip：没有段就没有画面');
}

/**
 * 量一个实例：先给一个"出生尺寸"作为临时盒子，量出局部盒，再换成世界盒。
 *
 * 为什么临时盒子不是零：程序化原型的 `measure(box, spec)` 会拿它算（`spark` 往外扩 `len`），
 * 给零就量出零，而屏幕上会少一个本该在那里的实例。
 */
function measureInstance(state: InstanceState, material: Material, calls: DrawCall[]): InstanceView {
  const provisionalBox: Box = {
    x: state.at.x,
    y: state.at.y,
    w: state.size.w,
    h: state.size.h,
  };
  const rot = state.rot ?? 0;
  const provisional: InstanceView = {
    id: state.id,
    proto: state.proto,
    at: state.at,
    structure: state.structure,
    content: state.content,
    box: provisionalBox,
    ...(state.scale === undefined ? {} : { scale: state.scale }),
    ...(rot === 0 ? {} : { rot }),
    alpha: state.alpha,
    focus: state.focus,
    depth: state.depth,
    z: 0,
    spec: {},
    ...(state.relation === null ? {} : { relation: state.relation }),
  };
  calls.push({
    proto: state.proto,
    entry: 'measure',
    id: state.id,
    args: [
      {
        box: provisionalBox,
        structure: state.structure,
        spec: {},
        ...(state.scale === undefined ? {} : { scale: state.scale }),
        ...(rot === 0 ? {} : { rot }),
      },
    ],
  });

  const local = material.measure === undefined ? { x: 0, y: 0, w: state.size.w, h: state.size.h } : material.measure(provisional);
  const box: Box = rot === 0
    ? {
        x: round4(state.at.x + local.x),
        y: round4(state.at.y + local.y),
        w: round4(local.w),
        h: round4(local.h),
      }
    : rotatedBounds(state.at, local, rot);

  return { ...provisional, box, ...(rot === 0 ? {} : { localBox: local }) };
}

/** 绕实例原点旋转后的轴对齐包围盒；`local` 是未旋转局部盒（已含 scale，相对实例原点）。 */
function rotatedBounds(at: { readonly x: number; readonly y: number }, local: Box, rot: number): Box {
  const pts: [number, number][] = [
    [local.x, local.y],
    [local.x + local.w, local.y],
    [local.x + local.w, local.y + local.h],
    [local.x, local.y + local.h],
  ];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [lx, ly] of pts) {
    const p = rotatePoint(lx, ly, rot);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return {
    x: round4(at.x + x0),
    y: round4(at.y + y0),
    w: round4(x1 - x0),
    h: round4(y1 - y0),
  };
}

/** 这一帧的全部调用与实例快照。纯函数：同一 (stage, t, edit, cam) 永远同一结果。 */
export function frameAt(
  stage: Stage,
  t: number,
  opts: { readonly edit?: boolean; readonly cam?: Box } = {},
): FrameInfo {
  const { clip, local, index } = clipAt(stage, t);
  // `cam` 是**编辑态覆盖**（拖视口时的预览）：不写盘、不进 clip，只换这一帧从哪看。
  const camRect = opts.cam ?? camAt(camBlocksOf(clip), local);
  const ledger = buildLedger(clip);
  const marks = marksOf(stage.project);
  // 跨段承接：这一段的初值 = 上一段收尾那一刻（只接 `entry` 点名的，见 `runtime/carry.ts`）。
  // 预算在 `frameAt` 里做，`evaluateAt` 保持"只读一段"——纯函数与 `callHash` 的地基不破。
  const seed = seedsOf(stage.clips, index, marks);
  const states = evaluateAt(ledger, local, { ...opts, marks, seed });

  const calls: DrawCall[] = [];
  const instances: InstanceView[] = [];

  for (const state of states) {
    const material = stage.materials.get(state.proto);
    if (material === undefined) {
      throw new Error(`实例 "${state.id}" 的原型 "${state.proto}" 不在素材表里`);
    }
    const view = measureInstance(state, material, calls);
    instances.push(view);
    calls.push({
      proto: state.proto,
      entry: 'draw',
      id: state.id,
      args: [
        {
          at: view.at,
          box: view.box,
          alpha: view.alpha,
          focus: view.focus,
          depth: view.depth,
          z: view.z,
          structure: view.structure,
          content: view.content,
          spec: view.spec,
          // `point` 写的东西没有渲染面，但必须有 hash 面：有才写键，没有就不写（不塞 `null`）。
          ...(view.relation === undefined ? {} : { relation: view.relation }),
          ...(view.scale === undefined ? {} : { scale: view.scale }),
          ...(view.rot === undefined ? {} : { rot: view.rot }),
        },
      ],
    });
  }

  return { t, callHash: frameHashOf(camRect, calls), calls, instances };
}

/**
 * 这一刻的取景矩形。**唯一的取景出口**：`layoutFor` / `render` / `screenBoxOf` 都从这里取。
 * `override` 只给编辑态预览用（拖视口），落盘前不进 clip。
 */
export function camOf(stage: Stage, t: number, override?: Box): Box {
  if (override !== undefined) return override;
  const { clip, local } = clipAt(stage, t);
  return camAt(camBlocksOf(clip), local);
}

/** 一帧的取景：`camOf` 的矩形 + letterbox。多 key 由 `camAt` 插值，这一层只管输出比例。 */
export function layoutFor(stage: Stage, t: number, cam?: Box): Layout {
  return layoutOf(camOf(stage, t, cam), stage.project.output);
}

/**
 * 画这一帧。画布是 `Raster`（contract 里的最小面），所以这一层碰不到 `document`，
 * 测试可以喂一个记录器，浏览器侧喂一个 2D context 的适配器（host/components）。
 */
export function render(
  stage: Stage,
  raster: Raster,
  t: number,
  opts: {
    readonly edit?: boolean;
    readonly cam?: Box;
    readonly fill?: string;
    /**
     * 只画这些实例（编辑器三态的可见面）。**只影响像素，不影响 frame**：
     * `frameAt` 与 `callHash` 仍按全部实例算，否则基线帧会因为"当时谁被选中"而漂。
     */
    readonly only?: ReadonlySet<string>;
    /**
     * 整体透明度乘数（编辑器用，B7c）：骨架态把实例压淡，骨链才看得见（同 draw 的惯例）。
     * 缺省 1 = 原样；同 `only` 一样**只影响像素**，不进 `frame.alpha`、不进 `callHash`。
     */
    readonly dim?: number;
  } = {},
): FrameInfo {
  const frame = frameAt(stage, t, opts);
  const layout = layoutFor(stage, t, opts.cam);
  const camRect = camOf(stage, t, opts.cam);
  const current = clipAt(stage, t);
  // 视差的基准取景 = 这一段**起始**那个 key 的矩形（数据事实，不受编辑覆盖影响）。
  const base = camAt(camBlocksOf(current.clip), 0);
  // 段尾淡出（`exit.kind='fade'`）：只乘在像素的 alpha 上，不进 `frame`/`callHash`（见 `runtime/seam.ts`）。
  const tone = (opts.dim ?? 1) * seamFadeOf(current.clip, current.local);

  // 先铺底色：视口越出世界时露出的必须是**工程底色**，不是浏览器白（todo-5 验收 5）。
  // 这一笔在 translate 之前、屏幕坐标上画，所以它永远是"整块输出"。
  const fill = opts.fill ?? stage.project.background;
  if (fill !== undefined) {
    raster.save();
    raster.rect(0, 0, layout.out.w, layout.out.h, fill);
    raster.restore();
  }

  // 世界 → 画布：**逐实例**算一次（视差，R5）。depth=1 时每个实例的取景都等于 camRect，
  // 数值上与"一次 setTransform"完全相同；只有 depth<1 的实例会拿到自己的那份取景。
  for (const view of frame.instances) {
    if (opts.only !== undefined && !opts.only.has(view.id)) continue;
    const material = stage.materials.get(view.proto);
    if (material === undefined) continue;
    const pCam = parallaxCam(base, camRect, view.depth);
    const lay = layoutOf(pCam, stage.project.output);
    raster.save();
    raster.translate(lay.x - pCam.x * lay.scale, lay.y - pCam.y * lay.scale);
    raster.scale(lay.scale);
    raster.alpha(view.alpha * tone);
    material.draw(raster, view);
    raster.restore();
  }

  // 标注（`point` 的箭头）画在实例之上、字幕之下：它说的是"看那个人"，压住人就成了挡箭牌。
  // 与实例同一套世界 → 画布变换；取景就是这一帧的 `layout`（标注不做视差：它属于"这一帧的话"）。
  raster.save();
  raster.translate(layout.x - camRect.x * layout.scale, layout.y - camRect.y * layout.scale);
  raster.scale(layout.scale);
  drawArrows(raster, frame.instances, { only: opts.only, alpha: tone });
  raster.restore();

  // 字幕最后画：它是"片子的话"，压在所有实例之上（同 player 的旧口径）。
  // `only` 不管它——那是"只画这些实例"的编辑三态，字幕不属于实例；`dim` 仍要跟着压淡。
  drawSubs(raster, textBlocksOf(current.clip), layout.out, current.local, { alpha: tone });

  return frame;
}

/** 把一个世界盒换算到画布像素：命中测试与选中框用（B3）。取景走 `camOf`，与画面同一个数。 */
export function screenBoxOf(stage: Stage, t: number, box: Box, cam?: Box, depth = 1): Box {
  const rect = parallaxCam(camAt(camBlocksOf(clipAt(stage, t).clip), 0), camOf(stage, t, cam), depth);
  const shot = toScreen(box, rect, layoutOf(rect, stage.project.output));
  return { x: round4(shot.x), y: round4(shot.y), w: round4(shot.w), h: round4(shot.h) };
}
