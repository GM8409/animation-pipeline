// B6c · 造 / 删实例的两个动作（壳只管把它们挂到按钮上）
//
// 为什么不在壳里写：`AppShell` 的硬线是 80 行（check-size），"算位置 + 清选中 + 发命令"
// 三段一进来就超。搬出来还有第二个好处——位置怎么算这件事只有一处，改的时候找得到。
import { clipAt } from '../../../runtime/render.ts';
import { camBlocksOf } from '../../../runtime/channels.ts';
import type { Stage } from '../../../runtime/render.ts';
import type { NewInstance } from '../patch.ts';
import type { Scene } from '../../store/dispatch.ts';
import { dispatchSession } from '../commands.ts';
import { sceneStore } from '../../scene-store.ts';
import { timelineStore } from '../state.ts';
import { useInstanceEdit } from './useInstanceEdit.ts';
import { protoCenter } from '../proto-box.ts';

const ZERO = { x: 0, y: 0 } as const;
/** B4 只有单关键帧取景；多关键帧进来时这里要换成"当前 t 的取景"。 */
const DEFAULT_RECT = { x: -960, y: -540, w: 1920, h: 1080 } as const;

/** 造实例的落点：取景中心扣掉盒心偏移，时间取这一帧在本段里的时刻。 */
function placementOf(stage: Stage, scene: Scene | null, t: number, proto: string): { clipId: string; spec: Omit<NewInstance, 'id'> } {
  const { clip, local } = clipAt(stage, t);
  const found = scene?.prototypes.find((item) => item.kind === proto);
  const center = found === undefined ? ZERO : protoCenter(found);
  const rect = camBlocksOf(clip)[0]?.rect ?? DEFAULT_RECT;
  const spec: Omit<NewInstance, 'id'> = {
    proto,
    x: rect.x + rect.w / 2 - center.x,
    y: rect.y + rect.h / 2 - center.y,
    // **往下取整**到 4 位：`addInstance` 会 `round4` 一次，而 `local` 常是 0.48008 这种数——
    // 往上取整成 0.4801 就比播放头晚 0.0001 秒，人点完"＋card"看到的是一张空画布。
    at: Math.floor(local * 1e4) / 1e4,
  };
  return { clipId: clip.id, spec };
}

/**
 * 造一个实例。写成功后**选中它**（2026-12-16）：不选的话，人点完"＋card"，
 * 右栏还是"点画布上的实例"，想加块得先去图层列表里把刚造的那个找出来——
 * 手测里的感觉是"造了但没造上"。id 要等落盘后才知道（同名会顺延成 card-2），
 * 所以从写回的 clip 末尾取（`addInstance` 把新块追加在最后）。
 */
function landedId(clipId: string): string | undefined {
  const clip = sceneStore.get().scene?.clips.find((item) => item.id === clipId);
  const last = clip?.behaviors[clip.behaviors.length - 1];
  return last?.id;
}

export function useInstanceOps(stage: Stage | null, scene: Scene | null, t: number) {
  const edit = useInstanceEdit();

  const create = (proto: string): void => {
    if (stage === null) return;
    const { clipId, spec } = placementOf(stage, scene, t, proto);
    void edit.create(clipId, spec).then((ok) => {
      const id = ok ? landedId(clipId) : undefined;
      if (id !== undefined) dispatchSession({ k: 'select', id });
    });
  };

  /** 删之前先撤选中：坞上还挂着这个 id 时，删完会拿一个不存在的实例去渲染属性。 */
  const remove = (id: string): void => {
    if (stage === null) return;
    dispatchSession({ k: 'select.clear' });
    void edit.remove(clipAt(stage, t).clip.id, id);
  };

  /**
   * 建组 / 解组（B8c0）：吃当前选中集，段就是"此刻播放头所在的段"。
   * 不解散选中——draw 建完组仍选着整组（`objects.js:244 replaceSelection`），
   * 这里同一条：写回后 scene 重算，`expandGroups` 会把选中集继续锁在组上。
   */
  const group = (mode: 'group' | 'ungroup'): void => {
    if (stage === null) return;
    const ids = timelineStore.get().selection.shapes;
    void edit.group(clipAt(stage, t).clip.id, ids, mode);
  };

  return { create, remove, group, status: edit.status, busy: edit.busy };
}

