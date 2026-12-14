// M3-09 参考图：图的加载 + 会话开关（显示 / 透明度 / 定标进度）。
//
// 会话态只在内存里，和 draw 的 `state.showImg / imgAlpha` 一样不进工程；工程级只有
// `project.ref`（图在哪、怎么摆）。动作在 `usePaintRefActions`，落盘在 `paint-ref-apply`。
import { useEffect, useMemo, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import { targetOf } from '../../app/openProject.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { PaintCal } from '../canvas/paint-ref-types.ts';
import { usePaintRefActions } from './usePaintRefActions.ts';

export interface PaintRefHandle {
  readonly ref: ProjectRef | null;
  readonly img: HTMLImageElement | null;
  readonly natural: { readonly w: number; readonly h: number };
  readonly ready: boolean;
  readonly name: string;
  readonly show: boolean;
  readonly alpha: number;
  readonly cal: PaintCal | null;
  readonly note: string;
  readonly setShow: (next: boolean) => void;
  readonly setAlpha: (next: number) => void;
  readonly pick: (file: File) => void;
  readonly startCal: () => void;
  readonly calAt: (image: { readonly x: number; readonly y: number }) => boolean;
  readonly clear: () => void;
}

export function usePaintRef(proto: Prototype | null): PaintRefHandle {
  const ref = useSnap(sceneStore, (snapshot) => snapshot.scene?.project.ref ?? null);
  const root = useSnap(sceneStore, (snapshot) => snapshot.root);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [show, setShow] = useState(true);
  const [alpha, setAlpha] = useState(0.45);
  const [cal, setCal] = useState<PaintCal | null>(null);
  const [note, setNote] = useState('定标：依次点头顶、脚底、身体中线，自动换算出角色空间。');

  // 图随 `project.ref.url` 变（换工程 / 换图 / 移除都要重读）；旧图回调不许写回来。
  // `<img>` 发不了请求头，所以根走 `?root=`（writer 的 `/asset` 两条都收）。
  useEffect(() => {
    if (ref === null || root === null) { setImg(null); setReady(false); return; }
    const base = targetOf(root)?.base ?? '';
    const element = new Image();
    let cancelled = false;
    element.onload = () => { if (!cancelled) { setImg(element); setReady(true); } };
    element.onerror = () => { if (!cancelled) { setImg(null); setReady(false); setNote('参考图加载失败（资产可能已被移走）'); } };
    element.src = `${base}/asset?path=${encodeURIComponent(ref.url)}&root=${encodeURIComponent(root)}`;
    return () => { cancelled = true; };
  }, [ref?.url, root]);

  const natural = useMemo(() => ({ w: img?.naturalWidth ?? 0, h: img?.naturalHeight ?? 0 }), [img]);
  const name = ref?.name ?? (ref === null ? '选择图片…' : ref.url.split('/').pop() ?? '参考图');
  const actions = usePaintRefActions(proto, cal, setCal, setNote, ready);
  return { ref, img, natural, ready, name, show, alpha, cal, note, setShow, setAlpha, ...actions };
}
