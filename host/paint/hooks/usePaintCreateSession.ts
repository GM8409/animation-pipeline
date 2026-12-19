// 创建的宿主状态：待定实例 + 每类选项 + 完成 / 取消。
//
// 待定实例只在 React 里存在，`proto.json` 到「完成」才写；「取消」直接丢，不在撤销栈留空记录。
// `pendingRef` 是同步真相：参考图纹理异步提取完成后，紧接着点「完成」也要拿到带纹理的最新待定件。
import { useRef, useState } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEditHandle } from './useBoneEdit.ts';
import { CREATE_DEFAULTS } from '../ops/paint-create.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import { nameNewPart, nextPartIdOf, rebuildPending, reboxPending, rotatePending, scalePending, withPendingPart } from '../ops/paint-pending.ts';
import type { CreateSource, PendingCreate } from '../ops/paint-pending.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';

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
  const [pending, setPendingState] = useState<PendingCreate | null>(null);
  const pendingRef = useRef<PendingCreate | null>(null);
  const writePending = (next: PendingCreate | null): void => {
    pendingRef.current = next;
    setPendingState(next);
  };

  const setCreateOpt = (tool: PaintCreateTool, next: CreateOptions): void => {
    const prevOpts = createOpts[tool];
    const merged = { ...prevOpts, ...next };
    setCreateOpts((prev) => ({ ...prev, [tool]: { ...prev[tool], ...next } }));
    const cur = pendingRef.current;
    if (cur !== null && cur.source.tool === tool) writePending(rebuildPending(cur, merged));
  };

  const beginPending = (shape: NewShapePart, boneId: string | null, source: CreateSource): string | null => {
    if (baseScene.current === null || baseScene.found === null || baseScene.found.proto.engine !== 'fig') return null;
    const proto = baseScene.found.proto;
    // 选中参考图层时落件回退到缺省绘画层：参考层只放图片，不进部件。
    const target = paintLayerIdOf(proto, layer) ?? 'layer1';
    if (proto.layers?.find((item) => item.id === target)?.locked === true) return null;
    const id = nextPartIdOf(proto.parts.map((item) => item.id));
    writePending({ id, material: baseScene.current, bone: boneId, layer: target, part: nameNewPart(shape, proto.parts), source });
    pickPart(id);
    return id;
  };

  /** 返回是否写盘成功：`PAINTLAB.create(...).commit()` 要能等到"服务端真的收下"。 */
  const commitPending = (): Promise<boolean> => {
    const cur = pendingRef.current;
    if (cur === null) return Promise.resolve(false);
    return bones.edit(cur.material, { k: 'partAdd', id: cur.id, bone: cur.bone, ...(cur.layer === undefined ? {} : { layer: cur.layer }), ...cur.part }).then((ok) => {
      if (!ok) return false;
      if (pendingRef.current?.id === cur.id) writePending(null);
      pickPart(cur.id);
      return true;
    });
  };

  const cancelPending = (): void => {
    const cur = pendingRef.current;
    if (cur === null) return;
    if (part === cur.id) pickPart(null);
    writePending(null);
  };

  const pendingScene = pending !== null && pending.material === baseScene.current && baseScene.found !== null
    ? { ...baseScene, found: { ...baseScene.found, proto: withPendingPart(baseScene.found.proto, pending) } }
    : baseScene;

  const updatePending = (id: string, transform: (prev: PendingCreate) => PendingCreate): boolean => {
    const cur = pendingRef.current;
    if (cur === null || cur.id !== id) return false;
    writePending(transform(cur));
    return true;
  };
  const movePendingBox = (id: string, box: Box): boolean => updatePending(id, (prev) => reboxPending(prev, box));
  const rotatePendingPart = (id: string, deg: number, origin: readonly [number, number]): boolean =>
    updatePending(id, (prev) => rotatePending(prev, deg, origin));
  const scalePendingPart = (id: string, factor: number, origin: readonly [number, number]): boolean =>
    updatePending(id, (prev) => scalePending(prev, factor, origin));

  return {
    createOpts, setCreateOpt, pending, setPending: writePending, updatePending, beginPending, commitPending, cancelPending,
    pendingScene, movePendingBox, rotatePendingPart, scalePendingPart,
  };
}