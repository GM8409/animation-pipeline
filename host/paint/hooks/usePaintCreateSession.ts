// 创建的宿主状态：待定实例 + 每类选项 + 完成 / 取消。
//
// 待定实例只在 React 里存在，`proto.json` 到「完成」才写；「取消」直接丢，不在撤销栈留空记录。
import { useState } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEditHandle } from './useBoneEdit.ts';
import { CREATE_DEFAULTS } from '../ops/paint-create.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import { nameNewPart, nextPartIdOf, rebuildPending, reboxPending, rotatePending, scalePending, withPendingPart } from '../ops/paint-pending.ts';
import type { CreateSource, PendingCreate } from '../ops/paint-pending.ts';

interface SceneLike {
  readonly current: string | null;
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
}

export function usePaintCreateSession<T extends SceneLike>(
  baseScene: T,
  bones: BoneEditHandle,
  part: string | null,
  pickPart: (part: string | null) => void,
  layer: string | null,
) {
  const [createOpts, setCreateOpts] = useState(CREATE_DEFAULTS);
  const [pending, setPending] = useState<PendingCreate | null>(null);

  const setCreateOpt = (tool: PaintCreateTool, next: CreateOptions): void => {
    const merged = { ...createOpts[tool], ...next };
    setCreateOpts((prev) => ({ ...prev, [tool]: { ...prev[tool], ...next } }));
    setPending((prev) => (prev !== null && prev.source.tool === tool ? rebuildPending(prev, merged) : prev));
  };

  const beginPending = (shape: NewShapePart, boneId: string | null, source: CreateSource): string | null => {
    if (baseScene.current === null || baseScene.found === null || baseScene.found.proto.engine !== 'fig') return null;
    const proto = baseScene.found.proto;
    const target = layer ?? proto.layers?.[0]?.id ?? 'layer1';
    if (proto.layers?.find((item) => item.id === target)?.locked === true) return null;
    const id = nextPartIdOf(proto.parts.map((item) => item.id));
    setPending({ id, material: baseScene.current, bone: boneId, ...(layer === null ? {} : { layer }), part: nameNewPart(shape, proto.parts), source });
    pickPart(id);
    return id;
  };

  /** 返回是否写盘成功：`PAINTLAB.create(...).commit()` 要能等到"服务端真的收下"。 */
  const commitPending = (): Promise<boolean> => {
    if (pending === null) return Promise.resolve(false);
    return bones.edit(pending.material, { k: 'partAdd', id: pending.id, bone: pending.bone, ...(pending.layer === undefined ? {} : { layer: pending.layer }), ...pending.part }).then((ok) => {
      if (!ok) return false;
      setPending(null);
      pickPart(pending.id);
      return true;
    });
  };

  const cancelPending = (): void => {
    if (pending === null) return;
    if (part === pending.id) pickPart(null);
    setPending(null);
  };

  const pendingScene = pending !== null && pending.material === baseScene.current && baseScene.found !== null
    ? { ...baseScene, found: { ...baseScene.found, proto: withPendingPart(baseScene.found.proto, pending) } }
    : baseScene;

  const updatePending = (id: string, transform: (prev: PendingCreate) => PendingCreate): boolean => {
    if (pending === null || pending.id !== id) return false;
    setPending((prev) => (prev !== null && prev.id === id ? transform(prev) : prev));
    return true;
  };
  const movePendingBox = (id: string, box: Box): boolean => updatePending(id, (prev) => reboxPending(prev, box));
  const rotatePendingPart = (id: string, deg: number, origin: readonly [number, number]): boolean =>
    updatePending(id, (prev) => rotatePending(prev, deg, origin));
  const scalePendingPart = (id: string, factor: number, origin: readonly [number, number]): boolean =>
    updatePending(id, (prev) => scalePending(prev, factor, origin));

  return { createOpts, setCreateOpt, pending, setPending, beginPending, commitPending, cancelPending, pendingScene, movePendingBox, rotatePendingPart, scalePendingPart };
}
