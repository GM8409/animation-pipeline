// B4b · 改取景关键帧（纯函数，落盘之前唯一该改数据的地方）
//
// 与 `host/app/patch.ts` 的 `patchBehavior` 同一条纪律：不排序（顺序是文件里写的样子，
// 加载期已保证递增），改完自己把 schema 会拒的形状断在本地——早报一条中文错，
// 比等 `/op` 回 400 再回头猜省事。
//
// 2026-12-14：cam 变成 `channels` 里的一条之后，这里不再拼 `{ cam: { keys } }`，
// 一律走 `runtime/channels.ts` 的读口；块比原来多一个 `bid`（轨道上要能单独选中 / 撤销）。
import type { Clip } from '../../contract/schema/clip.ts';
import type { CamBlock } from '../../contract/schema/channel.ts';
import type { Box } from '../../contract/types.ts';
import { camBlocksOf, withCamBlocks } from '../../runtime/channels.ts';
import round4 from '../../runtime/round.ts';

const snap = (rect: Box): Box => ({
  x: round4(rect.x),
  y: round4(rect.y),
  w: round4(rect.w),
  h: round4(rect.h),
});

const assertRect = (rect: Box): void => {
  if (!(rect.w > 0) || !(rect.h > 0)) {
    throw new Error(`取景矩形的宽高必须为正：${rect.w}×${rect.h}（拖到零宽等于画面消失）`);
  }
};

const assertAt = (at: number): void => {
  if (!Number.isFinite(at) || at < 0) throw new Error(`关键帧的 at 必须是 ≥ 0 的数：${at}`);
};

const indexOfAt = (clip: Clip, at: number): number => camBlocksOf(clip).findIndex((block) => block.at === at);

/** 新块的 bid：`k<at>`，撞了就加序号。`at` 在本轨唯一，所以正常情况一次命中。 */
function bidFor(clip: Clip, at: number): string {
  const taken = new Set(camBlocksOf(clip).map((block) => block.bid));
  const base = `k${at}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/**
 * 改一个关键帧的矩形。**`at` 不动**——拖视口拖的是"从哪看"，不是"什么时候切"。
 * 改时间归关键帧轨，两件事分开才不会出现"拖一下画面、关键帧时间也跑了"。
 */
export function patchCamKey(clip: Clip, at: number, rect: Box): Clip {
  const index = indexOfAt(clip, at);
  if (index === -1) {
    throw new Error(`clip "${clip.id}" 在 ${at}s 没有取景关键帧：它被删了，还是时刻对不上`);
  }
  assertRect(rect);
  const blocks = camBlocksOf(clip).map((block, i) => (i === index ? { ...block, rect: snap(rect) } : block));
  return withCamBlocks(clip, blocks);
}

/** 在 `at` 插一个关键帧。同 `at` 直接拒——两个 key 在同一刻，画面取哪一个都是猜。 */
export function addCamKey(clip: Clip, at: number, rect: Box): Clip {
  assertAt(at);
  assertRect(rect);
  if (indexOfAt(clip, at) !== -1) throw new Error(`clip "${clip.id}" 在 ${at}s 已有关键帧`);

  const next: CamBlock = { bid: bidFor(clip, round4(at)), at: round4(at), rect: snap(rect) };
  // 插在第一个更晚的 key 之前：保持文件的递增顺序，不整体重排（重排会让 diff 变噪音）。
  const blocks = [...camBlocksOf(clip)];
  const index = blocks.findIndex((block) => block.at > next.at);
  blocks.splice(index === -1 ? blocks.length : index, 0, next);
  return withCamBlocks(clip, blocks);
}

/** 删一个关键帧。**至少留一个**：没有关键帧就没有画面，schema 也这么收。 */
export function delCamKey(clip: Clip, at: number): Clip {
  const index = indexOfAt(clip, at);
  if (index === -1) throw new Error(`clip "${clip.id}" 在 ${at}s 没有取景关键帧`);
  const blocks = camBlocksOf(clip);
  if (blocks.length <= 1) throw new Error('只剩一个取景关键帧：删掉就没有画面了');
  return withCamBlocks(clip, blocks.filter((_, i) => i !== index));
}

/**
 * `local` 这一刻"正在被编辑的是哪个 key"：`at ≤ local` 的最后一个；都更晚就用第一个。
 * 编辑单位是 key 不是时刻——拖视口只影响一个 key，具体是哪一个是这个函数回答的。
 */
export function keyAtOf(clip: Clip, local: number): number {
  const blocks = camBlocksOf(clip);
  const first = blocks[0];
  if (first === undefined) throw new Error(`clip "${clip.id}" 没有取景关键帧`);
  let chosen = first.at;
  for (const block of blocks) {
    if (block.at <= local) chosen = block.at;
  }
  return chosen;
}
