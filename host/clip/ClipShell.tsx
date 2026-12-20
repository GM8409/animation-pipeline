// 剪辑区的外壳：左栏（片段 / 实例 / 素材）+ 画布 + 时间轴（主轴 ↔ 片段内轴）+ 右栏属性。
//
// 与绘画台在同一个 app 里（顶部区域切换），共用同一个 `sceneStore`、同一个工程目录。
// 素材 = 工程里的原型；这里只读它们，不改素材本身。
// 快捷键：空格 = 按住抓手平移 / 没拖松手 = 播放·暂停；Ctrl+Space = 逐拍播放（播到下一拍暂停；播放中再按跳到下一拍继续播）；Ctrl+Z = 撤销；F = 适配选中实例（没选就适配画幅）；Ctrl+0 = 适配画幅；
// Delete / Backspace = 删选中的拍点 / 关键帧 / 镜头帧，没选这些时删选中的实例块（输入框里让路）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { coreKeyTimes } from '../../contract/core-motion.ts';
import { commitProject } from '../app/commit-project.ts';
import { CoreEditError, removeCoreCameraKey, removeCorePoseKey } from '../app/core-edit.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { exportFilmHtml } from '../store/fsClient.ts';
import type { HtmlExportResult } from '../store/fsClient.ts';
import { readClipDoc, writeClipDoc } from './clip-doc.ts';
import { cameraKeyTimes } from '../../runtime/camera.ts';
import {
  EmptyMaterialError,
  addCardInstance,
  addInstanceOf,
  addTextInstance,
  emptyClipOf,
  emptyMaterialReason,
  materialIssueOf,
  newClipEntry,
  removeInstance,
  roundT,
} from './clip-ops.ts';
import { localTimeOf, pinPoseKey } from './clip-pose.ts';
import type { PendingPose } from './clip-pose.ts';
import { alignCameraKeyToBeat, alignPoseKeyToBeat } from './clip-beat.ts';
import { patchProjectRemoveBeat } from './beat-ops.ts';
import { beatLoopRanges, beatLoopStep, beatTimesInClip, beatTimesOf, loopBeatTimesOf, nextBeatTarget } from '../../runtime/beat.ts';
import type { BeatLoopRange } from '../../runtime/beat.ts';
import { cameraPendingAt, focusCameraOnInstance, pinCameraKey } from './clip-camera.ts';
import type { CameraPending } from './clip-camera.ts';
import { useClip } from './useClip.ts';
import { cloneProject, dropUndoStep, projectEditLabel, pushUndoStep, sameProject, topUndoStep } from './clip-undo.ts';
import type { ClipUndoStep } from './clip-undo.ts';
import { useClipFilm } from './hooks/useClipFilm.ts';
import { buildFilmTimeline, filmFrameAt } from '../../runtime/film.ts';
import { useClipLab } from './hooks/useClipLab.ts';
import { useClipMaterials } from './hooks/useClipMaterials.ts';
import { ClipStage } from './ClipStage.tsx';
import type { StageFocus } from './ClipStage.tsx';
import { ClipFilmStage } from '../components/clip/ClipFilmStage.tsx';
import { ClipTimeline } from './ClipTimeline.tsx';
import { ClipMainAxis } from './ClipMainAxis.tsx';
import type { GlobalTimelineViewState } from './GlobalTimeline.tsx';
import type { ClipMeta } from './ClipMainAxis.tsx';
import { ClipInspector } from './ClipInspector.tsx';
import { CameraInspector } from './CameraInspector.tsx';
import { ClipPanel } from './ClipPanel.tsx';
import { ClipClipList } from './ClipClipList.tsx';

export interface ClipShellProps {
  readonly project: Project;
  readonly prototypes: readonly Prototype[];
  readonly target: WriterTarget | null;
  readonly hashes: Readonly<Record<string, string>>;
  /** 工程文档写完（弹 clips 登记 / 改画幅与 fps）：把写回的那份和它的新 hash 交回壳里。 */
  readonly onProjectChange: (project: Project, hash?: string) => void;
  /** 重读整份 /scene（程序化素材注册成功后刷新 prototypes）。 */
  readonly onReloadScene?: () => Promise<void>;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 正在往文本/数字控件里输入时，Delete/Backspace 归输入框自己；复选框这类非文本控件不拦。 */
const isTextEntryTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (element === null) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (element as HTMLInputElement).type;
  return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'range';
};

const isDeleteKey = (event: KeyboardEvent): boolean =>
  event.key === 'Delete' || event.key === 'Backspace' || event.code === 'Delete' || event.code === 'Backspace';

const SIDE_PREFS_KEY = 'anim.clip.sidebars.v1';
const LEFT_MIN = 140;
const LEFT_MAX = 360;
const RIGHT_MIN = 190;
const RIGHT_MAX = 460;
const TL_PREFS_KEY = 'anim.clip.timeline.v1';
const AUTO_KEY_PREF_KEY = 'anim.clip.autokey.v1';
const AUTO_IK_PREF_KEY = 'anim.clip.autoik.v1';
const TL_DEFAULT = 214;
const TL_MIN = 140;
const TL_MAX = 620;

interface SidePrefs {
  readonly leftOpen: boolean;
  readonly rightOpen: boolean;
  readonly leftW: number;
  readonly rightW: number;
}

const sideClamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function readAutoKey(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(AUTO_KEY_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

function readAutoIk(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(AUTO_IK_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function readTimelineHeight(): number {
  try {
    if (typeof localStorage === 'undefined') return TL_DEFAULT;
    const raw = localStorage.getItem(TL_PREFS_KEY);
    if (raw === null) return TL_DEFAULT;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.round(sideClamp(parsed, TL_MIN, TL_MAX)) : TL_DEFAULT;
  } catch {
    return TL_DEFAULT;
  }
}

function readSidePrefs(): SidePrefs {
  const defaults: SidePrefs = { leftOpen: true, rightOpen: true, leftW: 210, rightW: 258 };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(SIDE_PREFS_KEY);
    if (raw === null) return defaults;
    const parsed = JSON.parse(raw) as Partial<SidePrefs>;
    return {
      leftOpen: typeof parsed.leftOpen === 'boolean' ? parsed.leftOpen : defaults.leftOpen,
      rightOpen: typeof parsed.rightOpen === 'boolean' ? parsed.rightOpen : defaults.rightOpen,
      leftW:
        typeof parsed.leftW === 'number' && Number.isFinite(parsed.leftW)
          ? Math.round(sideClamp(parsed.leftW, LEFT_MIN, LEFT_MAX))
          : defaults.leftW,
      rightW:
        typeof parsed.rightW === 'number' && Number.isFinite(parsed.rightW)
          ? Math.round(sideClamp(parsed.rightW, RIGHT_MIN, RIGHT_MAX))
          : defaults.rightW,
    };
  } catch {
    return defaults;
  }
}

export function ClipShell({ project, prototypes, target, hashes, onProjectChange, onReloadScene }: ClipShellProps) {
  const procMaterials = useClipMaterials(prototypes, target);
  const [file, setFile] = useState<string | null>(project.clips[0]?.file ?? null);
  const [axis, setAxis] = useState<'main' | 'clip'>('clip');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 画布 / 右栏骨姿态区当前选中的骨 id；只在选中带骨实例时有意义，换实例清空。 */
  const [selectedBoneId, setSelectedBoneId] = useState<string | null>(null);
  /** 选中的关键帧（相对选中实例出生时刻的局部秒）；换实例 / 点空白就清空。 */
  const [selectedKey, setSelectedKey] = useState<number | null>(null);
  /** 未落帧的预览姿态：没有关键帧时拖画布 / 改数值落在这里，点「打关键帧」才写盘。 */
  const [pending, setPending] = useState<PendingPose | null>(null);
  /** 镜头选中：右栏切到镜头面板；与实例选中互斥。 */
  const [cameraSelected, setCameraSelected] = useState(false);
  /** 选中的镜头关键帧（clip 内绝对秒）。 */
  const [selectedCameraKey, setSelectedCameraKey] = useState<number | null>(null);
  /** 镜头固定：取景框钉在画布正中，拖画布 / 滚轮直接改机位。 */
  const [cameraFixed, setCameraFixed] = useState(false);
  /** 镜头未落帧预览（有镜头帧但当前时刻没帧时改机位只落这里）。 */
  const [cameraPending, setCameraPending] = useState<CameraPending | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** 主轴成片预览：全片时间轴上的全局时刻与播放态（与片段内轴的 t / playing 分开）。 */
  const [filmT, setFilmT] = useState(0);
  const [filmPlaying, setFilmPlaying] = useState(false);
  /** 主轴节拍轨选中的拍点（全片全局秒）；未选 = null。只在主轴 / 节拍面板操作。 */
  const [selectedBeatAt, setSelectedBeatAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const tRef = useRef(t);
  tRef.current = t;
  const axisRef = useRef(axis);
  axisRef.current = axis;
  const filmTRef = useRef(filmT);
  filmTRef.current = filmT;
  const filmPlayingRef = useRef(filmPlaying);
  filmPlayingRef.current = filmPlaying;
  const [initialSide] = useState(readSidePrefs);
  const [leftOpen, setLeftOpen] = useState(initialSide.leftOpen);
  const [rightOpen, setRightOpen] = useState(initialSide.rightOpen);
  const [leftW, setLeftW] = useState(initialSide.leftW);
  const [rightW, setRightW] = useState(initialSide.rightW);
  const [resizingSide, setResizingSide] = useState(false);
  const [timelineH, setTimelineH] = useState(readTimelineHeight);
  const [resizingTimeline, setResizingTimeline] = useState(false);
  /** 自动落帧：勾选后拖画布 / 改数值 / 拖镜头时，当前时刻没帧就自动写一颗关键帧，不再只留未落帧预览。 */
  const [autoKey, setAutoKey] = useState(readAutoKey);
  /** 自动 IK：画布上拖骨链末端时沿单链自动成链解算；关闭后拖骨只做 FK。默认开。 */
  const [autoIk, setAutoIk] = useState(readAutoIk);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const tlDragRef = useRef<{
    readonly startY: number;
    readonly startH: number;
    readonly maxH: number;
  } | null>(null);
  const sideDragRef = useRef<{
    readonly side: 'left' | 'right';
    readonly startX: number;
    readonly startW: number;
    moved: boolean;
  } | null>(null);
  const [focus, setFocus] = useState<StageFocus | null>(null);
  const focusTickRef = useRef(0);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const spaceDownRef = useRef(false);
  const spacePannedRef = useRef(false);
  /** 主轴用的各段时长 / 入口转场缓存（按文件路径）。 */
  const [meta, setMeta] = useState<Record<string, ClipMeta>>({});
  /** 片段与工程（拍点 / 画幅 / fps）共用的撤销栈；撤销回执只在本机工具栏显示。 */
  const undoStackRef = useRef<readonly ClipUndoStep[]>([]);
  const undoQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [undoNotice, setUndoNotice] = useState<string | null>(null);
  const recordClipWrite = useCallback((writtenFile: string): void => {
    undoStackRef.current = pushUndoStep(undoStackRef.current, { kind: 'clip', file: writtenFile });
    setUndoNotice(null);
  }, []);
  const session = useClip(target, file, recordClipWrite);
  const clip = session.clip;
  const clipRef = useRef(clip);
  clipRef.current = clip;
  /** 主轴时间轨上次的缩放与横向滚动位置：切片段内轴 / 总览会卸载 GlobalTimeline，回来原样恢复。 */
  const mainTimelineViewRef = useRef<GlobalTimelineViewState>({ pps: null, autoFit: true, scrollLeft: 0 });
  /** 右栏数值输入中的临时预览（只改内存不写盘）；null = 显示会话里的真 clip / 工程。 */
  const [clipPreview, setClipPreview] = useState<ClipCore | null>(null);
  const [projectPreview, setProjectPreview] = useState<Project | null>(null);
  const projectPreviewVersion = useRef(0);
  const shownClip = clipPreview ?? clip;
  const shownProject = projectPreview ?? project;
  const film = useClipFilm(target, project, file, clip);
  const filmClips = film.clips;
  /** 全片 clip 文档缓存（当前编辑段用会话里的最新版本覆盖）：左栏搜索与 CLIPLAB 共用。 */
  const clipDocs = useMemo<Readonly<Record<string, ClipCore>>>(() => {
    if (file === null || clip === null) return film.docs;
    if (film.docs[file] === clip) return film.docs;
    return { ...film.docs, [file]: clip };
  }, [film.docs, file, clip]);
  const clipIndex = useMemo(() => {
    let loaded = 0;
    for (const entry of project.clips) {
      if (clipDocs[entry.file] !== undefined) loaded += 1;
    }
    return { loaded, total: project.clips.length };
  }, [project.clips, clipDocs]);
  const filmTotal = useMemo(() => (filmClips === null ? 0 : buildFilmTimeline(filmClips).total), [filmClips]);
  const filmTotalRef = useRef(0);
  filmTotalRef.current = filmTotal;
  const filmFrame = useMemo(
    () => (filmClips === null ? null : filmFrameAt(filmClips, filmT, project)),
    [filmClips, filmT, project],
  );
  /** 全片项目拍点（全局秒、升序）：逐拍播放、循环区间与片段内拍点换算共用。 */
  const filmBeats = useMemo(() => beatTimesOf(project.beats), [project.beats]);
  const filmLoopStarts = useMemo(() => loopBeatTimesOf(project.beats), [project.beats]);
  /** 各片段累计结束时刻：循环拍点的「同片段下一个拍点」与片尾截断用。 */
  const filmClipBounds = useMemo(() => {
    let cursor = 0;
    const out: number[] = [];
    for (const entry of project.clips) {
      cursor += meta[entry.file]?.duration ?? 0;
      out.push(cursor);
    }
    return out;
  }, [project.clips, meta]);
  /** 主轴普通播放的循环区间（循环拍点 → 同片段下一拍 / 片尾）。 */
  const filmLoopRanges = useMemo(
    () => beatLoopRanges(filmTotal, filmBeats, filmLoopStarts, filmClipBounds),
    [filmTotal, filmBeats, filmLoopStarts, filmClipBounds],
  );
  const previewProject = useCallback((next: Project | null): void => {
    projectPreviewVersion.current += 1;
    setProjectPreview(next);
  }, []);
  /** project.json 写盘串行队列 + 本地跟踪最新 hash（连续改两个数值时不拿旧 hash 撞 409）。 */
  const projectSaveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const projectHashRef = useRef(hashes['project.json']);
  /** 连续工程编辑拿最新一份做快照基线：不用等 AppShell 的 prop 回流。 */
  const projectRef = useRef<Project>(project);
  const lastProjectPropRef = useRef<Project>(project);
  if (lastProjectPropRef.current !== project) {
    lastProjectPropRef.current = project;
    projectRef.current = project;
  }
  useEffect(() => {
    projectHashRef.current = hashes['project.json'];
  }, [hashes]);

  /** 落盘一次 clip：顺手撤掉右栏预览覆盖层，避免提交后还盖着旧预览。 */
  const commitClip = useCallback(
    (next: ClipCore, note: string): void => {
      setClipPreview(null);
      session.commit(next, note);
    },
    [session],
  );

  /** 成片编译导出：交给 writer 按当前盘面编译单 HTML，写进工程 dist/。 */
  const exportHtml = useCallback(
    (player: 'video' | 'ppt'): Promise<HtmlExportResult> => {
      if (target === null) return Promise.reject(new Error('没有连上 writer：先打开一个工程'));
      return exportFilmHtml(player, target.root, target.base);
    },
    [target],
  );

  // 换片段 / 外部重读 / 撤销把真 clip 换了：旧的输入预览作废。
  useEffect(() => {
    setClipPreview(null);
  }, [clip]);
  useEffect(() => {
    setProjectPreview(null);
  }, [file]);

  // 侧栏宽度 / 开合写 localStorage，下次打开保持这次拖出来的空间。
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SIDE_PREFS_KEY, JSON.stringify({ leftOpen, rightOpen, leftW, rightW }));
      }
    } catch {
      /* 隐私模式等写不进去就算了，不影响本次使用 */
    }
  }, [leftOpen, rightOpen, leftW, rightW]);

  // 时间轴高度同样记住；拖顶部边往上变高、往下变矮，双击恢复默认。
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(TL_PREFS_KEY, String(timelineH));
    } catch {
      /* 同上 */
    }
  }, [timelineH]);

  const onTlResizeDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    const avail = (mainRef.current?.clientHeight ?? 720) - 140;
    const maxH = Math.max(TL_MIN, Math.min(TL_MAX, avail));
    tlDragRef.current = { startY: event.clientY, startH: timelineH, maxH };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setResizingTimeline(true);
  };
  const onTlResizeMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = tlDragRef.current;
    if (drag === null) return;
    const raw = drag.startH - (event.clientY - drag.startY);
    setTimelineH(Math.round(sideClamp(raw, TL_MIN, drag.maxH)));
  };
  const onTlResizeUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (tlDragRef.current === null) return;
    tlDragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* 指针已经丢了 */
    }
    setResizingTimeline(false);
  };

  const onSidePointerDown = (side: 'left' | 'right') => (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startW = side === 'left' ? leftW : rightW;
    sideDragRef.current = { side, startX: event.clientX, startW, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onSidePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = sideDragRef.current;
    if (drag === null) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dx) <= 3) return;
      drag.moved = true;
      setResizingSide(true);
    }
    const raw = drag.side === 'left' ? drag.startW + dx : drag.startW - dx;
    if (drag.side === 'left') setLeftW(Math.round(sideClamp(raw, LEFT_MIN, LEFT_MAX)));
    else setRightW(Math.round(sideClamp(raw, RIGHT_MIN, RIGHT_MAX)));
  };
  const onSidePointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = sideDragRef.current;
    if (drag === null) return;
    sideDragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* 指针已经丢了 */
    }
    if (drag.moved) setResizingSide(false);
  };
  const toggleLeft = (): void => {
    setLeftOpen((value) => !value);
  };
  const toggleRight = (): void => {
    setRightOpen((value) => !value);
  };

  const requestFocus = useCallback((kind: 'frame' | 'instance', id?: string): void => {
    focusTickRef.current += 1;
    setFocus(kind === 'frame' ? { kind: 'frame', tick: focusTickRef.current } : { kind: 'instance', id, tick: focusTickRef.current });
  }, []);

  // 换工程 / 片段被删掉时回到第一段。
  useEffect(() => {
    if (file !== null && project.clips.some((entry) => entry.file === file)) return;
    setFile(project.clips[0]?.file ?? null);
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(false);
    setSelectedCameraKey(null);
    setCameraPending(null);
  }, [project.clips, file]);

  // 主轴：把还没缓存的片段的时长 / 转场读出来（只读 /doc，不碰剪辑会话）。
  useEffect(() => {
    if (target === null) return;
    let alive = true;
    for (const entry of project.clips) {
      if (meta[entry.file] !== undefined) continue;
      readClipDoc(target, entry.file)
        .then((loaded) => {
          if (!alive) return;
          const info: ClipMeta =
            loaded.clip.transitionIn === undefined
              ? { duration: loaded.clip.duration }
              : { duration: loaded.clip.duration, transitionIn: loaded.clip.transitionIn };
          setMeta((prev) => ({ ...prev, [entry.file]: info }));
        })
        .catch(() => {
          if (!alive) return;
          setMeta((prev) => ({ ...prev, [entry.file]: { duration: 0, missing: true } }));
        });
    }
    return () => {
      alive = false;
    };
  }, [project.clips, target, meta]);

  const duration = clip?.duration ?? 0;
  useEffect(() => {
    if (clip === null) return;
    setT((value) => Math.min(value, clip.duration));
    if (selectedId !== null && !clip.instances.some((instance) => instance.id === selectedId)) setSelectedId(null);
    if (selectedCameraKey !== null && !cameraKeyTimes(clip).some((key) => Math.abs(key - selectedCameraKey) <= 1e-6)) {
      setSelectedCameraKey(null);
    }
  }, [clip, selectedId, selectedCameraKey]);

  // 未落帧预览只在「当前 clip + 当前选中实例 + 当前播放头时刻」下有效：
  // clip 变了（提交 / 撤销 / 重读 / 换片段）或选中变了就作废。
  useEffect(() => {
    setPending(null);
    setCameraPending(null);
  }, [clip]);
  useEffect(() => {
    setPending((current) => (current !== null && current.instanceId !== selectedId ? null : current));
  }, [selectedId]);
  useEffect(() => {
    setCameraPending((current) => {
      if (current === null || clip === null) return current;
      return Math.abs(t - current.t) <= 1e-6 ? current : null;
    });
  }, [t, clip]);
  useEffect(() => {
    setPending((current) => {
      if (current === null || clip === null) return current;
      const instance = clip.instances.find((item) => item.id === current.instanceId);
      if (instance === undefined) return null;
      return Math.abs(t - (instance.existence.at + current.localT)) <= 1e-6 ? current : null;
    });
  }, [t, clip]);

  // 当前编辑中的片段实时回写主轴缓存（时长拖长 / 转场改动立刻反映在主轴上）。
  // 换片段首帧 session 里可能还是旧段 clip，必须核对 session.file 再写，免得把旧段时长盖到新段头上。
  useEffect(() => {
    if (clip === null || file === null || session.file !== file) return;
    setMeta((prev) => {
      const old = prev[file];
      const same =
        old !== undefined &&
        old.duration === clip.duration &&
        old.transitionIn?.kind === clip.transitionIn?.kind &&
        old.transitionIn?.dur === clip.transitionIn?.dur;
      if (same) return prev;
      const next: ClipMeta =
        clip.transitionIn === undefined
          ? { duration: clip.duration }
          : { duration: clip.duration, transitionIn: clip.transitionIn };
      return { ...prev, [file]: next };
    });
  }, [clip, file, session.file]);

  const rafRef = useRef(0);
  /** 逐拍播放的目标时刻（当前轴）；普通播放 / 暂停 / 手动操作时清空。 */
  const clipStopAtRef = useRef<number | null>(null);
  const filmStopAtRef = useRef<number | null>(null);
  /** 普通播放的循环区间（渲染时更新；逐拍目标非空时绕过，方便逐拍跳出循环）。 */
  const clipLoopRangesRef = useRef<readonly BeatLoopRange[]>([]);
  const filmLoopRangesRef = useRef<readonly BeatLoopRange[]>([]);
  useEffect(() => {
    if (!playing || clip === null) return;
    let last = performance.now();
    let current = tRef.current;
    const tick = (now: number): void => {
      const dt = (now - last) / 1000;
      last = now;
      // 播放期间被手动定位（外部 setT）时跟上新位置，不要下一帧跳回旧值。
      if (Math.abs(tRef.current - current) > 1e-9) current = tRef.current;
      const stopAt = clipStopAtRef.current;
      if (stopAt !== null && current + dt >= stopAt - 1e-6) {
        clipStopAtRef.current = null;
        tRef.current = stopAt;
        setT(stopAt);
        setPlaying(false);
        return;
      }
      const rawNext = current + dt;
      // 逐拍播放（stopAt 非空）忽略循环区间，能正常跳出；普通播放按循环拍点区间回绕。
      const stepped = stopAt !== null ? rawNext : beatLoopStep(clipLoopRangesRef.current, current, rawNext);
      const next = Math.min(stepped, duration);
      current = next;
      tRef.current = next;
      if (next >= duration) {
        tRef.current = duration;
        setT(duration);
        setPlaying(false);
        return;
      }
      setT(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, clip, duration]);

  const filmRafRef = useRef(0);
  useEffect(() => {
    if (!filmPlaying || filmTotal <= 0) return;
    let last = performance.now();
    let current = filmTRef.current;
    const tick = (now: number): void => {
      const dt = (now - last) / 1000;
      last = now;
      if (Math.abs(filmTRef.current - current) > 1e-9) current = filmTRef.current;
      const stopAt = filmStopAtRef.current;
      if (stopAt !== null && current + dt >= stopAt - 1e-6) {
        filmStopAtRef.current = null;
        filmTRef.current = stopAt;
        setFilmT(stopAt);
        setFilmPlaying(false);
        return;
      }
      const rawNext = current + dt;
      const stepped = stopAt !== null ? rawNext : beatLoopStep(filmLoopRangesRef.current, current, rawNext);
      const next = Math.min(stepped, filmTotal);
      current = next;
      filmTRef.current = next;
      if (next >= filmTotal) {
        filmTRef.current = filmTotal;
        setFilmT(filmTotal);
        setFilmPlaying(false);
        return;
      }
      setFilmT(next);
      filmRafRef.current = requestAnimationFrame(tick);
    };
    filmRafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(filmRafRef.current);
  }, [filmPlaying, filmTotal]);
  useEffect(() => {
    setFilmT((value) => Math.min(Math.max(value, 0), filmTotal));
  }, [filmTotal]);

  const stopClipPlay = useCallback((): void => {
    clipStopAtRef.current = null;
    setPlaying(false);
  }, []);
  const stopFilmPlay = useCallback((): void => {
    filmStopAtRef.current = null;
    setFilmPlaying(false);
  }, []);
  /** 手动定位播放头时取消在途逐拍目标并停下，避免下一帧又跳回旧拍点 / 继续被循环区间困住。 */
  const seekClip = useCallback((next: number): void => {
    clipStopAtRef.current = null;
    setPlaying(false);
    setT(next);
  }, []);

  const togglePlay = useCallback((): void => {
    if (axisRef.current === 'main') {
      if (filmPlayingRef.current) {
        stopFilmPlay();
        return;
      }
      const total = filmTotalRef.current;
      if (!(total > 0)) return;
      if (filmTRef.current >= total - 1e-6) {
        filmTRef.current = 0;
        setFilmT(0);
      }
      filmStopAtRef.current = null;
      setFilmPlaying(true);
      return;
    }
    const current = clipRef.current;
    if (current === null) return;
    if (playingRef.current) {
      stopClipPlay();
      return;
    }
    if (tRef.current >= current.duration) setT(0);
    clipStopAtRef.current = null;
    setPlaying(true);
  }, [stopClipPlay, stopFilmPlay]);

  /** 删选中拍点需要 saveProject（定义在后面），借 ref 传一下，避免 useCallback 依赖先于 const 初始化。 */
  const deleteBeatActionRef = useRef<(at: number) => void>(() => {});
  // Delete / Backspace：选中的拍点 > 选中的镜头帧 > 选中的关键帧 > 选中的实例块；删帧后保留实例选择，再按一次才删实例。
  const deleteSelection = useCallback((): void => {
    if (selectedBeatAt !== null) {
      deleteBeatActionRef.current(selectedBeatAt);
      return;
    }
    const current = clipRef.current;
    if (current === null) return;
    if (cameraSelected && selectedCameraKey !== null) {
      if (!cameraKeyTimes(current).some((key) => Math.abs(key - selectedCameraKey) <= 1e-6)) {
        setSelectedCameraKey(null);
        return;
      }
      try {
        const next = removeCoreCameraKey(current, selectedCameraKey);
        session.commit(next, `删镜头帧 ${selectedCameraKey.toFixed(2)}s`);
        setSelectedCameraKey(null);
        setCameraPending(null);
        setProblem(null);
      } catch (error) {
        setProblem(`删镜头帧失败：${messageOf(error)}`);
      }
      return;
    }
    if (selectedId === null) return;
    const instance = current.instances.find((item) => item.id === selectedId);
    if (instance === undefined) return;
    if (selectedKey !== null) {
      if (!coreKeyTimes(instance).some((key) => Math.abs(key - selectedKey) <= 1e-6)) {
        setSelectedKey(null);
        return;
      }
      try {
        const next = removeCorePoseKey(current, selectedId, selectedKey);
        session.commit(next, `删关键帧 ${selectedKey}s`);
        setSelectedKey(null);
        setPending(null);
        setProblem(null);
      } catch (error) {
        setProblem(`删关键帧失败：${messageOf(error)}`);
      }
      return;
    }
    session.commit(removeInstance(current, selectedId), `删实例 ${selectedId}`);
    setSelectedId(null);
    setSelectedKey(null);
    setPending(null);
    setProblem(null);
  }, [cameraSelected, selectedCameraKey, selectedId, selectedKey, selectedBeatAt, session]);

  // 全局快捷键：空格（按住=抓手，未拖松手=播放/暂停）、Ctrl+Space 逐拍播放、Ctrl+Z、F、Ctrl+0、Delete/Backspace 删选中（拍点/关键帧/镜头帧/实例）。焦点在按钮上也生效，只有输入框里让路。
  const undoActionRef = useRef<() => void>(() => {});
  const stepActionRef = useRef<() => void>(() => {});
  const liveRef = useRef({
    selectedId,
    undo: () => { void undoActionRef.current(); },
    stepPlay: () => { stepActionRef.current(); },
    requestFocus,
    togglePlay,
    deleteSelection,
  });
  liveRef.current = {
    selectedId,
    undo: () => { void undoActionRef.current(); },
    stepPlay: () => { stepActionRef.current(); },
    requestFocus,
    togglePlay,
    deleteSelection,
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod && !event.altKey && !isTextEntryTarget(event.target) && isDeleteKey(event)) {
        event.preventDefault();
        // 按住 Delete 的自动重复不连删第二层（删完关键帧后别顺手把实例也删了）。
        if (event.repeat) return;
        liveRef.current.deleteSelection();
        return;
      }
      if (isTextEntryTarget(event.target)) return;
      if (mod && event.code === 'Space') {
        event.preventDefault();
        if (event.repeat) return;
        liveRef.current.stepPlay();
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        if (event.repeat) return;
        spaceDownRef.current = true;
        spacePannedRef.current = false;
        setSpaceHeld(true);
        return;
      }
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        liveRef.current.undo();
        return;
      }
      if (mod && event.key === '0') {
        event.preventDefault();
        liveRef.current.requestFocus('frame');
        return;
      }
      if (!mod && !event.altKey && (event.key === 'f' || event.key === 'F')) {
        event.preventDefault();
        const id = liveRef.current.selectedId;
        if (id === null) liveRef.current.requestFocus('frame');
        else liveRef.current.requestFocus('instance', id);
      }
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code !== 'Space') return;
      if (!spaceDownRef.current) return;
      spaceDownRef.current = false;
      setSpaceHeld(false);
      if (isTextEntryTarget(event.target)) return;
      if (!spacePannedRef.current) liveRef.current.togglePlay();
    };
    const onBlur = (): void => {
      spaceDownRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const selected = useMemo(
    () => shownClip?.instances.find((instance) => instance.id === selectedId) ?? null,
    [shownClip, selectedId],
  );
  const prototypeByKind = useMemo(() => new Map(prototypes.map((proto) => [proto.kind, proto] as const)), [prototypes]);
  const selectedPrototype = useMemo(
    () => (selected === null ? undefined : prototypeByKind.get(selected.proto)),
    [prototypeByKind, selected],
  );
  // 换实例清空骨选中；撤销 / 重读把骨删掉时也自动取消高亮。
  useEffect(() => {
    setSelectedBoneId(null);
  }, [selectedId]);
  useEffect(() => {
    if (selectedBoneId === null) return;
    const ok =
      selectedPrototype !== undefined &&
      selectedPrototype.engine === 'fig' &&
      selectedPrototype.bones.some((bone) => bone.id === selectedBoneId);
    if (!ok) setSelectedBoneId(null);
  }, [selectedBoneId, selectedPrototype]);

  /** 选实例（或点空白取消选中）统一走这里；`fit` = 同时把画布适配到该实例包围盒。 */
  const selectInstance = useCallback(
    (id: string | null, fit = false): void => {
      setSelectedBeatAt(null);
      setSelectedId(id);
      setSelectedKey(null);
      setCameraSelected(false);
      if (id !== null) setCameraPending(null);
      if (id !== null && fit) requestFocus('instance', id);
    },
    [requestFocus],
  );

  /** 选中拍点：与实例 / 镜头选中互斥，Delete 才有唯一目标；拍点已随工程清空时传 null 只取消拍点选中。 */
  const selectBeat = useCallback((at: number | null): void => {
    setSelectedBeatAt(at);
    if (at === null) return;
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(false);
    setSelectedCameraKey(null);
    setCameraPending(null);
  }, []);

  /** 选中镜头（点镜头轨 / 画布取景框 / 镜头面板）：与实例选中互斥。 */
  const selectCamera = useCallback((): void => {
    setSelectedBeatAt(null);
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(true);
  }, []);

  const selectCameraKey = useCallback((key: number | null): void => {
    setSelectedBeatAt(null);
    setSelectedCameraKey(key);
  }, []);

  const applyCameraPending = useCallback((next: CameraPending | null): void => {
    setCameraPending(next);
    if (next !== null) {
      setSelectedBeatAt(null);
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(true);
    }
  }, []);

  // 选中的关键帧必须真的存在（删帧 / 重读 / 撤销之后旧时刻可能已经没了）。
  useEffect(() => {
    if (selectedKey === null) return;
    if (selected === null || !coreKeyTimes(selected).some((key) => Math.abs(key - selectedKey) <= 1e-6)) {
      setSelectedKey(null);
    }
  }, [selected, selectedKey]);

  // 选中的拍点必须真的还在（删拍点 / 清空 / 重读工程之后旧时刻可能没了）。
  useEffect(() => {
    if (selectedBeatAt === null) return;
    const beats = project.beats?.beats ?? [];
    if (!beats.some((beat) => Math.abs(beat.at - selectedBeatAt) <= 1e-4)) setSelectedBeatAt(null);
  }, [project.beats, selectedBeatAt]);

  /** 该文件在成片时间轴上的起点秒数（全片未加载时先返回 0）。 */
  const startOfClip = useCallback(
    (nextFile: string | null): number => {
      if (filmClips === null || nextFile === null) return 0;
      let start = 0;
      for (let index = 0; index < project.clips.length; index += 1) {
        const entry = project.clips[index];
        if (entry === undefined) continue;
        if (entry.file === nextFile) return start;
        start += filmClips[index]?.duration ?? 0;
      }
      return 0;
    },
    [filmClips, project.clips],
  );

  /** 当前片段范围内的项目拍点（clip 局部绝对秒）：给时间轴刻度、吸附和对齐用。 */
  const clipBeatTimes = useMemo(() => {
    if (file === null) return [];
    const dur = clip?.duration ?? meta[file]?.duration ?? 0;
    return beatTimesInClip(filmBeats, startOfClip(file), dur);
  }, [file, clip?.duration, meta, filmBeats, startOfClip]);

  /** 当前片段范围内的循环拍点（clip 局部绝对秒；片段末尾属于下一段，不重复算进本段）。 */
  const clipLoopStarts = useMemo(() => {
    if (file === null) return [];
    const dur = clip?.duration ?? meta[file]?.duration ?? 0;
    if (!(dur > 0)) return [];
    return beatTimesInClip(filmLoopStarts, startOfClip(file), dur).filter((beat) => beat < dur - 1e-4);
  }, [file, clip?.duration, meta, filmLoopStarts, startOfClip]);

  /** 片段内轴普通播放的循环区间（循环拍点 → 本段下一拍 / 片尾）。 */
  const clipLoopRanges = useMemo(() => {
    if (file === null) return [];
    const dur = clip?.duration ?? meta[file]?.duration ?? 0;
    return beatLoopRanges(dur, clipBeatTimes, clipLoopStarts);
  }, [file, clip?.duration, meta, clipBeatTimes, clipLoopStarts]);

  filmLoopRangesRef.current = filmLoopRanges;
  clipLoopRangesRef.current = clipLoopRanges;

  /**
   * 逐拍播放（按钮 / Ctrl+Space）：从当前播放头以 1× 播到下一个拍点并暂停。
   * 逐拍播放途中再次触发 = 跳拍：直接跳到当前目标拍点，并立刻开始播向再下一拍。
   * 后面没有拍点就播到片段 / 全片末尾；已在末尾则与普通播放一致从 0 重来。
   */
  const stepPlay = useCallback((): void => {
    if (axisRef.current === 'main') {
      const total = filmTotalRef.current;
      if (!(total > 0) || filmBeats.length === 0) return;
      const steppingTarget = filmStopAtRef.current;
      if (steppingTarget !== null) {
        // 跳拍：正在逐拍途中再按 → 直接落到当前目标拍点，继续播向下一拍。
        if (steppingTarget >= total - 1e-6) {
          filmTRef.current = 0;
          setFilmT(0);
          const target = nextBeatTarget(0, filmBeats, total);
          if (target === null) return;
          filmStopAtRef.current = target;
          return;
        }
        filmTRef.current = steppingTarget;
        setFilmT(steppingTarget);
        const target = nextBeatTarget(steppingTarget, filmBeats, total);
        if (target === null) {
          filmStopAtRef.current = null;
          setFilmPlaying(false);
          return;
        }
        filmStopAtRef.current = target;
        return;
      }
      let base = filmTRef.current;
      if (base >= total - 1e-6) {
        base = 0;
        filmTRef.current = 0;
        setFilmT(0);
      }
      const target = nextBeatTarget(base, filmBeats, total);
      if (target === null) return;
      filmStopAtRef.current = target;
      if (!filmPlayingRef.current) setFilmPlaying(true);
      return;
    }
    const current = clipRef.current;
    if (current === null || current.duration <= 0 || clipBeatTimes.length === 0) return;
    const steppingTarget = clipStopAtRef.current;
    if (steppingTarget !== null) {
      // 跳拍：正在逐拍途中再按 → 直接落到当前目标拍点，继续播向下一拍。
      if (steppingTarget >= current.duration - 1e-6) {
        tRef.current = 0;
        setT(0);
        const target = nextBeatTarget(0, clipBeatTimes, current.duration);
        if (target === null) return;
        clipStopAtRef.current = target;
        return;
      }
      tRef.current = steppingTarget;
      setT(steppingTarget);
      const target = nextBeatTarget(steppingTarget, clipBeatTimes, current.duration);
      if (target === null) {
        clipStopAtRef.current = null;
        setPlaying(false);
        return;
      }
      clipStopAtRef.current = target;
      return;
    }
    let base = tRef.current;
    if (base >= current.duration - 1e-6) {
      base = 0;
      tRef.current = 0;
      setT(0);
    }
    const target = nextBeatTarget(base, clipBeatTimes, current.duration);
    if (target === null) return;
    clipStopAtRef.current = target;
    if (!playingRef.current) setPlaying(true);
  }, [clipBeatTimes, filmBeats]);
  stepActionRef.current = () => {
    stepPlay();
  };

  /** 节拍面板「在播放头加拍点」/ 显示用的全片全局时刻。 */
  const currentFilmT = axis === 'main' ? filmT : startOfClip(file) + t;

  /** 一键对齐：选中的姿态关键帧 / 镜头帧 → 最近的项目拍点（走场景会话写盘，支持撤销）。 */
  const alignSelectedKeyToBeat = useCallback((): void => {
    if (clip === null) return;
    try {
      if (cameraSelected && selectedCameraKey !== null) {
        const result = alignCameraKeyToBeat(clip, selectedCameraKey, clipBeatTimes);
        if (result.clip !== clip) session.commit(result.clip, `镜头帧对齐拍点 ${result.beat.toFixed(3)}s`);
        setSelectedCameraKey(result.keyT);
        setT(result.keyT);
        setProblem(null);
        return;
      }
      if (selected !== null && selectedKey !== null) {
        const result = alignPoseKeyToBeat(clip, selected.id, selectedKey, clipBeatTimes);
        if (result.clip !== clip) session.commit(result.clip, `关键帧对齐拍点 ${result.beat.toFixed(3)}s`);
        setSelectedKey(result.keyT);
        setT(selected.existence.at + result.keyT);
        setProblem(null);
      }
    } catch (error) {
      if (!(error instanceof CoreEditError)) throw error;
      setProblem(error.message);
    }
  }, [clip, cameraSelected, selectedCameraKey, selected, selectedKey, clipBeatTimes, session]);

  /** 进入某一段的片段内轴（左栏点片段 / 主轴进入 / 新建片段）。 */
  const enterClip = useCallback(
    (nextFile: string): void => {
      if (nextFile !== file) {
        setFile(nextFile);
        setT(0);
        clipStopAtRef.current = null;
      }
      filmStopAtRef.current = null;
      setFilmPlaying(false);
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(false);
      setSelectedCameraKey(null);
      setCameraPending(null);
      setSelectedBeatAt(null);
      setAxis('clip');
      requestFocus('frame');
    },
    [file, requestFocus],
  );

  /** 在主轴里点一段 / 点 ⋈：切到这一段看属性，并把成片预览定位到该段起点，但不离开主轴。 */
  const pickClip = useCallback(
    (nextFile: string): void => {
      if (nextFile === file) return;
      setFile(nextFile);
      setT(0);
      clipStopAtRef.current = null;
      filmStopAtRef.current = null;
      setFilmPlaying(false);
      setFilmT(startOfClip(nextFile));
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(false);
      setSelectedCameraKey(null);
      setCameraPending(null);
    },
    [file, startOfClip],
  );

  const backToMain = useCallback((): void => {
    setAxis('main');
    clipStopAtRef.current = null;
    filmStopAtRef.current = null;
    setPlaying(false);
    setFilmPlaying(false);
    setFilmT(startOfClip(file));
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(false);
    setSelectedCameraKey(null);
    setCameraPending(null);
  }, [file, startOfClip]);

  const createClip = useCallback(async (): Promise<{ ok: true; file: string } | { ok: false; error: string }> => {
    if (target === null) return { ok: false, error: '没有连上 writer：先打开一个工程' };
    const entry = newClipEntry(project);
    setBusy(true);
    setProblem(null);
    try {
      await writeClipDoc(target, entry.file, emptyClipOf(entry.id, 5), '');
      const nextProject: Project = {
        ...project,
        clips: [...project.clips, { clip: entry.id, file: entry.file }],
      };
      const posted = await commitProject(target, nextProject, projectHashRef.current);
      projectHashRef.current = posted.hash;
      projectRef.current = posted.project;
      onProjectChange(posted.project, posted.hash);
      setFile(entry.file);
      setT(0);
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(false);
      setSelectedCameraKey(null);
      setCameraPending(null);
      setAxis('clip');
      return { ok: true, file: entry.file };
    } catch (error) {
      const message = `新建片段失败：${messageOf(error)}`;
      setProblem(message);
      return { ok: false, error: message };
    } finally {
      setBusy(false);
    }
  }, [target, project, onProjectChange]);

  /** 把一次 project.json 写盘排进串行队列：保存与撤销共用，连续操作不拿旧 hash 撞 409。 */
  const runProjectWrite = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = projectSaveQueue.current.then(task);
    projectSaveQueue.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  /** 改工程级输出参数（画幅 / fps / 节拍）：走 project.json 写盘出口，写前快照进撤销栈，写完回传新 hash。 */
  const saveProject = useCallback(
    (next: Project): Promise<string> => {
      const previewVersion = projectPreviewVersion.current;
      return runProjectWrite(async () => {
        if (target === null) throw new Error('没有连上 writer：先打开一个工程');
        const clearIfUnchanged = (): void => {
          if (projectPreviewVersion.current !== previewVersion) return;
          setProjectPreview(null);
        };
        try {
          const before = cloneProject(projectRef.current);
          const posted = await commitProject(target, next, projectHashRef.current);
          projectHashRef.current = posted.hash;
          projectRef.current = posted.project;
          if (!sameProject(before, posted.project)) {
            undoStackRef.current = pushUndoStep(undoStackRef.current, {
              kind: 'project',
              label: projectEditLabel(before, posted.project),
              before,
            });
          }
          setUndoNotice(null);
          onProjectChange(posted.project, posted.hash);
          clearIfUnchanged();
          return `已写入 project.json（${posted.ms} ms）`;
        } catch (error) {
          clearIfUnchanged();
          throw error;
        }
      });
    },
    [target, onProjectChange, runProjectWrite],
  );

  /** Delete / Backspace 删选中的拍点：和右栏「删选中」走同一条 patchProjectRemoveBeat + saveProject（可 Ctrl+Z 撤销）。 */
  const deleteSelectedBeat = useCallback(
    (at: number): void => {
      try {
        const next = patchProjectRemoveBeat(projectRef.current, at);
        setProjectPreview(null);
        setSelectedBeatAt(null);
        setProblem(null);
        void saveProject(next).catch((error: unknown) => {
          setProblem(`删拍点失败：${messageOf(error)}`);
        });
      } catch (error) {
        setProblem(`删拍点失败：${messageOf(error)}`);
      }
    },
    [saveProject],
  );
  deleteBeatActionRef.current = deleteSelectedBeat;

  /**
   * 统一撤销 Ctrl+Z / 顶栏「撤销」/ CLIPLAB.undo：
   *   - 栈顶是工程步（拍点、画幅、fps…）→ 把写前那份 Project 快照按当前 hash 写回 project.json；
   *   - 栈顶是片段步 → 仍走 session.undo() 的 writer `.bak`；
   *   - 栈空（例如刷新后）→ 回退片段 `.bak`，保持原有兼容。
   * 撤销期间别的操作再入栈时按对象身份移除本步，不盲删栈顶。
   */
  const undoLastAction = useCallback(
    (): Promise<{ ok: boolean; error?: string }> => {
      const run = undoQueueRef.current.then(async (): Promise<{ ok: boolean; error?: string }> => {
        await projectSaveQueue.current;
        const step = topUndoStep(undoStackRef.current);
        if (step === null || step.kind === 'clip') {
          setClipPreview(null);
          setPending(null);
          setCameraPending(null);
          const result = await session.undo();
          if (!result.ok) return { ok: false, error: result.error ?? '撤销失败' };
          if (step !== null) {
            undoStackRef.current = dropUndoStep(undoStackRef.current, step);
            setSelectedKey(null);
            setSelectedBoneId(null);
          }
          setUndoNotice(null);
          return { ok: true };
        }
        if (target === null) {
          const error = '没有连上 writer：先打开一个工程';
          setProblem(error);
          return { ok: false, error };
        }
        setProjectPreview(null);
        setProblem(null);
        try {
          const posted = await runProjectWrite(async () => commitProject(target, step.before, projectHashRef.current));
          projectHashRef.current = posted.hash;
          projectRef.current = posted.project;
          undoStackRef.current = dropUndoStep(undoStackRef.current, step);
          onProjectChange(posted.project, posted.hash);
          setUndoNotice(`已撤销：${step.label}（${posted.ms} ms）`);
          return { ok: true };
        } catch (error) {
          const message = `撤销失败：${messageOf(error)}`;
          setProblem(message);
          return { ok: false, error: message };
        }
      });
      undoQueueRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [onProjectChange, runProjectWrite, session, target],
  );
  undoActionRef.current = () => {
    void undoLastAction();
  };

  const addInstance = (proto: Prototype): void => {
    if (clip === null) return;
    try {
      const next = addInstanceOf(clip, proto, project, t);
      const added = next.instances[next.instances.length - 1];
      session.commit(next, `加入 ${proto.kind}`);
      if (added !== undefined) selectInstance(added.id);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof EmptyMaterialError ? error.message : `加入 ${proto.kind} 失败：${messageOf(error)}`);
    }
  };

  /** 加入剪辑区固有文字框（不依赖原型素材，数据在 instance.text 里）。 */
  const addTextBox = (): void => {
    if (clip === null) return;
    const next = addTextInstance(clip, project, t);
    const added = next.instances[next.instances.length - 1];
    session.commit(next, '加入文字框');
    if (added !== undefined) selectInstance(added.id);
    if (axis === 'main') setAxis('clip');
    setProblem(null);
  };

  /** 加入剪辑区固有卡片（不依赖原型素材，数据在 instance.card 里）。 */
  const addCard = (): void => {
    if (clip === null) return;
    const next = addCardInstance(clip, project, t);
    const added = next.instances[next.instances.length - 1];
    session.commit(next, '加入卡片');
    if (added !== undefined) selectInstance(added.id);
    if (axis === 'main') setAxis('clip');
    setProblem(null);
  };

  const applyPending = useCallback((next: PendingPose | null): void => {
    setPending(next);
    if (next !== null) setSelectedKey(null);
  }, []);

  // 自动落帧开关写 localStorage，下次打开保持；切换时清掉旧的手动未落帧预览，避免两种口径混在一起。
  useEffect(() => {
    try {
      localStorage.setItem(AUTO_KEY_PREF_KEY, autoKey ? '1' : '0');
    } catch {
      /* 隐私模式禁用 storage 时只当前会话生效 */
    }
  }, [autoKey]);
  const toggleAutoKey = useCallback((next: boolean): void => {
    setAutoKey(next);
    setPending(null);
    setCameraPending(null);
  }, []);
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(AUTO_IK_PREF_KEY, autoIk ? '1' : '0');
    } catch {
      /* 隐私模式禁用 storage 时只当前会话生效 */
    }
  }, [autoIk]);

  const selectedInside =
    selected !== null && t >= selected.existence.at - 1e-9 && t <= selected.existence.at + selected.existence.dur + 1e-9;
  const pendingForSelected =
    pending !== null &&
    selected !== null &&
    selectedInside &&
    pending.instanceId === selected.id &&
    Math.abs(pending.localT - localTimeOf(selected, t)) <= 1e-6;

  /** 时间轴栏 / 面板共用的显式打帧：把当前有效姿态（预览优先）整体写成播放头这一刻的关键帧。 */
  const pinSelectedPose = useCallback((): void => {
    if (clip === null || selected === null) return;
    if (t < selected.existence.at - 1e-9 || t > selected.existence.at + selected.existence.dur + 1e-9) return;
    const localT = localTimeOf(selected, t);
    try {
      const { clip: next } = pinPoseKey(clip, selected, selectedPrototype, localT, pending);
      session.commit(next, `在 ${localT.toFixed(2)}s 打关键帧 ${selected.id}`);
      setPending(null);
      setSelectedKey(localT);
      setProblem(null);
    } catch (error) {
      setProblem(`打关键帧失败：${messageOf(error)}`);
    }
  }, [clip, selected, selectedPrototype, t, pending, session]);

  const cameraPendingHere = cameraPendingAt(cameraPending, t);

  /** 时间轴 / 镜头面板共用的显式打镜头帧：把当前有效机位写成播放头这一刻的镜头关键帧。 */
  const pinCamera = useCallback((): void => {
    if (clip === null) return;
    const keyT = roundT(Math.min(Math.max(t, 0), clip.duration));
    try {
      const next = pinCameraKey(clip, project, keyT, cameraPending);
      session.commit(next, `在 ${keyT.toFixed(2)}s 打镜头帧`);
      setCameraPending(null);
      setSelectedCameraKey(keyT);
      setCameraSelected(true);
      setSelectedId(null);
      setSelectedKey(null);
      setProblem(null);
    } catch (error) {
      setProblem(`打镜头帧失败：${messageOf(error)}`);
    }
  }, [clip, project, t, cameraPending, session]);

  /** 显式动作：选中某个块 → 在播放头给镜头打一帧聚焦它（占画幅约 68%），切到镜头面板继续调。 */
  const focusCameraOnSelected = useCallback((): void => {
    if (clip === null || selected === null) return;
    try {
      const result = focusCameraOnInstance(clip, project, prototypes, selected.id, t);
      session.commit(result.clip, `镜头聚焦 ${selected.id} @ ${result.keyT.toFixed(2)}s`);
      setCameraPending(null);
      setCameraSelected(true);
      setSelectedId(null);
      setSelectedKey(null);
      setSelectedCameraKey(result.keyT);
      setProblem(null);
    } catch (error) {
      setProblem(`镜头聚焦失败：${messageOf(error)}`);
    }
  }, [clip, selected, project, prototypes, t, session]);

  const cameraPinned = cameraSelected;
  const cameraPinPending = cameraPendingHere !== null;
  const cameraHasKeyHere =
    clip !== null && (clip.camera?.keys ?? []).some((key) => Math.abs(key.t - roundT(t)) <= 1e-6);

  const banner = problem ?? session.error;
  const firstFile = project.clips[0]?.file ?? null;
  const currentClipIndex = Math.max(0, project.clips.findIndex((entry) => entry.file === file));
  const currentClipStart = startOfClip(file);
  const stepDisabled =
    axis === 'main'
      ? filmClips === null || filmTotal <= 0 || filmBeats.length === 0
      : clip === null || clipBeatTimes.length === 0;
  const stepTitle =
    axis === 'main'
      ? filmBeats.length === 0
        ? '逐拍播放（Ctrl+Space）：当前工程还没有拍点'
        : '逐拍播放（Ctrl+Space）：从播放头播到下一拍点并暂停；播放中再按一次直接跳到下一拍继续播'
      : clipBeatTimes.length === 0
        ? '逐拍播放（Ctrl+Space）：本段没有拍点'
        : '逐拍播放（Ctrl+Space）：从播放头播到下一拍点并暂停；播放中再按一次直接跳到下一拍继续播';

  // 实测控制面（dev only）：`window.CLIPLAB`。每次渲染重挂，闭包都拿当前会话与最新最写盘链。
  useClipLab({
    project,
    filmTotal,
    prototypes,
    target,
    reloadScene: onReloadScene,
    file,
    clipIndex: currentClipIndex,
    clipStart: currentClipStart,
    clipDocs,
    clipIndexState: clipIndex,
    axis,
    loading: session.loading,
    status: session.status,
    error: session.error,
    problem,
    t,
    playing,
    selectedId,
    selectedBoneId,
    selectedKey,
    cameraSelected,
    selectedCameraKey,
    cameraFixed,
    autoKey,
    autoIk,
    pending,
    cameraPending,
    session,
    setT,
    setPlaying,
    setAxis,
    selectInstance,
    selectCamera,
    selectCameraKey,
    setSelectedKey,
    setSelectedBoneId,
    setPending: applyPending,
    setCameraPending,
    toggleAutoKey,
    setAutoIk,
    setClipPreview,
    setProjectPreview: previewProject,
    saveProject,
    undo: undoLastAction,
    createClip,
    enterClip,
    setProblem,
  });

  return (
    <div
      className="clip-app"
      data-testid="clip-shell"
      data-resizing={resizingSide ? '1' : undefined}
      data-resizing-v={resizingTimeline ? '1' : undefined}
    >
      <div className={leftOpen ? 'clip-left-wrap' : 'clip-left-wrap collapsed'}>
      <aside className={leftOpen ? 'clip-left' : 'clip-left collapsed'} style={leftOpen ? { width: leftW } : undefined}>
        {leftOpen ? (
          <>
            <div className="clip-left-head">
              <span>
                片段 <span className="clip-left-count">{project.clips.length}</span>
              </span>
              <span className="clip-left-head-actions">
                <button type="button" className="clip-mini-btn" disabled={busy || target === null} onClick={() => void createClip()}>
                  ＋ 新建
                </button>
                <button type="button" className="clip-fold-btn" title="收起左栏" onClick={toggleLeft}>
                  ‹
                </button>
              </span>
            </div>
            <ClipClipList
              entries={project.clips}
              docs={clipDocs}
              activeFile={axis === 'clip' ? file : null}
              onOpen={enterClip}
            />

            <div className="clip-left-head">
              <span>实例</span>
              <span className="clip-left-count">{shownClip?.instances.length ?? 0}</span>
            </div>
            {shownClip === null ? (
              <p className="clip-left-empty">{session.loading ? '读取中…' : '选一段剪辑'}</p>
            ) : shownClip.instances.length === 0 ? (
              <p className="clip-left-empty">空片段：下面加一个素材</p>
            ) : (
              <ul className="clip-inst-list">
                {shownClip.instances.map((instance) => {
                  const issue = materialIssueOf(instance, prototypeByKind.get(instance.proto));
                  return (
                    <li key={instance.id}>
                      <button
                        type="button"
                        className={instance.id === selectedId ? 'on' : ''}
                        title={
                          issue === null
                            ? '选中并把画布适配到它'
                            : `${issue.label}：${issue.detail}`
                        }
                        onClick={() => selectInstance(instance.id, true)}
                      >
                        <span className="clip-inst-name">{instance.id}</span>
                        {issue === null ? null : (
                          <span
                            className={`clip-inst-warn clip-inst-warn-${issue.kind}`}
                            data-testid="instance-material-issue"
                            data-kind={issue.kind}
                          >
                            {issue.kind === 'missing' ? '丢失' : '空'}
                          </span>
                        )}
                        <span className="clip-inst-time">
                          {instance.existence.at.toFixed(2)}–{(instance.existence.at + instance.existence.dur).toFixed(2)}s
                        </span>
                      </button>
                      <button
                        type="button"
                        className="clip-inst-goto"
                        title="把播放头放到它的起点"
                        onClick={() => {
                          selectInstance(instance.id);
                          seekClip(instance.existence.at);
                        }}
                      >
                        →
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="clip-left-head">
              <span>固有素材</span>
              <span className="clip-left-count">2</span>
            </div>
            <ul className="clip-proto-list clip-builtin-list" data-testid="builtin-materials">
              <li>
                <button
                  type="button"
                  data-testid="add-textbox"
                  title="加入一个文字框（剪辑区固有素材，不依赖原型；宽度限制换行，高度自动包住文字不裁剪）"
                  disabled={clip === null}
                  onClick={addTextBox}
                >
                  <span className="clip-builtin-icon">T</span>
                  <span className="clip-inst-name">文字框</span>
                  <span className="clip-proto-engine">固有</span>
                  <span className="clip-proto-add">＋</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-testid="add-card"
                  title="加入一个卡片（剪辑区固有素材：宽高独立自由拉伸、圆角、填充、描边、平移旋转）"
                  disabled={clip === null}
                  onClick={addCard}
                >
                  <span className="clip-builtin-icon clip-card-icon" aria-hidden="true" />
                  <span className="clip-inst-name">卡片</span>
                  <span className="clip-proto-engine">固有</span>
                  <span className="clip-proto-add">＋</span>
                </button>
              </li>
            </ul>

            <div className="clip-left-head">
              <span>其他素材</span>
              <span className="clip-left-count">{prototypes.length}</span>
            </div>
            {prototypes.length === 0 ? (
              <p className="clip-left-empty">工程里还没有其他原型素材：可以去绘画台做一份，或直接用上面的固有素材。</p>
            ) : (
              <ul className="clip-proto-list" data-testid="other-materials">
                {prototypes.map((proto) => {
                  const empty = emptyMaterialReason(proto);
                  const procIssue = proto.engine === 'code' ? procMaterials.errors.get(proto.kind) : undefined;
                  return (
                    <li key={proto.kind}>
                      <button
                        type="button"
                        className={empty === null ? undefined : 'clip-proto-empty'}
                        data-testid={`material-${proto.kind}`}
                        data-empty={empty === null ? '0' : '1'}
                        data-code-error={procIssue === undefined ? '0' : '1'}
                        title={
                          procIssue !== undefined
                            ? `程序化素材加载失败：${procIssue}`
                            : empty === null
                              ? `加一个 ${proto.kind} 实例（存在块从播放头开始 2s，居中落在画幅里）`
                              : `空素材：素材「${proto.kind}」${empty}，加入会被拦截；请先去绘画台给它补上图形。`
                        }
                        disabled={clip === null}
                        onClick={() => addInstance(proto)}
                      >
                        <span className={`clip-dot clip-dot-${proto.engine}`} />
                        <span className="clip-inst-name">{proto.kind}</span>
                        {empty === null ? null : (
                          <span className="clip-proto-warn" data-testid="material-empty-tag">
                            空
                          </span>
                        )}
                        {procIssue === undefined ? null : (
                          <span className="clip-proto-warn" data-testid="material-error-tag" title={procIssue}>
                            错
                          </span>
                        )}
                        <span className="clip-proto-engine">{proto.engine}</span>
                        <span className="clip-proto-add">＋</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
      </aside>
      {leftOpen ? (
        <div
          className="clip-resize left"
          title="拖动调整左栏宽度"
          onPointerDown={onSidePointerDown('left')}
          onPointerMove={onSidePointerMove}
          onPointerUp={onSidePointerUp}
          onPointerCancel={onSidePointerUp}
        />
      ) : null}
    </div>

      <div className="clip-main" ref={mainRef}>
        {banner === null ? null : (
          <div className="clip-banner" role="alert">
            {banner}
          </div>
        )}
        {shownClip === null && axis !== 'main' ? (
          <div className="clip-stage">
            <div className="clip-stage-empty">
              {project.clips.length === 0 ? '先新建一个片段' : session.loading ? '读取中…' : '这一段读不进来'}
            </div>
          </div>
        ) : (
          <>
            <div className="clip-toolbar">
              {leftOpen ? null : (
                <button type="button" className="clip-toolbar-fold" title="展开左栏（片段 / 实例 / 素材）" onClick={toggleLeft}>
                  展开左栏
                </button>
              )}
              <button
                type="button"
                className="clip-btn"
                data-testid="clip-play"
                disabled={axis === 'main' ? filmClips === null || filmTotal <= 0 : clip === null}
                title={axis === 'main' ? '播放整部片（空格；转场按成片跨段预览）' : '空格（点一下按钮后按空格也生效）'}
                onClick={togglePlay}
              >
                {(axis === 'main' ? filmPlaying : playing) ? '暂停' : '播放'}
              </button>
              <button
                type="button"
                className="clip-btn"
                data-testid="clip-step-beat"
                disabled={stepDisabled}
                title={stepTitle}
                onClick={stepPlay}
              >
                逐拍播放
              </button>
              <span className="clip-toolbar-time" data-testid="clip-toolbar-time">
                {axis === 'main'
                  ? filmClips === null
                    ? '读取全片…'
                    : `${filmT.toFixed(2)} / ${filmTotal.toFixed(2)}s`
                  : shownClip === null
                    ? '—'
                    : `${t.toFixed(2)} / ${shownClip.duration.toFixed(2)}s`}
              </span>
              <span className="clip-toolbar-grow" />
              <button
                type="button"
                className="clip-btn clip-btn-ghost"
                onClick={() => void undoLastAction()}
                title="回到上一版（Ctrl+Z，可撤销片段与拍点等工程编辑）"
              >
                撤销
              </button>
              <button type="button" className="clip-btn clip-btn-ghost" onClick={session.reload} title="重新读磁盘">
                重读
              </button>
              <span className="clip-toolbar-status">{undoNotice ?? session.status}</span>
              {rightOpen ? null : (
                <button type="button" className="clip-toolbar-fold" title="展开右栏（属性）" onClick={toggleRight}>
                  展开右栏
                </button>
              )}
            </div>
            {axis === 'main' ? (
              filmFrame !== null ? (
                <ClipFilmStage
                  project={shownProject}
                  prototypes={prototypes}
                  target={target}
                  materials={procMaterials.materials}
                  materialErrors={procMaterials.errors}
                  frame={filmFrame}
                />
              ) : (
                <div className="clip-stage" data-testid="clip-film-loading">
                  <div className="clip-stage-empty">
                    {film.error ?? (project.clips.length === 0 ? '还没有片段 —— 进左栏「片段」新建一段' : '读取全片…')}
                  </div>
                </div>
              )
            ) : shownClip === null ? (
              <div className="clip-stage">
                <div className="clip-stage-empty">读取中…</div>
              </div>
            ) : (
              <ClipStage
                project={shownProject}
                prototypes={prototypes}
                target={target}
                materials={procMaterials.materials}
                materialErrors={procMaterials.errors}
                clip={shownClip}
                t={t}
                selectedId={selectedId}
                onSelect={(id) => selectInstance(id)}
                spaceHeld={spaceHeld}
                onSpacePan={() => {
                  spacePannedRef.current = true;
                }}
                focus={focus}
                onPreview={session.preview}
                onCommit={commitClip}
                onSelectKey={setSelectedKey}
                pending={pending}
                onPending={applyPending}
                autoKey={autoKey}
                autoIk={autoIk}
                selectedBone={selectedBoneId}
                onSelectBone={setSelectedBoneId}
                onInteract={() => stopClipPlay()}
                cameraSelected={cameraSelected}
                cameraFixed={cameraFixed}
                cameraPending={cameraPendingHere}
                onSelectCamera={selectCamera}
                onSelectCameraKey={selectCameraKey}
                onCameraPending={applyCameraPending}
              />
            )}
            {axis === 'main' || shownClip !== null ? (
              <div className="clip-tl-dock" style={{ height: timelineH }} data-testid="timeline-dock">
                <div
                  className="clip-tl-resize"
                  title="上下拖动调整时间轴高度（双击恢复默认）"
                  onPointerDown={onTlResizeDown}
                  onPointerMove={onTlResizeMove}
                  onPointerUp={onTlResizeUp}
                  onPointerCancel={onTlResizeUp}
                  onDoubleClick={() => setTimelineH(TL_DEFAULT)}
                />
                {axis === 'main' ? (
                  <ClipMainAxis
                    project={shownProject}
                    clips={filmClips}
                    prototypes={prototypes}
                    target={target}
                    materials={procMaterials.materials}
                    materialErrors={procMaterials.errors}
                    currentFile={file}
                    meta={meta}
                    filmT={filmT}
                    filmPlaying={filmPlaying}
                    onPick={pickClip}
                    onEnter={enterClip}
                    selectedBeatAt={selectedBeatAt}
                    onSelectBeat={selectBeat}
                    onSeekFilm={(nextFilmT) => {
                      filmStopAtRef.current = null;
                      setFilmPlaying(false);
                      setFilmT(nextFilmT);
                    }}
                    onPreviewProject={previewProject}
                    onCommitProject={saveProject}
                    timelineViewRef={mainTimelineViewRef}
                  />
                ) : shownClip === null ? null : (
                  <ClipTimeline
                    clip={shownClip}
                    t={t}
                    selectedId={selectedId}
                    selectedKey={selectedKey}
                    playing={playing}
                    onSelect={(id) => selectInstance(id)}
                    onSelectKey={setSelectedKey}
                    onSeek={seekClip}
                    onPreview={session.preview}
                    onCommit={commitClip}
                    onBackToMain={backToMain}
                    cameraSelected={cameraSelected}
                    selectedCameraKey={selectedCameraKey}
                    cameraPendingT={cameraPendingHere?.t ?? null}
                    onSelectCamera={selectCamera}
                    onSelectCameraKey={selectCameraKey}
                    beatTimes={clipBeatTimes}
                    loopBeatTimes={clipLoopStarts}
                    loopRanges={clipLoopRanges}
                    onAlignBeat={alignSelectedKeyToBeat}
                    pinLabel={cameraPinned ? '◆ 打镜头帧' : '◆ 打关键帧'}
                    pinDisabled={cameraPinned ? clip === null : clip === null || selected === null || !selectedInside}
                    pinPending={cameraPinned ? cameraPinPending : pendingForSelected}
                    autoKey={autoKey}
                    onToggleAutoKey={toggleAutoKey}
                    pinTitle={
                      cameraPinned
                        ? cameraPinPending
                          ? '当前镜头机位还没记录：点一下把这一刻写成镜头关键帧'
                          : cameraHasKeyHere
                            ? '刷新播放头这一刻的镜头关键帧（记录当前机位）'
                            : '在播放头给镜头打一个关键帧（记录当前机位）'
                        : selected === null
                          ? '先选中一个在场实例（画布上点它或时间轴点存在块）'
                          : !selectedInside
                            ? '播放头不在这个实例的存在区间里，打不了帧'
                            : pendingForSelected
                              ? '当前姿态还没记录：点一下把这一刻写成关键帧'
                              : '在播放头给选中实例打一个关键帧（记录当前姿态）'
                    }
                    onPinKey={cameraPinned ? pinCamera : pinSelectedPose}
                  />
                )}
              </div>
            ) : null}
          </>
        )}
      </div>

      <div
        className={rightOpen ? 'clip-right' : 'clip-right collapsed'}
        style={rightOpen ? { width: rightW } : undefined}
      >
        {!rightOpen ? null : shownClip === null ? (
          <ClipPanel
            clip={shownClip}
            project={shownProject}
            isFirst={file !== null && file === firstFile}
            onClipCommit={commitClip}
            onProjectCommit={saveProject}
            onClipPreview={setClipPreview}
            onProjectPreview={previewProject}
            onCollapse={toggleRight}
            onExportHtml={exportHtml}
            filmTotal={filmTotal}
            filmT={currentFilmT}
            selectedBeatAt={selectedBeatAt}
            onSelectBeat={selectBeat}
            clipIndex={currentClipIndex}
            clipStart={currentClipStart}
          />
        ) : cameraSelected ? (
          <CameraInspector
            clip={shownClip}
            project={shownProject}
            t={t}
            onSeek={seekClip}
            onCommit={commitClip}
            onPreview={setClipPreview}
            selectedKey={selectedCameraKey}
            onSelectKey={setSelectedCameraKey}
            pending={cameraPending}
            onPending={setCameraPending}
            autoKey={autoKey}
            fixed={cameraFixed}
            onToggleFixed={() => setCameraFixed((value) => !value)}
            onCollapse={toggleRight}
          />
        ) : selected === null ? (
          <ClipPanel
            clip={shownClip}
            project={shownProject}
            isFirst={file !== null && file === firstFile}
            onClipCommit={commitClip}
            onProjectCommit={saveProject}
            onClipPreview={setClipPreview}
            onProjectPreview={previewProject}
            onCollapse={toggleRight}
            onExportHtml={exportHtml}
            filmTotal={filmTotal}
            filmT={currentFilmT}
            selectedBeatAt={selectedBeatAt}
            onSelectBeat={selectBeat}
            clipIndex={currentClipIndex}
            clipStart={currentClipStart}
          />
        ) : (
          <ClipInspector
            clip={shownClip}
            instance={selected}
            prototype={selectedPrototype}
            frameCenter={{ x: shownProject.output.w / 2, y: shownProject.output.h / 2 }}
            t={t}
            onSeek={seekClip}
            onCommit={commitClip}
            onPreview={setClipPreview}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
            pending={pending}
            onPending={applyPending}
            autoKey={autoKey}
            autoIk={autoIk}
            onToggleAutoIk={setAutoIk}
            selectedBone={selectedBoneId}
            onSelectBone={setSelectedBoneId}
            material={selectedPrototype?.engine === 'code' ? (procMaterials.materials.get(selectedPrototype.kind) ?? null) : null}
            materialError={selectedPrototype?.engine === 'code' ? (procMaterials.errors.get(selectedPrototype.kind) ?? null) : null}
            onCollapse={toggleRight}
            onFocusCamera={focusCameraOnSelected}
          />
        )}
        {rightOpen ? (
          <div
            className="clip-resize right"
            title="拖动调整右栏宽度"
            onPointerDown={onSidePointerDown('right')}
            onPointerMove={onSidePointerMove}
            onPointerUp={onSidePointerUp}
            onPointerCancel={onSidePointerUp}
          />
        ) : null}
      </div>
    </div>
  );
}