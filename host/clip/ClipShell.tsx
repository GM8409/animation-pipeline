// 剪辑区的外壳：左栏（片段 / 实例 / 素材）+ 画布 + 时间轴（主轴 ↔ 片段内轴）+ 右栏属性。
//
// 与绘画台在同一个 app 里（顶部区域切换），共用同一个 `sceneStore`、同一个工程目录。
// 素材 = 工程里的原型；这里只读它们，不改素材本身。
// 快捷键：空格 = 按住抓手平移 / 没拖松手 = 播放·暂停；Ctrl+Z = 撤销；F = 适配选中实例（没选就适配画幅）；Ctrl+0 = 适配画幅；
// Delete / Backspace = 删选中的关键帧 / 镜头帧，没选帧时删选中的实例块（输入框里让路）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { coreKeyTimes } from '../../contract/core-motion.ts';
import { commitProject } from '../app/commit-project.ts';
import { removeCoreCameraKey, removeCorePoseKey } from '../app/core-edit.ts';
import type { WriterTarget } from '../store/dispatch.ts';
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
import { cameraPendingAt, focusCameraOnInstance, pinCameraKey } from './clip-camera.ts';
import type { CameraPending } from './clip-camera.ts';
import { useClip } from './useClip.ts';
import { useClipLab } from './hooks/useClipLab.ts';
import { ClipStage } from './ClipStage.tsx';
import type { StageFocus } from './ClipStage.tsx';
import { ClipTimeline } from './ClipTimeline.tsx';
import { ClipMainAxis } from './ClipMainAxis.tsx';
import type { ClipMeta } from './ClipMainAxis.tsx';
import { ClipInspector } from './ClipInspector.tsx';
import { CameraInspector } from './CameraInspector.tsx';
import { ClipPanel } from './ClipPanel.tsx';

export interface ClipShellProps {
  readonly project: Project;
  readonly prototypes: readonly Prototype[];
  readonly target: WriterTarget | null;
  readonly hashes: Readonly<Record<string, string>>;
  /** 工程文档写完（弹 clips 登记 / 改画幅与 fps）：把写回的那份和它的新 hash 交回壳里。 */
  readonly onProjectChange: (project: Project, hash?: string) => void;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const isTypingTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (element === null) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
};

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

