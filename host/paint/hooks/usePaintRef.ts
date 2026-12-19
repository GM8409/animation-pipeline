// 参考图层：把 proto.layers 里的 kind:'ref' 图片加载成 <img>，并管理「上传 → 画布拖虚线框落位」会话。
//
// 参考图不是部件（不进 proto.parts），所以不走绘画实例状态；显隐 / 锁定 / 不透明度 / 改名 / 删除 / 排序
// 全部复用图层能力。旧工程级 `project.ref` 仍只读兼容（新流程不再写它）。
import { useCallback, useEffect, useRef, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { Box } from '../../../contract/types.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import { refLayersOf, selectedRefLayerOf } from '../../../runtime/interpreters/layer-kinds.ts';
import type { PaintRefLayerImage, PaintRefLegacyView, PaintRefPendingView } from '../canvas/paint-ref-types.ts';
import { deleteRef, writeProjectRef } from '../ops/paint-ref-apply.ts';
import { discardRefAssetIfUnused, refElementOf, uploadPendingRef } from '../ops/paint-ref-images.ts';
import type { PendingRef } from '../ops/paint-ref-images.ts';
import type { RefTextureSource } from '../ops/paint-ref-texture.ts';
import { legacyRefTextureSource, refLayerTextureSource } from '../ops/paint-ref-texture.ts';

export interface PaintRefHandle {
  readonly layers: readonly PaintRefLayerImage[];
  readonly legacy: PaintRefLegacyView | null;
  readonly pending: PaintRefPendingView | null;
  readonly ready: boolean;
  readonly activeRefId: string | null;
  readonly textureSource: RefTextureSource | null;
  readonly sourceLabel: string;
  readonly note: string;
  readonly pick: (file: File) => void;
  readonly place: (box: Box) => Promise<string | null>;
  readonly updateBox: (layerId: string, box: Box) => Promise<boolean>;
  readonly cancelPlace: () => void;
  readonly clearLegacy: () => void;
}

type CommitLayer = (edit: LayerEdit) => Promise<string | null>;

/** 挂到 `window` 的待定参考图会话：放在画布拖框前先上传 + 解码。 */
function usePendingRef(
  commitRef: { current: CommitLayer },
  pickedRef: { current: (id: string) => void },
  setNote: (text: string) => void,
  materialKey: string,
) {
  const [pending, setPendingState] = useState<PendingRef | null>(null);
  const pendingRef = useRef<PendingRef | null>(null);
  const uploadingRef = useRef(false);
  const lastKeyRef = useRef(materialKey);
  const write = (next: PendingRef | null): void => { pendingRef.current = next; setPendingState(next); };

  // 换素材（或打开另一份工程）时丢掉上一份素材的待放图，避免把框落到新素材上。
  useEffect(() => {
    if (lastKeyRef.current === materialKey) return;
    lastKeyRef.current = materialKey;
    if (pendingRef.current === null) return;
    const cur = pendingRef.current;
    write(null);
    discardRefAssetIfUnused(cur.src);
    setNote('换了素材，已取消待放参考图');
  }, [materialKey, setNote]);

  const pick = useCallback((file: File): void => {
    if (uploadingRef.current) { setNote('上一张参考图还在上传…'); return; }
    if (pendingRef.current !== null) { setNote('先把当前待放参考图拖进画布，或点「取消框定」'); return; }
    uploadingRef.current = true;
    setNote(`上传参考图中：${file.name}…`);
    void uploadPendingRef(file).then(({ pending: next, error }) => {
      uploadingRef.current = false;
      if (next === null) { setNote(`上传失败：${error ?? '未知错误'}`); return; }
      write(next);
      setNote(`已选 ${next.name}：在画布上拖出虚线框放置参考图（Esc 取消）`);
    }).catch((error: unknown) => {
      uploadingRef.current = false;
      setNote(`上传失败：${error instanceof Error ? error.message : String(error)}`);
    });
  }, [setNote]);

  const cancelPlace = useCallback((): void => {
    const cur = pendingRef.current;
    if (cur === null) return;
    write(null);
    discardRefAssetIfUnused(cur.src);
    setNote('已取消放置参考图');
  }, [setNote]);

  const place = useCallback(async (box: Box): Promise<string | null> => {
    const cur = pendingRef.current;
    if (cur === null) return null;
    try {
      const id = await commitRef.current({ k: 'layerAddRef', ref: { src: cur.src, name: cur.name, w: cur.w, h: cur.h, box } });
      if (id === null) { setNote('参考图落层失败：看日志里的原因'); return null; }
      write(null);
      pickedRef.current(id);
      setNote('已导入参考图层（默认锁定，可到左侧图层面板调整）');
      return id;
    } catch (error) {
      setNote(`参考图落层失败：${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }, [commitRef, pickedRef, setNote]);

  useEffect(() => {
    if (pending === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      cancelPlace();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending, cancelPlace]);

  return { pending, pick, place, cancelPlace };
}

/** 订阅 proto 里的参考图层并加载图片（按 src 缓存，同图复制层不重复加载）。 */
function useRefImages(refLayers: readonly { readonly ref: { readonly src: string } }[], root: string | null): Readonly<Record<string, HTMLImageElement>> {
  const [images, setImages] = useState<Readonly<Record<string, HTMLImageElement>>>({});
  const loadingRef = useRef(new Set<string>());
  const srcKey = refLayers.map((layer) => layer.ref.src).join('\n');
  useEffect(() => {
    if (root === null) return;
    const wanted = srcKey === '' ? [] : srcKey.split('\n');
    for (const src of wanted) {
      if (images[src] !== undefined || loadingRef.current.has(src)) continue;
      loadingRef.current.add(src);
      const element = refElementOf(src, root);
      element.onload = () => {
        loadingRef.current.delete(src);
        setImages((prev) => ({ ...prev, [src]: element }));
      };
      element.onerror = () => { loadingRef.current.delete(src); };
    }
  }, [srcKey, root, images]);
  return images;
}

/** 旧工程级参考图（project.ref）只读兼容加载。 */
function useLegacyImage(url: string | null, root: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (url === null || root === null) { setImg(null); return; }
    const element = refElementOf(url, root);
    let cancelled = false;
    element.onload = () => { if (!cancelled) setImg(element); };
    element.onerror = () => { if (!cancelled) setImg(null); };
    return () => { cancelled = true; };
  }, [url, root]);
  return img;
}

export function usePaintRef(
  proto: Prototype | null,
  selectedLayer: string | null,
  commitLayer: CommitLayer,
  onLayerPicked: (id: string) => void,
  materialKey: string = '',
): PaintRefHandle {
  const figProto = proto !== null && proto.engine === 'fig' ? proto : null;
  const refLayers = figProto === null ? [] : refLayersOf(figProto);
  const root = useSnap(sceneStore, (snapshot) => snapshot.root);
  const legacyRef = useSnap(sceneStore, (snapshot) => snapshot.scene?.project.ref ?? null);
  const legacyImg = useLegacyImage(legacyRef?.url ?? null, root);
  const images = useRefImages(refLayers, root);
  const [note, setNote] = useState('选图后在画布拖出虚线框完成放置。');
  const commitRef = useRef(commitLayer);
  commitRef.current = commitLayer;
  const pickedRef = useRef(onLayerPicked);
  pickedRef.current = onLayerPicked;
  const pendingApi = usePendingRef(commitRef, pickedRef, setNote, materialKey);

  const updateBox = useCallback(async (layerId: string, box: Box): Promise<boolean> => {
    const id = await commitRef.current({ k: 'refBox', layer: layerId, box });
    if (id === null) { setNote('参考框写盘失败：看日志里的原因'); return false; }
    return true;
  }, []);

  const clearLegacy = useCallback((): void => {
    const project = sceneStore.get().scene?.project;
    if (project === undefined || project.ref === undefined) return;
    const url = project.ref.url;
    const next: Project = { ...project };
    delete next.ref;
    void writeProjectRef(next).then((failure) => {
      if (failure !== null) { setNote(`移除失败：${failure}`); return; }
      void deleteRef(url);
      setNote('已移除旧工程级参考图');
    });
  }, []);

  const layerImages: PaintRefLayerImage[] = [];
  for (const layer of refLayers) {
    const img = images[layer.ref.src];
    if (img !== undefined) layerImages.push({ layer, img, w: layer.ref.w, h: layer.ref.h });
  }
  const activeRefId = figProto === null ? null : selectedRefLayerOf(figProto, selectedLayer)?.id ?? null;
  const activeImage = activeRefId === null ? undefined : layerImages.find((item) => item.layer.id === activeRefId && item.layer.visible !== false);
  const topVisible = [...layerImages].reverse().find((item) => item.layer.visible !== false);
  const chosen = activeImage ?? topVisible;
  const activeLayerData = activeRefId === null ? undefined : refLayers.find((layer) => layer.id === activeRefId);
  const labelLayer = activeLayerData ?? [...refLayers].reverse().find((layer) => layer.visible !== false) ?? refLayers[refLayers.length - 1];
  const textureSource = chosen !== undefined
    ? refLayerTextureSource(chosen.layer.ref, chosen.img)
    : legacyRef !== null && legacyImg !== null
      ? legacyRefTextureSource(legacyRef, legacyImg, legacyImg.naturalWidth, legacyImg.naturalHeight)
      : null;
  const legacy: PaintRefLegacyView | null = legacyRef === null
    ? null
    : { ref: legacyRef, img: legacyImg, w: legacyImg?.naturalWidth ?? 0, h: legacyImg?.naturalHeight ?? 0 };
  return {
    layers: layerImages,
    legacy,
    pending: pendingApi.pending,
    ready: textureSource !== null && textureSource.img !== null,
    activeRefId,
    textureSource,
    sourceLabel: chosen?.layer.ref.name ?? labelLayer?.ref.name ?? labelLayer?.name ?? (legacyRef === null ? '' : legacyRef.name ?? legacyRef.url),
    note,
    pick: pendingApi.pick,
    place: pendingApi.place,
    updateBox,
    cancelPlace: pendingApi.cancelPlace,
    clearLegacy,
  };
}