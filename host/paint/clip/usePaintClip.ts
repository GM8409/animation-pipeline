// 剪辑区（area === 'clip'）状态与手势胶水：从 `PaintShell.tsx` 的 `PaintBody` 拆出。
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../../../contract/types.ts';
import { useSnap } from '../../store/useSnap.ts';
import { useStage } from '../../app/hooks/useStage.ts';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { setStatusToast, useStatus } from '../../app/status.ts';
import { useInstanceEdit } from '../../app/hooks/useInstanceEdit.ts';
import { useSubEdit } from '../../app/hooks/useSubEdit.ts';
import { freshId } from '../../app/patch.ts';
import type { ClipCamera } from '../canvas/clip-camera.ts';
import { cameraFromProject, commitClipCamera } from './clip-camera-store.ts';
import { useClipPlayback } from './useClipPlayback.ts';
import { spansOf } from './timeline-model.ts';
import { clipProtoKinds, placementFor } from './clip-add.ts';
import type { InstanceDraft } from './clip-transform.ts';
import { CLIP_DOCK_INITIAL, useDockLayout } from '../docks/dock-layout.ts';
import type { PaintState } from '../hooks/usePaintState.ts';

export type PaintClip = ReturnType<typeof usePaintClip>;

export function usePaintClip(paint: PaintState) {  // 2026-12-17：剪辑并入绘画台。'paint' = 原素材台面；'clip' = 剪辑区（一块空白画布 + 片段清单）。
  const [area, setArea] = useState<'paint' | 'clip'>('paint');
  // 剪辑区摄像机：世界矩形 + 选中 / 固定；初值读工程文件里记的 `camera`，老工程回退默认 400×300。
  const [camera, setCamera] = useState<ClipCamera>(() => cameraFromProject(paint.state.scene?.project));
  const [camSelected, setCamSelected] = useState(false);
  const [camFixed, setCamFixed] = useState(false);
  // 剪辑区底栏时间轴：高度可拖；默认由 CLIP_DOCK_INITIAL 打开，被 × 关掉后可从「视图」再勾回来。
  const [timelineH, setTimelineH] = useState(200);
  // 剪辑区回执不弹右下角 toast，全部收进「日志」坞（一拖一串回执，弹 toast 只是噪音）。
  const clipSay = useStatus();
  const lastClipSay = useRef<string | undefined>(undefined);
  useEffect(() => {
    setStatusToast(area !== 'clip');
    return () => setStatusToast(true);
  }, [area]);
  useEffect(() => {
    if (area !== 'clip' || clipSay === undefined || clipSay === lastClipSay.current) return;
    lastClipSay.current = clipSay;
    paint.log.push(clipSay);
  }, [clipSay, area, paint.log.push]);
  // 剪辑区「片段」副栏：当前段与时间轴同步；进入片段后副栏改为该片段的素材列表。
  const [currentClipId, setCurrentClipId] = useState<string | null>(null);
  const [enteredClipId, setEnteredClipId] = useState<string | null>(null);
  // 剪辑区：片段素材列表选中的实例 + fit 序号（点同一行也重新 fit）；实例属性坞随选中打开。
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // 顶栏「添加」面板的框选摆放态：值为已选素材原型名，null = 普通状态。
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);
  // 顶栏「选择」工具：开启后画布可点选实例、拖 bbox 移动、拖四角等比缩放。
  const [clipSelect, setClipSelect] = useState(false);
  const instances = useInstanceEdit();
  const clips = paint.state.scene?.clips ?? [];
  const clipSpans = spansOf(clips);
  const lastSpan = clipSpans[clipSpans.length - 1];
  const clipTotal = lastSpan === undefined ? 0 : lastSpan.start + lastSpan.duration;
  const activeClipId = clips.some((clip) => clip.id === currentClipId) ? currentClipId : (clips[0]?.id ?? null);
  const activeEnteredId = enteredClipId !== null && clips.some((clip) => clip.id === enteredClipId) ? enteredClipId : null;
  const clipStage = useStage(paint.state.scene, paint.state.root);
  const activeClip = clips.find((clip) => clip.id === activeClipId) ?? null;
  // 播放时钟（旧剪辑页 useCanvasClock 的迁移）：播放中每帧走 live-t 旁路，暂停才回写 timelineStore.t。
  useClipPlayback(clipTotal);
  const playT = useSnap(timelineStore, (snapshot) => snapshot.t);
  // 选中的实例 / 块走会话 store 这一份：画布点选 ↔ 时间轴选块两处共用（块属于实例，两边同步）。
  const storeSelected = useSnap(timelineStore, (snapshot) => snapshot.selectedId);
  const storeBid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  // 播放头所在的段 = 当前段：拖播放头 / 跨段播放时，副栏、时间轴与画布跟着切换。
  useEffect(() => {
    if (clipSpans.length === 0) return;
    const span = clipSpans.find((item) => playT >= item.start && playT < item.start + item.duration) ?? lastSpan;
    if (span === undefined || span.id === activeClipId) return;
    setCurrentClipId(span.id);
    setEnteredClipId((prev) => (prev === null ? null : span.id));
  }, [playT, clipTotal, activeClipId]);
  const clipStartOf = (id: string): number => clipSpans.find((span) => span.id === id)?.start ?? 0;
  // 字幕写盘（「添加」坞的 文字 类型）：加完自动选中块并把播放头落到块中间（useSubEdit 的内建行为）。
  const subs = useSubEdit(activeClip === null ? 0 : clipStartOf(activeClip.id));
  useEffect(() => {
    setSelectedInstanceId(null);
    setPendingAdd(null);
  }, [activeClipId]);
  // 时间轴 / 别处改了会话选中（例如选了行为块会同步选中它的实例）：画布选中跟着换。
  useEffect(() => {
    if (storeSelected === selectedInstanceId) return;
    setSelectedInstanceId(storeSelected);
  }, [storeSelected]);
  // 2026-12-18 存在语义：画布点选一个实例 = 选中它的存在块（appear 就是存在，不是一次淡入），
  // 播放头落到出生端；动作段只是存在内部的细节。carry 进来且本段没有存在块时退回最早的动作块。
  const blockToFocus = (id: string, _local: number): { readonly bid: string; readonly at: number } | null => {
    if (activeClip === null) return null;
    const own = activeClip.behaviors.filter((item) => item.id === id);
    if (own.length === 0) return null;
    const appear = own.find((item) => item.action === 'appear');
    if (appear !== undefined) return { bid: appear.bid, at: appear.at };
    const pool = own.slice().sort((a, b) => a.at - b.at || (a.bid < b.bid ? -1 : 1));
    return pool[0] ?? null;
  };
  const focusInstance = (id: string | null, fit: boolean): void => {
    if (id === null) {
      setSelectedInstanceId(null);
      dispatchSession({ k: 'select.clear' });
      return;
    }
    setSelectedInstanceId(id);
    dispatchSession({ k: 'select', id });
    if (fit) setFocusTick((tick) => tick + 1);
    if (activeClip !== null) {
      const start = clipStartOf(activeClip.id);
      const block = blockToFocus(id, timelineStore.get().t - start);
      if (block !== null) {
        dispatchSession({ k: 'select.bid', bid: block.bid });
        dispatchSession({ k: 'seek', t: start + block.at });
      }
    }
    clipDocks.open('instance');
  };
  const selectInstance = (id: string): void => focusInstance(id, true);
  const clearInstance = (): void => {
    setSelectedInstanceId(null);
    dispatchSession({ k: 'select.clear' });
  };
  // 画布点选：选中实例 + 同步选中它此刻对应的行为块（盖住播放头的块；没有就取最近的前一块 / 最早一块），
  // 并把播放头固定到这块的开始端（不 fit 视角，只归位时间轴）。
  const pickInstanceOnCanvas = (id: string | null): void => focusInstance(id, false);
  const transformInstanceOnCanvas = async (id: string, next: InstanceDraft): Promise<boolean> => {
    if (activeClipId === null) return false;
    return await instances.transform(activeClipId, id, next);
  };
  const toggleClipSelect = (): void => {
    setPendingAdd(null);
    setClipSelect((prev) => (pendingAdd !== null ? true : !prev));
  };
  const pickClip = (id: string | null) => {
    setCurrentClipId(id);
    setEnteredClipId((prev) => (prev === null ? null : id));
    // 选片段同时把播放头落到这一段开头（旧剪辑页 ClipBar 口径）：画布立刻显示这一段的帧。
    if (id !== null) dispatchSession({ k: 'seek', t: clipStartOf(id) });
  };
  const enterClip = (id: string) => {
    setCurrentClipId(id);
    setEnteredClipId(id);
    dispatchSession({ k: 'seek', t: clipStartOf(id) });
  };
  const exitClip = () => setEnteredClipId(null);
  // 坞的"智能"两条：注册表（谁能开、同组互斥）+ 事件（选了谁就把哪张顶上来）。
  // 照 draw 的 dockRegistry / modes.js，见 docks/dock-layout.ts 与 docks/dock-events.ts。
  // 剪辑区自己的坞列：默认「显示 / 视图」；摄像机属性面板由工具条按钮打开，日志 / 摄像机也能从「视图」菜单勾。
  const clipDocks = useDockLayout(CLIP_DOCK_INITIAL);
  // 选中行为块时把「实例属性」坞顶上来（检查器里显示这块的参数）。
  useEffect(() => {
    if (area === 'clip' && storeBid !== null) clipDocks.open('instance');
  }, [storeBid, area]);
  const clipAssetKinds = clipProtoKinds(activeClip);
  const clipPrototypes = paint.state.scene?.prototypes ?? [];
  // 添加新实例：给定目标世界框（默认画幅或拖出的虚线框），按 bbox contain 摆放；
  // 不移动摄像机 / 编辑视角，添加后只选中它并打开实例属性。
  const addInstanceIn = async (kind: string, target: Box, marginRatio: number): Promise<boolean> => {
    if (activeClipId === null || activeClip === null) return false;
    const proto = clipPrototypes.find((item) => item.kind === kind);
    if (proto === undefined) return false;
    const place = placementFor(proto, target, marginRatio);
    const id = freshId(activeClip, kind);
    const ok = await instances.create(activeClipId, {
      id,
      proto: kind,
      x: place.x,
      y: place.y,
      at: 0,
      ...(place.scale === undefined ? {} : { scale: place.scale }),
    });
    if (!ok) return false;
    setSelectedInstanceId(id);
    clipDocks.open('instance');
    return true;
  };
  const addAtCenter = (kind: string): void => {
    const frame: Box = { x: camera.x, y: camera.y, w: camera.w, h: camera.h };
    void addInstanceIn(kind, frame, 0.06);
  };
  // 「添加」坞 · 文字：在当前播放头加一句字幕（落在本段内时刻），选中它并打开「实例属性」写字幕面板。
  const addTextAtPlayhead = (): void => {
    if (activeClip === null) return;
    const local = Math.min(Math.max(timelineStore.get().t - clipStartOf(activeClip.id), 0), activeClip.duration);
    void subs.add(activeClip.id, { at: local });
    clipDocks.open('instance');
  };
  const pickBBox = (box: Box): void => {
    const kind = pendingAdd;
    if (kind === null) return;
    void addInstanceIn(kind, box, 0).then((ok) => {
      if (ok) setPendingAdd(null);
    });
  };
  useEffect(() => {
    if (pendingAdd === null) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPendingAdd(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [pendingAdd]);
  const clipCamOn = clipDocks.openIds.includes('camera');
  const clipAddOn = clipDocks.isOpen('add');
  const camOpenRef = useRef(false);
  useEffect(() => {
    if (clipCamOn && !camOpenRef.current) setCamSelected(true);
    if (!clipCamOn) {
      setCamSelected(false);
      setCamFixed(false);
    }
    camOpenRef.current = clipCamOn;
  }, [clipCamOn]);
  const setCameraWidth = (value: number): void => {
    const w = Math.max(1, value);
    const next = { ...camera, x: camera.x - (w - camera.w) / 2, w };
    setCamera(next);
    void commitClipCamera(next);
  };
  const setCameraHeight = (value: number): void => {
    const h = Math.max(1, value);
    const next = { ...camera, y: camera.y - (h - camera.h) / 2, h };
    setCamera(next);
    void commitClipCamera(next);
  };
  const toggleCameraFixed = (): void => {
    const next = !camFixed;
    setCamFixed(next);
    if (next) setCamSelected(true);
  };
  return {
    setEnteredClipId, clipCamOn, clipAddOn,
    area, setArea, camera, setCamera, camSelected, setCamSelected, camFixed, timelineH, setTimelineH,
    clipDocks, activeClipId, activeEnteredId, activeClip, clipStage, selectedInstanceId, setSelectedInstanceId,
    focusTick, setFocusTick, pendingAdd, setPendingAdd, clipSelect, setClipSelect, instances,
    clipSpans, clipTotal, clipAssetKinds, playT, pickClip, enterClip, exitClip, selectInstance, clearInstance,
    pickInstanceOnCanvas, transformInstanceOnCanvas, toggleClipSelect, pickBBox, addAtCenter, addTextAtPlayhead,
    addInstanceIn, setCameraWidth, setCameraHeight, toggleCameraFixed, commitClipCamera,
  };
}