export function ClipShell({ project, prototypes, target, hashes, onProjectChange }: ClipShellProps) {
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
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const tRef = useRef(t);
  tRef.current = t;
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
  const session = useClip(target, file);
  const clip = session.clip;
  const clipRef = useRef(clip);
  clipRef.current = clip;
  /** 右栏数值输入中的临时预览（只改内存不写盘）；null = 显示会话里的真 clip / 工程。 */
  const [clipPreview, setClipPreview] = useState<ClipCore | null>(null);
  const [projectPreview, setProjectPreview] = useState<Project | null>(null);
  const projectPreviewVersion = useRef(0);
  const shownClip = clipPreview ?? clip;
  const shownProject = projectPreview ?? project;
  const previewProject = useCallback((next: Project | null): void => {
    projectPreviewVersion.current += 1;
    setProjectPreview(next);
  }, []);
  /** project.json 写盘串行队列 + 本地跟踪最新 hash（连续改两个数值时不拿旧 hash 撞 409）。 */
  const projectSaveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const projectHashRef = useRef(hashes['project.json']);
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
  useEffect(() => {
    if (clip === null || file === null) return;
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
  }, [clip, file]);

  const rafRef = useRef(0);
  useEffect(() => {
    if (!playing || clip === null) return;
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = (now - last) / 1000;
      last = now;
      setT((value) => {
        const next = value + dt;
        if (next >= duration) {
          setPlaying(false);
          return duration;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, clip, duration]);

  const togglePlay = useCallback((): void => {
    const current = clipRef.current;
    if (current === null) return;
    if (playingRef.current) {
      setPlaying(false);
      return;
    }
    if (tRef.current >= current.duration) setT(0);
    setPlaying(true);
  }, []);

  // Delete / Backspace：选中的关键帧 > 选中的镜头帧 > 选中的实例块；删帧后保留实例选择，再按一次才删实例。
  const deleteSelection = useCallback((): void => {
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
  }, [cameraSelected, selectedCameraKey, selectedId, selectedKey, session]);

  // 全局快捷键：空格（按住=抓手，未拖松手=播放/暂停）、Ctrl+Z、F、Ctrl+0、Delete/Backspace 删选中。焦点在按钮上也生效，只有输入框里让路。
  const liveRef = useRef({ selectedId, undo: session.undo, requestFocus, togglePlay, deleteSelection });
  liveRef.current = { selectedId, undo: session.undo, requestFocus, togglePlay, deleteSelection };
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
      if (isTypingTarget(event.target)) return;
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
      if (isTypingTarget(event.target)) return;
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
      setSelectedId(id);
      setSelectedKey(null);
      setCameraSelected(false);
      if (id !== null) setCameraPending(null);
      if (id !== null && fit) requestFocus('instance', id);
    },
    [requestFocus],
  );

  /** 选中镜头（点镜头轨 / 画布取景框 / 镜头面板）：与实例选中互斥。 */
  const selectCamera = useCallback((): void => {
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(true);
  }, []);

  const selectCameraKey = useCallback((key: number | null): void => {
    setSelectedCameraKey(key);
  }, []);

  const applyCameraPending = useCallback((next: CameraPending | null): void => {
    setCameraPending(next);
    if (next !== null) {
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

  /** 进入某一段的片段内轴（左栏点片段 / 主轴进入 / 新建片段）。 */
  const enterClip = useCallback(
    (nextFile: string): void => {
      if (nextFile !== file) {
        setFile(nextFile);
        setT(0);
      }
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(false);
      setSelectedCameraKey(null);
      setCameraPending(null);
      setAxis('clip');
      requestFocus('frame');
    },
    [file, requestFocus],
  );

  /** 在主轴里点一段 / 点 ⋈：切到这一段看属性，但不离开主轴。 */
  const pickClip = useCallback(
    (nextFile: string): void => {
      if (nextFile === file) return;
      setFile(nextFile);
      setT(0);
      setSelectedId(null);
      setSelectedKey(null);
      setCameraSelected(false);
      setSelectedCameraKey(null);
      setCameraPending(null);
    },
    [file],
  );

  const backToMain = useCallback((): void => {
    setAxis('main');
    setPlaying(false);
    setSelectedId(null);
    setSelectedKey(null);
    setCameraSelected(false);
    setSelectedCameraKey(null);
    setCameraPending(null);
  }, []);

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
      const posted = await commitProject(target, nextProject, hashes['project.json']);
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
  }, [target, project, hashes, onProjectChange]);

  /** 改工程级输出参数（画幅 / fps）：走 project.json 的写盘出口，写完把新 hash 交回壳里（下一次写的乐观锁）。 */
  const saveProject = useCallback(
    (next: Project): Promise<string> => {
      const previewVersion = projectPreviewVersion.current;
      const run = projectSaveQueue.current.then(async () => {
        if (target === null) throw new Error('没有连上 writer：先打开一个工程');
        const clearIfUnchanged = (): void => {
          if (projectPreviewVersion.current !== previewVersion) return;
          setProjectPreview(null);
        };
        try {
          const posted = await commitProject(target, next, projectHashRef.current);
          projectHashRef.current = posted.hash;
          onProjectChange(posted.project, posted.hash);
          clearIfUnchanged();
          return `已写入 project.json（${posted.ms} ms）`;
        } catch (error) {
          clearIfUnchanged();
          throw error;
        }
      });
      projectSaveQueue.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [target, onProjectChange],
  );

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

  // 实测控制面（dev only）：`window.CLIPLAB`。每次渲染重挂，闭包都拿当前会话与最新最写盘链。
  useClipLab({
    project,
    prototypes,
    file,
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
              <span>片段</span>
              <span className="clip-left-head-actions">
                <button type="button" className="clip-mini-btn" disabled={busy || target === null} onClick={() => void createClip()}>
                  ＋ 新建
                </button>
                <button type="button" className="clip-fold-btn" title="收起左栏" onClick={toggleLeft}>
                  ‹
                </button>
              </span>
            </div>
            {project.clips.length === 0 ? (
              <p className="clip-left-empty">这个工程还没有剪辑片段，点「新建」开一段。</p>
            ) : (
              <ul className="clip-clip-list">
                {project.clips.map((entry) => (
                  <li key={entry.file}>
                    <button
                      type="button"
                      className={entry.file === file && axis === 'clip' ? 'on' : ''}
                      onClick={() => enterClip(entry.file)}
                    >
                      {entry.clip}
                    </button>
                  </li>
                ))}
              </ul>
            )}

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
                          setT(instance.existence.at);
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
                  return (
                    <li key={proto.kind}>
                      <button
                        type="button"
                        className={empty === null ? undefined : 'clip-proto-empty'}
                        data-testid={`material-${proto.kind}`}
                        data-empty={empty === null ? '0' : '1'}
                        title={
                          empty === null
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
                disabled={clip === null}
                title="空格（点一下按钮后按空格也生效）"
                onClick={togglePlay}
              >
                {playing ? '暂停' : '播放'}
              </button>
              <span className="clip-toolbar-time">
                {shownClip === null ? '—' : `${t.toFixed(2)} / ${shownClip.duration.toFixed(2)}s`}
              </span>
              <span className="clip-toolbar-grow" />
              <button type="button" className="clip-btn clip-btn-ghost" onClick={session.undo} title="回到上一版（Ctrl+Z，writer 的 .bak）">
                撤销
              </button>
              <button type="button" className="clip-btn clip-btn-ghost" onClick={session.reload} title="重新读磁盘">
                重读
              </button>
              <span className="clip-toolbar-status">{session.status}</span>
              {rightOpen ? null : (
                <button type="button" className="clip-toolbar-fold" title="展开右栏（属性）" onClick={toggleRight}>
                  展开右栏
                </button>
              )}
            </div>
            {shownClip === null ? (
              <div className="clip-stage">
                <div className="clip-stage-empty">读取中…</div>
              </div>
            ) : (
              <ClipStage
                project={shownProject}
                prototypes={prototypes}
                target={target}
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
                onInteract={() => setPlaying(false)}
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
                  <ClipMainAxis project={shownProject} currentFile={file} meta={meta} onPick={pickClip} onEnter={enterClip} />
                ) : shownClip === null ? null : (
                  <ClipTimeline
                    clip={shownClip}
                    t={t}
                    selectedId={selectedId}
                    selectedKey={selectedKey}
                    playing={playing}
                    onSelect={(id) => selectInstance(id)}
                    onSelectKey={setSelectedKey}
                    onSeek={setT}
                    onPreview={session.preview}
                    onCommit={commitClip}
                    onBackToMain={backToMain}
                    cameraSelected={cameraSelected}
                    selectedCameraKey={selectedCameraKey}
                    cameraPendingT={cameraPendingHere?.t ?? null}
                    onSelectCamera={selectCamera}
                    onSelectCameraKey={selectCameraKey}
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
          />
        ) : cameraSelected ? (
          <CameraInspector
            clip={shownClip}
            project={shownProject}
            t={t}
            onSeek={setT}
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
          />
        ) : (
          <ClipInspector
            clip={shownClip}
            instance={selected}
            prototype={selectedPrototype}
            frameCenter={{ x: shownProject.output.w / 2, y: shownProject.output.h / 2 }}
            t={t}
            onSeek={setT}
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