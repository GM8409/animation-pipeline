// B1c · 一帧：账本 → 求值 → 量盒子 → 画 → 一个 hash（arch-1.7 D10 / D11）
//
// 顺序不能换：先 `measure` 再 `draw`。盒子是位置的派生量，而 `draw` 要用它；
// 反过来（先画再量）就会出现"画在 A、盒子在 B"，而选中框只在特定缩放下偏 2 px。
//
// `frameAt` 与 `render` 是同一个计算的两种出口（D11：编辑态是参数，不是第二套渲染器）：
//   frameAt → FrameInfo（不强求画布）；render → 像素（不强求 hash 之外的东西）。
import type { Box, DrawCall, FrameInfo, InstanceView, Material, Raster } from '../contract/types.ts';
import type { Clip } from '../contract/schema/clip.ts';
import type { Project } from '../contract/schema/project.ts';
import type { Prototype } from '../contract/schema/prototype.ts';
import { buildLedger } from './ledger.ts';
import type { Ledger } from './ledger.ts';
import { evaluateAt } from './evaluate.ts';
import type { InstanceState } from './evaluate.ts';
import { callHashOf } from './hash.ts';
import { layoutOf, toScreen } from './framing.ts';
import type { Layout } from './framing.ts';
import { createMaterial } from './interpreters/registry.ts';
import type { MaterialDeps } from './interpreters/registry.ts';
import { assertNoConflicts } from './conflict.ts';
import { assertSlots, slotsOf } from './slots.ts';
import round4 from './round.ts';

export interface Stage {
  readonly project: Project;
  readonly clips: readonly Clip[];
  /** 原型名（`kind`）→ 素材。名字是实例与原型之间唯一的键。 */
  readonly materials: ReadonlyMap<string, Material>;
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

  for (const clip of clips) {
    if (clip.cam.keys.length > 1) {
      throw new Error(
        `clip "${clip.id}" 有 ${clip.cam.keys.length} 个取景关键帧：推拉摇在 B4（arch-3 F4）`,
      );
    }
    // 冲突与落点都在加载期查一次：它们只跟 clip + project 有关，与 t 无关（B2）。
    assertNoConflicts(clip);
    assertSlots(clip, slotsOf(project));
    for (const behavior of clip.behaviors) {
      if (behavior.action !== 'appear') continue;
      const proto = behavior.params.proto;
      if (typeof proto === 'string' && !materials.has(proto)) {
        throw new Error(
          `clip "${clip.id}" 的行为 "${behavior.bid}" 让实例 "${behavior.id}" 用原型 "${proto}"，` +
            '但工程里没有这个原型：出生必须点名一份存在的素材',
        );
      }
    }
  }

  return { project, clips, materials };
}

/** 时间 t 落在哪一段的哪一刻。超出末尾就停在最后一帧——播放器不该因为多按一次而炸。 */
export function clipAt(stage: Stage, t: number): { clip: Clip; local: number } {
  let start = 0;
  for (const clip of stage.clips) {
    if (t < start + clip.duration || clip === stage.clips[stage.clips.length - 1]) {
      return { clip, local: Math.max(0, Math.min(t - start, clip.duration)) };
    }
    start += clip.duration;
  }
  throw new Error('工程里没有任何 clip：没有段就没有画面');
}

/** 这一刻的账本。每次重建，不许跨帧复用（todo-2 已知坑 2）。 */
export function ledgerOf(stage: Stage, t: number): Ledger {
  return buildLedger(clipAt(stage, t).clip);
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
  const provisional: InstanceView = {
    id: state.id,
    proto: state.proto,
    at: state.at,
    structure: {},
    content: state.content,
    box: provisionalBox,
    alpha: state.alpha,
    focus: state.focus,
    z: 0,
    spec: {},
  };
  calls.push({
    proto: state.proto,
    entry: 'measure',
    id: state.id,
    args: [{ box: provisionalBox, spec: {} }],
  });

  const local = material.measure === undefined ? { x: 0, y: 0, w: state.size.w, h: state.size.h } : material.measure(provisional);
  const box: Box = {
    x: round4(state.at.x + local.x),
    y: round4(state.at.y + local.y),
    w: round4(local.w),
    h: round4(local.h),
  };

  return { ...provisional, box };
}

/** 这一帧的全部调用与实例快照。纯函数：同一 (stage, t, edit) 永远同一结果。 */
export function frameAt(
  stage: Stage,
  t: number,
  opts: { readonly edit?: boolean } = {},
): FrameInfo {
  const { clip, local } = clipAt(stage, t);
  const ledger = buildLedger(clip);
  const states = evaluateAt(ledger, local, { ...opts, slots: slotsOf(stage.project) });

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
          z: view.z,
          structure: view.structure,
          content: view.content,
          spec: view.spec,
        },
      ],
    });
  }

  return { t, callHash: callHashOf(calls), calls, instances };
}

/** 一帧的取景：B1 只有单关键帧，多 key 在 buildStage 就被拒了。 */
export function layoutFor(stage: Stage, t: number): Layout {
  const { clip } = clipAt(stage, t);
  const key = clip.cam.keys[0];
  if (key === undefined) throw new Error(`clip "${clip.id}" 没有取景关键帧`);
  return layoutOf(key.rect, stage.project.output);
}

/**
 * 画这一帧。画布是 `Raster`（contract 里的最小面），所以这一层碰不到 `document`，
 * 测试可以喂一个记录器，浏览器侧喂一个 2D context 的适配器（host/components）。
 */
export function render(
  stage: Stage,
  raster: Raster,
  t: number,
  opts: { readonly edit?: boolean } = {},
): FrameInfo {
  const frame = frameAt(stage, t, opts);
  const { clip } = clipAt(stage, t);
  const layout = layoutFor(stage, t);
  const camRect = clip.cam.keys[0]?.rect;
  if (camRect === undefined) throw new Error(`clip "${clip.id}" 没有取景关键帧`);

  raster.save();
  // 世界 → 画布：先平移到 letterbox 的偏移，再按取景原点平移，最后统一缩放。
  raster.translate(layout.x - camRect.x * layout.scale, layout.y - camRect.y * layout.scale);
  raster.scale(layout.scale);

  for (const view of frame.instances) {
    const material = stage.materials.get(view.proto);
    if (material === undefined) continue;
    raster.save();
    raster.alpha(view.alpha);
    material.draw(raster, view);
    raster.restore();
  }
  raster.restore();

  return frame;
}

/** 把一个世界盒换算到画布像素：命中测试与选中框用（B3），B1 只把它一起交给调用方。 */
export function screenBoxOf(stage: Stage, t: number, box: Box): Box {
  const { clip } = clipAt(stage, t);
  const camRect = clip.cam.keys[0]?.rect;
  if (camRect === undefined) throw new Error(`clip "${clip.id}" 没有取景关键帧`);
  const shot = toScreen(box, camRect, layoutFor(stage, t));
  return { x: round4(shot.x), y: round4(shot.y), w: round4(shot.w), h: round4(shot.h) };
}
