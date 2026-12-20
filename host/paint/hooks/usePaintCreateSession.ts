// 创建的宿主状态：待定实例 + 每类选项 + 完成 / 取消。
//
// 待定实例只在 React 里存在，`proto.json` 到「完成」才写；「取消」直接丢，不在撤销栈留空记录。
// `pendingRef` 是同步真相：参考图纹理异步提取完成后，紧接着点「完成」也要拿到带纹理的最新待定件。
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { remapTextureRect } from '../../../runtime/interpreters/fig-texture.ts';
import type { BoneEditHandle } from './useBoneEdit.ts';
import type { PaintRefHandle } from './usePaintRef.ts';
import { CREATE_DEFAULTS } from '../ops/paint-create.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import { nameNewPart, nextPartIdOf, rebuildPending, reboxPending, rotatePending, scalePending, withPendingPart } from '../ops/paint-pending.ts';
import type { CreateSource, PendingCreate } from '../ops/paint-pending.ts';
import { extractRefTexture } from '../ops/paint-ref-texture.ts';
import type { CanvasViewSnapshot } from '../ops/paint-ref-texture.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';

interface SceneLike {
  readonly current: string | null;
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
}

interface RefLike<T> {
  current: T;
}

interface TextureJob {
  readonly id: string;
  readonly promise: Promise<void>;
}

interface PaintCreateFlowDeps<T extends SceneLike> {
  readonly baseScene: T;
  readonly bones: BoneEditHandle;
  readonly part: string | null;
  readonly pickPart: (part: string | null) => void;
  readonly layer: string | null;
  readonly refsRef: RefLike<PaintRefHandle | null>;
  readonly viewRef: RefLike<CanvasViewSnapshot | null>;
  readonly cancelBoneChain: () => void;
}

interface BeginPendingCtx {
  readonly shape: NewShapePart;
  readonly boneId: string | null;
  readonly source: CreateSource;
  readonly createOpts: Record<PaintCreateTool, CreateOptions>;
  readonly refsRef: RefLike<PaintRefHandle | null>;
  readonly viewRef: RefLike<CanvasViewSnapshot | null>;
  readonly setCreateNote: (note: string | undefined) => void;
  readonly updatePending: (id: string, transform: (prev: PendingCreate) => PendingCreate) => boolean;
  readonly rawBeginPending: (shape: NewShapePart, boneId: string | null, source: CreateSource) => string | null;
  readonly textureJobRef: RefLike<TextureJob | null>;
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

/** 创建落件：若创建坞勾了「从参考图提取纹理」，异步抠图上传后补到待定件上（不提前写盘）。 */
function beginPendingWithTexture(ctx: BeginPendingCtx): string | null {
  const { shape, boneId, source, createOpts, refsRef, viewRef, setCreateNote, updatePending, rawBeginPending, textureJobRef } = ctx;
  const id = rawBeginPending(shape, boneId, source);
  if (id === null) return null;
  const closed = source.tool === 'rect' || source.tool === 'circle' || source.tool === 'poly';
  if (!closed || createOpts[source.tool]?.fromRef !== true) return id;
  const boxAt = shape.box;
  const handle = refsRef.current;
  const job = (handle === null || handle.textureSource === null
    ? Promise.resolve({ texture: null, error: '还没有参考图：先在「参考图」坞添加一张图片' } as const)
    : extractRefTexture(handle.textureSource, viewRef.current, boxAt)).then((result) => {
    if (result.texture === null) {
      if (result.error !== null) setCreateNote(`参考图纹理提取失败：${result.error}`);
      return;
    }
    const texture = result.texture;
    updatePending(id, (cur) => {
      if (cur.id !== id) return cur;
      const rect = remapTextureRect(texture, boxAt, cur.part.box)?.rect ?? texture.rect;
      return { ...cur, part: { ...cur.part, texture: { src: texture.src, rect } } };
    });
  }).catch((error: unknown) => {
    setCreateNote(`参考图纹理提取失败：${error instanceof Error ? error.message : String(error)}`);
  });
  textureJobRef.current = { id, promise: job };
  return id;
}

/** 创建流程 UI 态：创建开关 / 类型 / 提示、参考图纹理异步补件与完成 / 取消的收尾。 */
export function usePaintCreateFlow<T extends SceneLike>(deps: PaintCreateFlowDeps<T>) {
  const { baseScene, bones, part, pickPart, layer, refsRef, viewRef, cancelBoneChain } = deps;
  const session = usePaintCreateSession(baseScene, bones, part, pickPart, layer);
  const { createOpts, updatePending, beginPending: rawBeginPending, commitPending: rawCommitPending, cancelPending: rawCancelPending } = session;
  const [createNote, setCreateNote] = useState<string | undefined>(undefined);
  const [createTool, setCreateTool] = useState<PaintCreateTool | null>(null);
  const textureJobRef = useRef<TextureJob | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  useEffect(() => { setCreateNote(undefined); }, [createTool]);

  const beginPending = (shape: NewShapePart, boneId: string | null, source: CreateSource): string | null =>
    beginPendingWithTexture({ shape, boneId, source, createOpts, refsRef, viewRef, setCreateNote, updatePending, rawBeginPending, textureJobRef });
  const commitPending = async (): Promise<boolean> => {
    const job = textureJobRef.current;
    if (job !== null) await job.promise;
    textureJobRef.current = null;
    return rawCommitPending();
  };
  const cancelPending = (): void => {
    textureJobRef.current = null;
    rawCancelPending();
  };
  /** 工具条「创建」：点亮时不预选任何类型（坞里只摆「可创建类别」）；再点关掉并丢掉待定件。 */
  const toggleCreate = (): void => {
    if (createOpen) { setCreateOpen(false); setCreateTool(null); cancelPending(); cancelBoneChain(); }
    else { setCreateOpen(true); setCreateTool(null); }
  };
  /** 坞里点类型：选中该类别并保证「创建」开着；传 null = 取消选中，回到只摆类型那一步。 */
  const chooseCreateTool = (tool: PaintCreateTool | null): void => {
    setCreateTool(tool);
    if (tool !== null) setCreateOpen(true);
  };
  /** 退出创建（Esc / 切模式 / 点「选择」/ 关掉创建坞）：类别与待定件一起收。 */
  const exitCreate = (): void => {
    setCreateOpen(false); setCreateTool(null); cancelPending();
  };
  /** 「完成」：待定件写盘成功才退创建（服务端没收下就留在原地，还能再点）。
   *  这里不能顺手调 cancelPending：它闭包里还是提交前的 part，会把刚落盘并选中的那件取消选中。 */
  const finishCreate = (): Promise<boolean> => commitPending().then((ok) => {
    if (ok) { setCreateOpen(false); setCreateTool(null); }
    return ok;
  });
  /** 外部（模式迁移 / Esc）说「退创建」时统一走 exitCreate，别让 createOpen 和 createTool 打架。 */
  const applyCreateTool = (tool: PaintCreateTool | null): void => {
    if (tool === null) exitCreate();
    else chooseCreateTool(tool);
  };

  return {
    ...session,
    createNote, setCreateNote, createTool, createOpen, toggleCreate, chooseCreateTool, exitCreate, finishCreate, applyCreateTool,
    beginPending, commitPending, cancelPending,
  };
}
