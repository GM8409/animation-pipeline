// 剪辑画布：给定片段 + 播放头时刻，把那一刻在场的实例画出来（基础变换 × 骨姿态 × 渐变 alpha）。
//
// 视图模型（双模式）：
//   - 普通编辑视图：世界坐标原点 = 画幅左上角；`project.output` 是成片边界；会话视图 {scale, ox, oy}
//     只活在会话里（不落盘）：滚轮锚指针缩放、空格 / 中键 / 左键拖空白平移、双击空白 / Ctrl+0 适配画幅、
//     双击实例（左栏点实例 / F）= 适配实例；片段镜头存在时在画幅上叠一圈虚线取景框。
//   - 镜头固定视图（cameraFixed）：镜头取景框钉在画布正中（86% 边距）；世界按镜头取景映射，
//     拖动空白 / 滚轮 = 直接改当前时刻的镜头机位（没有镜头帧时改静态机位；有关键帧但这一刻没帧只留预览）。
//     播放或拖播放头时镜头框不动、世界跟着镜头动——摄像头（镜头）的移动变成画布的移动。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type {
  ClipCore,
  ClipInstance,
  CoreCard,
  CoreText,
  CoreTransform,
} from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { Raster } from '../../contract/types.ts';
import { world } from '../../contract/types.ts';
import { coreKeyTimes } from '../../contract/core-motion.ts';
import { cameraActive, cameraAt, cameraHasKeys, clampCameraZoom } from '../../runtime/camera.ts';
import type { CameraPose, CameraView } from '../../runtime/camera.ts';
import { cardBoxOf, cardRadiusOf } from '../../runtime/core-card.ts';
import { evaluateClipCore, evaluateCoreInstance } from '../../runtime/core-eval.ts';
import { drawFig, measureFig } from '../../runtime/interpreters/fig.ts';
import { layoutCoreText, textFontOf } from '../../runtime/text-box.ts';
import {
  patchCoreCard,
  patchCorePlacement,
  patchCorePose,
  setCoreCameraStatic,
  writeCoreCameraKey,
  writeCorePoseKey,
} from '../app/core-edit.ts';
import { poseAfterLocalDrag, solvePoseTo } from '../../runtime/pose.ts';
import { CanvasHost } from '../components/canvas/CanvasHost.tsx';
import type { WriterTarget } from '../store/dispatch.ts';
import { useProtoTextures } from './hooks/useProtoTextures.ts';
import {
  cameraHasKeyAt,
  cameraPendingAt,
  cameraPoseForDisplay,
  cameraScreenRect,
  clampCameraPose,
  fixedCameraView,
} from './clip-camera.ts';
import type { CameraPending } from './clip-camera.ts';
import { centerOf, emptyMaterialReason, roundT } from './clip-ops.ts';
import { drawSelectedBones, hitSelectedBone, ikChainForDrag } from './clip-bones.ts';
import type { SelectedBoneHit } from './clip-bones.ts';
import {
  drawOrigin,
  fitOf,
  fitToBox,
  toWorld,
  unprojectPoint,
  worldBoxOf,
  zoomAt,
} from './clip-scale.ts';
import type { Pose, ScreenPoint, View, WorldBox } from './clip-scale.ts';
import { applyTransformDrag, handlesOf, pickTransformHandle } from './clip-transform.ts';
import type { TransformKind } from './clip-transform.ts';
import { hasKeyframeAt, pendingAt } from './clip-pose.ts';
import type { PendingPose } from './clip-pose.ts';

/** 外部请求一次「适配」：frame = 适配画幅；instance = 适配某个实例的包围盒。`tick` 每次请求 +1。 */
export interface StageFocus {
  readonly kind: 'frame' | 'instance';
  readonly id?: string;
  readonly tick: number;
}

export interface ClipStageProps {
  readonly project: Project;
  readonly prototypes: readonly Prototype[];
  readonly target: WriterTarget | null;
  readonly clip: ClipCore;
  readonly t: number;
  readonly selectedId: string | null;
  readonly onSelect: (id: string | null) => void;
  /** 空格是否按住（按住时左键拖动 = 抓手平移）。 */
  readonly spaceHeld: boolean;
  /** 这一次空格按住真的用来拖过画布了（松手时就不当"播放/暂停 tap"）。 */
  readonly onSpacePan: () => void;
  readonly focus: StageFocus | null;
  /** 拖手柄变换中：只改内存（每帧调）。 */
  readonly onPreview: (next: ClipCore) => void;
  /** 松手：提交最后一版并写盘。 */
  readonly onCommit: (next: ClipCore, note: string) => void;
  /** 变换写在了已有键帧的这一帧：把它设为选中的关键帧。 */
  readonly onSelectKey: (t: number) => void;
  /** 播放头这一刻还没有关键帧时，拖拽只改这份未落帧预览（不写盘）。 */
  readonly pending: PendingPose | null;
  readonly onPending: (next: PendingPose | null) => void;
  /** 自动落帧（时间轴栏复选框）：勾选后当前时刻没帧的拖动 / 数值改动直接写关键帧，不再只留预览。 */
  readonly autoKey: boolean;
  /** 自动 IK（右栏骨姿态复选框）：拖骨链末端时沿单链自动解算；关闭后拖骨都只做 FK。 */
  readonly autoIk: boolean;
  /** 画布/右栏当前选中的骨 id；空 = 没选骨（整副骨架保持绿色）。 */
  readonly selectedBone?: string | null;
  readonly onSelectBone?: (bone: string | null) => void;
  /** 开始拖手柄（ Shell 用来暂停播放，避免边播边改关键帧）。 */
  readonly onInteract: () => void;
  /** 镜头是否被选中（右栏显示镜头面板；画布叠取景框）。 */
  readonly cameraSelected: boolean;
  /** 镜头固定：取景框钉在画布中央，拖画布 / 滚轮直接改镜头机位；播放时镜头动变成画布动。 */
  readonly cameraFixed: boolean;
  /** 镜头未落帧预览（当前播放头时刻，只在镜头有关键帧但这一刻没帧时产生）。 */
  readonly cameraPending: CameraPending | null;
  readonly onSelectCamera: () => void;
  readonly onSelectCameraKey: (t: number) => void;
  readonly onCameraPending: (next: CameraPending | null) => void;
}

interface ViewGesture {
  readonly kind: 'pan' | 'pick';
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly view0: View;
  readonly fromSpace: boolean;
  moved: boolean;
}

/** 直接拖选中实例（身 / 角手柄 / 旋转手柄）：编辑已有键帧，或只改未落帧预览。 */
interface PoseGesture {
  readonly kind: 'pose';
  readonly pointerId: number;
  readonly mode: TransformKind;
  readonly instanceId: string;
  readonly localT: number;
  readonly hasKey: boolean;
  /** 勾了自动落帧：即使当前时刻没帧 / 还没有任何关键帧，松手时也直接把这次变换写成关键帧。 */
  readonly autoKey: boolean;
  readonly staticPlacement: boolean;
  readonly bones: Readonly<Record<string, number>>;
  readonly baseClip: ClipCore;
  readonly start: CoreTransform;
  readonly center: ScreenPoint;
  readonly fromWorld: ScreenPoint;
  readonly startX: number;
  readonly startY: number;
  readonly view0: View;
  last: ClipCore | null;
  moved: boolean;
}

/** 画布上直接拖骨调姿态：FK 转单骨，或 IK 拖链尾整链解算；写盘语义与右栏数值改骨完全一致。 */
interface BoneGesture {
  readonly kind: 'bone';
  readonly pointerId: number;
  readonly instanceId: string;
  readonly localT: number;
  readonly hasKey: boolean;
  readonly autoKey: boolean;
  readonly staticPose: boolean;
  readonly baseClip: ClipCore;
  readonly proto: Prototype;
  readonly baseTransform: CoreTransform;
  readonly center: ScreenPoint;
  readonly mode: 'fk' | 'ik';
  readonly boneId: string;
  readonly chain: readonly string[];
  readonly startPose: Readonly<Record<string, number>>;
  /** FK 旋转支点（原型局部坐标 = 骨起点）与按下时的局部指针位置。 */
  readonly pivotLocal: ScreenPoint;
  readonly fromLocal: ScreenPoint;
  readonly p0: number;
  readonly priorPending: PendingPose | null;
  readonly pendingBase: CoreTransform;
  readonly startX: number;
  readonly startY: number;
  readonly view0: View;
  touchedPending: boolean;
  last: ClipCore | null;
  moved: boolean;
}

/** 卡片四角自由拉伸：静态实例会钉住对角保持不动；有关键帧的实例只改宽高（围绕中心）。 */
interface CardResizeGesture {
  readonly kind: 'card-resize';
  readonly pointerId: number;
  readonly instanceId: string;
  /** 0 左上、1 右上、2 右下、3 左下。 */
  readonly corner: number;
  readonly localT: number;
  readonly baseClip: ClipCore;
  readonly basePose: CoreTransform;
  readonly startCard: CoreCard;
  readonly staticPlacement: boolean;
  readonly fromLocal: ScreenPoint;
  readonly startX: number;
  readonly startY: number;
  readonly view0: View;
  last: ClipCore | null;
  moved: boolean;
}

/** 镜头拖动：固定视图里拖世界 = 反方向移动镜头；普通视图里拖镜头框 = 同方向移动镜头。 */
interface CameraGesture {
  readonly kind: 'camera';
  readonly pointerId: number;
  readonly mode: 'pan-fixed' | 'frame-move';
  readonly t: number;
  readonly baseClip: ClipCore;
  readonly startPose: CameraPose;
  readonly hasKeys: boolean;
  readonly hasKeyAtT: boolean;
  readonly autoKey: boolean;
  readonly priorPending: CameraPending | null;
  readonly startX: number;
  readonly startY: number;
  readonly view0: View;
  touchedPending: boolean;
  last: ClipCore | null;
  moved: boolean;
}

type Gesture = ViewGesture | PoseGesture | BoneGesture | CardResizeGesture | CameraGesture;

const POSE_NOTE: Record<TransformKind, string> = { move: '移动', scale: '缩放', rotate: '旋转' };
const MIN_CARD_DIM = 4;

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;

const turnVec = (x: number, y: number, rot: number): ScreenPoint => {
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};

const dashes = (
  raster: Raster,
  a: ScreenPoint,
  b: ScreenPoint,
  dash: number,
  gap: number,
  color = 'rgba(143,180,255,0.95)',
  lineWidth = 1.2,
): void => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(len > 0.01)) return;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  for (let d = 0; d < len; d += dash + gap) {
    const e = Math.min(d + dash, len);
    raster.path(`M${(a.x + ux * d).toFixed(2)} ${(a.y + uy * d).toFixed(2)} L${(a.x + ux * e).toFixed(2)} ${(a.y + uy * e).toFixed(2)}`, {
      stroke: color,
      lineWidth,
    });
  }
};

/** 圆角矩形 SVG path（卡片填充 / 描边共用；半径夹到短边一半）。 */
const roundRectPath = (x: number, y: number, w: number, h: number, radius: number): string => {
  const r = Math.min(Math.max(radius, 0), w / 2, h / 2);
  const x1 = x + w;
  const y1 = y + h;
  if (!(r > 0)) return `M${x} ${y} H${x1} V${y1} H${x} Z`;
  return [
    `M${x + r} ${y}`,
    `H${x1 - r}`,
    `A${r} ${r} 0 0 1 ${x1} ${y + r}`,
    `V${y1 - r}`,
    `A${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H${x + r}`,
    `A${r} ${r} 0 0 1 ${x} ${y1 - r}`,
    `V${y + r}`,
    `A${r} ${r} 0 0 1 ${x + r} ${y}`,
    'Z',
  ].join(' ');
};

/** 宿主 canvas 文字测量（命中 / 适配 / 手柄 / 画布绘制共用同一套宽度，保证排版与框高一致）。 */
let measureCtx: CanvasRenderingContext2D | null | undefined;
const measureWithCanvas = (line: string, font: string): number | null => {
  if (measureCtx === undefined) {
    measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (measureCtx === null) return null;
  measureCtx.font = font;
  return measureCtx.measureText(line).width;
};

const layoutOfText = (text: CoreText): ReturnType<typeof layoutCoreText> => {
  if (measureWithCanvas('', textFontOf(text)) === null) return layoutCoreText(text);
  return layoutCoreText(text, (line, size) => measureWithCanvas(line, textFontOf(text, size)) ?? 0);
};

const drawTextBox = (
  raster: Raster,
  text: CoreText,
  state: { readonly base: CoreTransform; readonly alpha: number },
  view: View,
  fx: number,
  fy: number,
): void => {
  if (state.alpha <= 0) return;
  const geo = layoutOfText(text);
  raster.save();
  raster.translate(fx + state.base.x * view.scale, fy + state.base.y * view.scale);
  if (state.base.scale !== 1) raster.scale(state.base.scale * view.scale);
  else if (view.scale !== 1) raster.scale(view.scale);
  if (state.base.rot !== 0) raster.rotate((state.base.rot * Math.PI) / 180);
  raster.alpha(state.alpha);
  const { box, layout, font } = geo;
  for (const line of layout.lines) {
    const x =
      text.align === 'left'
        ? box.x + line.x
        : text.align === 'right'
          ? box.x + line.x + line.width
          : box.x + line.x + line.width / 2;
    raster.text(line.text, x, box.y + line.y + layout.lineHeight / 2, {
      align: text.align,
      font,
      color: text.color,
    });
  }
  raster.restore();
};

const drawCard = (
  raster: Raster,
  card: CoreCard,
  state: { readonly base: CoreTransform; readonly alpha: number },
  view: View,
  fx: number,
  fy: number,
): void => {
  if (state.alpha <= 0) return;
  const box = cardBoxOf(card);
  const r = cardRadiusOf(card);
  raster.save();
  raster.translate(fx + state.base.x * view.scale, fy + state.base.y * view.scale);
  if (state.base.scale !== 1) raster.scale(state.base.scale * view.scale);
  else if (view.scale !== 1) raster.scale(view.scale);
  if (state.base.rot !== 0) raster.rotate((state.base.rot * Math.PI) / 180);
  raster.alpha(state.alpha);
  raster.path(roundRectPath(box.x, box.y, box.w, box.h, r), {
    fill: card.fill,
    ...(card.borderWidth > 0 ? { stroke: card.borderColor, lineWidth: card.borderWidth } : {}),
  });
  raster.restore();
};

interface LocalGeometry {
  readonly box: WorldBox;
  readonly center: ScreenPoint;
}

/** 素材丢失 / 空素材的占位框世界尺寸：没几何可量时用它兜底，保证画布上看得到、点得中、删得掉。 */
const PLACEHOLDER_W = 360;
const PLACEHOLDER_H = 220;

/** 在实例位置画一个带原因的占位框（素材丢失 = 暗红，空素材 = 暗金）。 */
const drawMaterialPlaceholder = (
  raster: Raster,
  state: { readonly base: CoreTransform; readonly alpha: number },
  view: View,
  fx: number,
  fy: number,
  label: string,
  protoKind: string,
  kind: 'missing' | 'empty',
): void => {
  if (state.alpha <= 0) return;
  const fill = kind === 'missing' ? '#2a1c1c' : '#2a2418';
  const stroke = kind === 'missing' ? '#c07a73' : '#b18b4b';
  const main = kind === 'missing' ? '#f0b8b4' : '#f0d09a';
  const sub = kind === 'missing' ? '#c7908b' : '#c4a875';
  raster.save();
  raster.translate(fx + state.base.x * view.scale, fy + state.base.y * view.scale);
  raster.scale(state.base.scale * view.scale);
  if (state.base.rot !== 0) raster.rotate((state.base.rot * Math.PI) / 180);
  raster.alpha(state.alpha);
  raster.path(roundRectPath(-PLACEHOLDER_W / 2, -PLACEHOLDER_H / 2, PLACEHOLDER_W, PLACEHOLDER_H, 18), {
    fill,
    stroke,
    lineWidthPx: 1.5,
  });
  raster.text(label, 0, -14, {
    align: 'center',
    font: '700 28px ui-sans-serif, system-ui, sans-serif',
    color: main,
  });
  raster.text(`原型：${protoKind}`, 0, 20, {
    align: 'center',
    font: '500 17px ui-sans-serif, system-ui, sans-serif',
    color: sub,
  });
  raster.restore();
};

export function ClipStage({
  project,
  prototypes,
  target,
  clip,
  t,
  selectedId,
  onSelect,
  spaceHeld,
  onSpacePan,
  focus,
  onPreview,
  onCommit,
  onSelectKey,
  pending,
  onPending,
  autoKey,
  autoIk,
  selectedBone = null,
  onSelectBone,
  onInteract,
  cameraSelected,
  cameraFixed,
  cameraPending,
  onSelectCamera,
  onSelectCameraKey,
  onCameraPending,
}: ClipStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** null = 自动适配画幅（跟着画布/画幅变）；非 null = 用户手动缩放平移或适配过实例（普通视图）。 */
  const [viewState, setViewState] = useState<View | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [panning, setPanning] = useState(false);
  const [cursor, setCursor] = useState('');

  useEffect(() => {
    const element = hostRef.current;
    if (element === null) return;
    const measure = (): void => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const byKind = useMemo(() => new Map(prototypes.map((proto) => [proto.kind, proto] as const)), [prototypes]);
  const textures = useProtoTextures(prototypes, target);
  const instanceById = useMemo(() => new Map(clip.instances.map((instance) => [instance.id, instance] as const)), [clip]);
  const states = useMemo(() => {
    const evaluated = evaluateClipCore(clip, t);
    if (pending === null) return evaluated;
    const instance = clip.instances.find((item) => item.id === pending.instanceId);
    if (instance === undefined) return evaluated;
    // 和右栏 / pendingBaseEdit 同一套局部时间口径：先夹紧再按 3 位小数取整，
    // 否则播放头在像素刻度上略偏一点，右边已显示未落帧预览而画布匹配不上。
    const localT = roundT(Math.min(Math.max(t - instance.existence.at, 0), instance.existence.dur));
    if (Math.abs(localT - pending.localT) > 1e-6) return evaluated;
    return evaluated.map((state) => {
      if (state.id !== pending.instanceId) return state;
      const bones = Object.keys(pending.bones);
      const pose = bones.length > 0 ? { ...state.pose, ...pending.bones } : state.pose;
      return { ...state, base: pending.base, pose };
    });
  }, [clip, t, pending]);

  const frameView = useMemo(
    () => fitOf(size.w, size.h, project.output.w, project.output.h),
    [size.w, size.h, project.output.w, project.output.h],
  );

  // 镜头显示值（未落帧预览优先）与世界取景矩形。
  const cameraDisplay = cameraPoseForDisplay(clip, project, t, cameraPending);
  const cameraWorld: CameraView = cameraAt(clip, project, t, cameraDisplay.pose);
  const fixedData = cameraFixed ? fixedCameraView(cameraWorld, size.w, size.h) : null;
  const view = fixedData !== null ? fixedData.view : (viewState ?? frameView);
  const viewRef = useRef(view);
  viewRef.current = view;
  const frameRef = useRef(frameView);
  frameRef.current = frameView;
  const selected = states.find((state) => state.id === selectedId);

  const placeholderGeometry = (): LocalGeometry => ({
    box: { x: -PLACEHOLDER_W / 2, y: -PLACEHOLDER_H / 2, w: PLACEHOLDER_W, h: PLACEHOLDER_H },
    center: { x: 0, y: 0 },
  });

  /** 实例自身局部包围盒 + 旋转中心（文字框 / 卡片中心 = 0；普通原型 = 静息包围盒中心；素材丢失 / 空素材用占位框兜底）。 */
  const geometryOf = (instance: ClipInstance): LocalGeometry | null => {
    if (instance.card !== undefined) return { box: cardBoxOf(instance.card), center: { x: 0, y: 0 } };
    if (instance.text !== undefined) return { box: layoutOfText(instance.text).box, center: { x: 0, y: 0 } };
    const proto = byKind.get(instance.proto);
    if (proto === undefined) return placeholderGeometry();
    if (proto.engine !== 'fig') return null;
    if (emptyMaterialReason(proto) !== null) return placeholderGeometry();
    return { box: measureFig(proto, {}), center: centerOf(proto) };
  };

  // 换片段 / 换工程：普通视图回到适配画幅。
  useEffect(() => {
    setViewState(null);
  }, [clip.id, project.id]);

  // 外部 focus 请求（左栏点实例 / F / Ctrl+0）。
  const lastFocusRef = useRef(0);
  useEffect(() => {
    if (focus === null || focus.tick === lastFocusRef.current) return;
    if (!(size.w > 0) || !(size.h > 0)) return;
    lastFocusRef.current = focus.tick;
    if (focus.kind === 'frame' || focus.id === undefined) {
      setViewState(null);
      return;
    }
    const instance = clip.instances.find((item) => item.id === focus.id);
    if (instance === undefined) return;
    const state = evaluateCoreInstance(instance, t);
    const base: Pose = state?.base ?? instance.placement;
    const geo = geometryOf(instance);
    if (geo === null) return;
    const box = worldBoxOf(geo.box, base, geo.center);
    const pad = Math.min(56, Math.min(size.w, size.h) * 0.18);
    setViewState(fitToBox(box, size.w, size.h, pad));
  }, [focus, size.w, size.h, clip, t, byKind]);

  /** 镜头机位落盘：没有镜头帧改静态机位；有镜头帧改这一刻的帧；勾了自动落帧则直接在当前时刻写帧。 */
  const commitCameraPose = (pose: CameraPose, note: string): void => {
    const next = clampCameraPose(pose);
    if (autoKey) {
      const keyT = roundT(Math.min(Math.max(t, 0), clip.duration));
      onCommit(writeCoreCameraKey(clip, keyT, next), note);
      onSelectCameraKey(keyT);
      return;
    }
    if (!cameraHasKeys(clip)) {
      onCommit(setCoreCameraStatic(clip, next), note);
      return;
    }
    if (cameraHasKeyAt(clip, t)) {
      onCommit(writeCoreCameraKey(clip, t, next), note);
      onSelectCameraKey(t);
      return;
    }
    onCameraPending({ t, ...next });
  };

  // 滚轮：普通视图锚指针缩放编辑器视图；镜头固定视图锚指针缩放镜头机位。
  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event: WheelEvent) => {
    const element = hostRef.current;
    if (element === null) return;
    const rect = element.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const factor = Math.exp(-event.deltaY * 0.0015);
    if (!cameraFixed || fixedData === null) {
      setViewState((current) => zoomAt(current ?? frameRef.current, sx, sy, factor));
      return;
    }
    const pose = cameraPoseForDisplay(clip, project, t, cameraPending).pose;
    const nextZoom = clampCameraZoom(pose.zoom * factor);
    // 固定取景框中心 = 屏幕中心；保持指针下的世界点不动来换算新机位中心。
    const centerX = fixedData.frame.x + fixedData.frame.w / 2;
    const centerY = fixedData.frame.y + fixedData.frame.h / 2;
    const worldUnderPointer = toWorld({ x: sx, y: sy }, viewRef.current);
    const newScale = (fixedData.frame.w * nextZoom) / project.output.w;
    const cx = worldUnderPointer.x - (sx - centerX) / newScale;
    const cy = worldUnderPointer.y - (sy - centerY) / newScale;
    onInteract();
    onSelectCamera();
    commitCameraPose({ cx, cy, zoom: nextZoom }, '调整镜头缩放');
  };

  useEffect(() => {
    const element = hostRef.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      wheelRef.current(event);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const pointOf = (event: { clientX: number; clientY: number }): ScreenPoint => {
    const rect = hostRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  /** 点中哪个在场实例（从最前层往回找）；没中点返回 null。 */
  const hitAt = (point: ScreenPoint): string | null => {
    for (let i = states.length - 1; i >= 0; i -= 1) {
      const state = states[i];
      if (state === undefined) continue;
      const instance = instanceById.get(state.id);
      if (instance === undefined) continue;
      const geo = geometryOf(instance);
      if (geo === null) continue;
      const local = unprojectPoint(point, state.base, geo.center, viewRef.current);
      if (local.x >= geo.box.x && local.x <= geo.box.x + geo.box.w && local.y >= geo.box.y && local.y <= geo.box.y + geo.box.h) {
        return state.id;
      }
    }
    return null;
  };

  const focusInstance = (id: string): void => {
    const instance = clip.instances.find((item) => item.id === id);
    if (instance === undefined) return;
    if (!(size.w > 0) || !(size.h > 0)) return;
    const state = evaluateCoreInstance(instance, t);
    const base = state?.base ?? instance.placement;
    const geo = geometryOf(instance);
    if (geo === null) return;
    const box = worldBoxOf(geo.box, base, geo.center);
    const pad = Math.min(56, Math.min(size.w, size.h) * 0.18);
    setViewState(fitToBox(box, size.w, size.h, pad));
  };

  /** 当前选中的实例在画布上的手柄几何；选中的不在场 / 不是可画素材返回 null。 */
  const selectedHandleGeometry = () => {
    if (selected === undefined || selectedId === null) return null;
    const instance = instanceById.get(selected.id);
    if (instance === undefined) return null;
    const geo = geometryOf(instance);
    if (geo === null) return null;
    return handlesOf(geo.box, selected.base, geo.center, viewRef.current);
  };

  const selectedBoneProto = (): Prototype | undefined => {
    if (selected === undefined || selectedId === null) return undefined;
    const instance = instanceById.get(selected.id);
    if (instance === undefined) return undefined;
    const proto = byKind.get(instance.proto);
    return proto !== undefined && proto.engine === 'fig' ? proto : undefined;
  };

  /** 指针是否落在选中实例的骨架上（只对选中的带骨 fig 实例生效；非选中不显示也不可拖）。 */
  const hitBoneAt = (point: ScreenPoint): { readonly proto: Prototype; readonly hit: SelectedBoneHit } | null => {
    if (selected === undefined) return null;
    const proto = selectedBoneProto();
    if (proto === undefined) return null;
    const hit = hitSelectedBone(proto, selected, point, viewRef.current);
    return hit === null ? null : { proto, hit };
  };

  /** 指针是否落在镜头取景框上（选中镜头时框内也能拖；没选中时只有边框 8px 热区）。 */
  const hitCameraFrame = (point: ScreenPoint): boolean => {
    if (cameraFixed) return false;
    if (!cameraActive(clip, project) && !cameraSelected && cameraPending === null) return false;
    const r = cameraScreenRect(cameraWorld, viewRef.current);
    const pad = 8;
    const inOuter = point.x >= r.x - pad && point.x <= r.x + r.w + pad && point.y >= r.y - pad && point.y <= r.y + r.h + pad;
    if (!inOuter) return false;
    const inInner = point.x >= r.x + pad && point.x <= r.x + r.w - pad && point.y >= r.y + pad && point.y <= r.y + r.h - pad;
    if (inInner) return cameraSelected;
    return true;
  };

  const beginCamera = (
    event: ReactPointerEvent<HTMLDivElement>,
    point: ScreenPoint,
    mode: CameraGesture['mode'],
  ): boolean => {
    onInteract();
    const display = cameraPoseForDisplay(clip, project, t, cameraPending);
    const hasKeys = cameraHasKeys(clip);
    const hasKeyAtT = hasKeys && cameraHasKeyAt(clip, t);
    gestureRef.current = {
      kind: 'camera',
      pointerId: event.pointerId,
      mode,
      t: roundT(t),
      baseClip: clip,
      startPose: display.pose,
      hasKeys,
      hasKeyAtT,
      autoKey,
      priorPending: cameraPending,
      startX: point.x,
      startY: point.y,
      view0: viewRef.current,
      touchedPending: false,
      last: null,
      moved: false,
    };
    setCursor('grabbing');
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  };

  /** 按下手柄 / 选中实例身体：开始一次直接变换（编辑已有键帧，或改未落帧预览）。 */
  const beginPose = (
    event: ReactPointerEvent<HTMLDivElement>,
    point: ScreenPoint,
    mode: TransformKind,
  ): boolean => {
    if (selected === undefined || selectedId === null) return false;
    const instance = clip.instances.find((item) => item.id === selectedId);
    if (instance === undefined) return false;
    const view0 = viewRef.current;
    const localT = roundT(Math.min(Math.max(t - instance.existence.at, 0), instance.existence.dur));
    const hasKey = hasKeyframeAt(instance, localT);
    const pendingHere = pendingAt(pending, instance.id, localT);
    const staticPlacement = !autoKey && coreKeyTimes(instance).length === 0 && pendingHere === null;
    onInteract();
    gestureRef.current = {
      kind: 'pose',
      pointerId: event.pointerId,
      mode,
      instanceId: instance.id,
      localT,
      hasKey,
      autoKey,
      staticPlacement,
      bones: pendingHere?.bones ?? {},
      baseClip: clip,
      start: selected.base,
      center: { x: selected.base.x, y: selected.base.y },
      fromWorld: toWorld(point, view0),
      startX: point.x,
      startY: point.y,
      view0,
      last: null,
      moved: false,
    };
    if (mode !== 'scale') setCursor('grabbing');
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  };

  /** 按下选中实例的骨架：FK 转单骨，或 IK 拖链尾解算；语义与右栏骨角度数值修改一致。 */
  const beginBoneDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    point: ScreenPoint,
    proto: Prototype,
    hit: SelectedBoneHit,
  ): boolean => {
    if (selected === undefined || selectedId === null) return false;
    const instance = instanceById.get(selected.id);
    if (instance === undefined) return false;
    const view0 = viewRef.current;
    const localT = roundT(Math.min(Math.max(t - instance.existence.at, 0), instance.existence.dur));
    const hasKey = hasKeyframeAt(instance, localT);
    const pendingHere = pendingAt(pending, instance.id, localT);
    // 与右栏一致：勾了自动落帧优先；没任何关键帧时改静态骨姿态；有帧改这一帧；有关键帧但这刻没帧只留预览。
    const staticPose = !autoKey && coreKeyTimes(instance).length === 0 && pendingHere === null;
    const center = centerOf(proto);
    const startPose: Record<string, number> = { ...selected.pose };
    const chain = autoIk ? ikChainForDrag(proto, hit.bone, hit.kind === 'joint') : [];
    const mode: BoneGesture['mode'] = hit.kind === 'joint' && chain.length >= 2 ? 'ik' : 'fk';
    // FK 角度在原型局部坐标里量：支点是骨起点，指针先经 base/view 反算回原型局部，
    // 实例旋转 / 缩放 / 画布视图都不会把拖拽方向带偏。
    const pivotLocal = unprojectPoint(hit.pivot, selected.base, center, view0);
    const fromLocal = unprojectPoint(point, selected.base, center, view0);
    onSelectBone?.(hit.bone);
    onInteract();
    gestureRef.current = {
      kind: 'bone',
      pointerId: event.pointerId,
      instanceId: instance.id,
      localT,
      hasKey,
      autoKey,
      staticPose,
      baseClip: clip,
      proto,
      baseTransform: selected.base,
      center,
      mode,
      boneId: hit.bone,
      chain,
      startPose,
      pivotLocal,
      fromLocal,
      p0: startPose[hit.bone] ?? 0,
      priorPending: pendingHere,
      pendingBase: pendingHere?.base ?? selected.base,
      startX: point.x,
      startY: point.y,
      view0,
      touchedPending: false,
      last: null,
      moved: false,
    };
    setCursor('grabbing');
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  };

  /** 按下卡片四角：开始自由 XY 拉伸（不是等比缩放）。 */
  const beginCardResize = (
    event: ReactPointerEvent<HTMLDivElement>,
    point: ScreenPoint,
    corner: number,
  ): boolean => {
    if (selected === undefined || selectedId === null) return false;
    const instance = clip.instances.find((item) => item.id === selectedId);
    if (instance === undefined || instance.card === undefined) return false;
    const view0 = viewRef.current;
    const localT = roundT(Math.min(Math.max(t - instance.existence.at, 0), instance.existence.dur));
    const pendingHere = pendingAt(pending, instance.id, localT);
    const staticPlacement = coreKeyTimes(instance).length === 0 && pendingHere === null;
    onInteract();
    gestureRef.current = {
      kind: 'card-resize',
      pointerId: event.pointerId,
      instanceId: instance.id,
      corner,
      localT,
      baseClip: clip,
      basePose: selected.base,
      startCard: instance.card,
      staticPlacement,
      fromLocal: unprojectPoint(point, selected.base, { x: 0, y: 0 }, view0),
      startX: point.x,
      startY: point.y,
      view0,
      last: null,
      moved: false,
    };
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 && event.button !== 1) return;
    const start = pointOf(event);
    if (event.button === 1 || (event.button === 0 && spaceHeld)) {
      if (cameraFixed) {
        onSelectCamera();
        onSpacePan();
        beginCamera(event, start, 'pan-fixed');
        return;
      }
      event.preventDefault();
      gestureRef.current = {
        kind: 'pan',
        pointerId: event.pointerId,
        startX: start.x,
        startY: start.y,
        view0: view,
        fromSpace: event.button === 0 && spaceHeld,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    // 选中实例的骨架最优先：小实例的骨常与选中手柄重叠，骨/关节命中要能直接拖（FK / IK），不被手柄抢走。
    if (event.button === 0 && selected !== undefined) {
      const boneHit = hitBoneAt(start);
      if (boneHit !== null && beginBoneDrag(event, start, boneHit.proto, boneHit.hit)) return;
    }
    // 没点到骨：任何其它画布操作（手柄 / 实例身 / 空白 / 镜头框）都取消骨选中高亮。
    if (selectedBone !== null) onSelectBone?.(null);
    // 手柄：文字 / 普通原型四角 = 绕中心等比缩放；卡片四角 = 自由 XY 拉伸；顶上圆点 = 旋转。
    if (event.button === 0 && selected !== undefined) {
      const instance = selectedId === null ? undefined : instanceById.get(selectedId);
      const geometry = selectedHandleGeometry();
      const handle = geometry === null ? null : pickTransformHandle(start, geometry);
      if (handle !== null) {
        if (handle.kind === 'scale' && handle.corner !== undefined && instance?.card !== undefined) {
          if (beginCardResize(event, start, handle.corner)) return;
        }
        if (beginPose(event, start, handle.kind)) return;
      }
    }
    const hit = hitAt(start);
    if (hit !== null) {
      if (event.button === 0 && hit === selectedId && selected !== undefined) {
        if (beginPose(event, start, 'move')) return;
      }
      onSelect(hit);
      return;
    }
    // 镜头固定视图：点空白 / 镜头框内 = 拖动画布改镜头（镜头的动变成画布的动）。
    if (event.button === 0 && cameraFixed) {
      onSelectCamera();
      beginCamera(event, start, 'pan-fixed');
      return;
    }
    // 普通视图：点镜头框边 / 已选中镜头时点框内 = 选中并拖镜头框。
    if (event.button === 0 && hitCameraFrame(start)) {
      onSelectCamera();
      beginCamera(event, start, 'frame-move');
      return;
    }
    gestureRef.current = {
      kind: 'pick',
      pointerId: event.pointerId,
      startX: start.x,
      startY: start.y,
      view0: view,
      fromSpace: false,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const gesture = gestureRef.current;
    if (gesture === null) {
      if (spaceHeld) {
        setCursor((prev) => (prev === '' ? prev : ''));
        return;
      }
      const p = pointOf(event);
      const geometry = selected !== undefined ? selectedHandleGeometry() : null;
      const handle = geometry === null ? null : pickTransformHandle(p, geometry);
      const boneHit = selected !== undefined ? hitBoneAt(p) : null;
      let next = '';
      if (boneHit !== null) next = 'grab';
      else if (handle !== null) {
        if (handle.kind === 'rotate') next = 'grab';
        else next = handle.corner === 0 || handle.corner === 2 ? 'nwse-resize' : 'nesw-resize';
      } else if (selectedId !== null && hitAt(p) === selectedId) {
        next = 'move';
      } else if (cameraFixed) {
        next = 'grab';
      } else if (hitCameraFrame(p)) {
        next = 'move';
      }
      setCursor((prev) => (prev === next ? prev : next));
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;
    const now = pointOf(event);
    if (gesture.kind === 'bone') {
      if (!gesture.moved) {
        if (Math.hypot(now.x - gesture.startX, now.y - gesture.startY) < 2) return;
        gesture.moved = true;
      }
      try {
        const localNow = unprojectPoint(now, gesture.baseTransform, gesture.center, gesture.view0);
        let bonesPatch: Record<string, number>;
        if (gesture.mode === 'ik') {
          const solved = solvePoseTo(gesture.proto, gesture.startPose, gesture.chain, localNow);
          bonesPatch = {};
          for (const bone of gesture.chain) bonesPatch[bone] = solved[bone] ?? 0;
        } else {
          bonesPatch = {
            [gesture.boneId]: poseAfterLocalDrag(gesture.p0, gesture.pivotLocal, gesture.fromLocal, localNow),
          };
        }
        if (gesture.autoKey) {
          const next = writeCorePoseKey(gesture.baseClip, gesture.instanceId, gesture.localT, { bones: bonesPatch });
          gesture.last = next;
          onPreview(next);
        } else if (gesture.staticPose) {
          const next = patchCorePose(gesture.baseClip, gesture.instanceId, bonesPatch);
          gesture.last = next;
          onPreview(next);
        } else if (gesture.hasKey) {
          const next = writeCorePoseKey(gesture.baseClip, gesture.instanceId, gesture.localT, { bones: bonesPatch });
          gesture.last = next;
          onPreview(next);
        } else {
          gesture.touchedPending = true;
          const bones = { ...(gesture.priorPending?.bones ?? {}), ...bonesPatch };
          onPending({
            instanceId: gesture.instanceId,
            localT: gesture.localT,
            base: gesture.pendingBase,
            bones,
          });
        }
      } catch {
        /* 非法骨值忽略这一帧，保持上一合法态 */
      }
      return;
    }
    if (gesture.kind === 'pose') {
      if (!gesture.moved) {
        if (Math.hypot(now.x - gesture.startX, now.y - gesture.startY) < 2) return;
        gesture.moved = true;
      }
      const to = toWorld(now, gesture.view0);
      const patch = applyTransformDrag(gesture.start, gesture.mode, {
        center: gesture.center,
        from: gesture.fromWorld,
        to,
        axisLock: event.shiftKey,
        snap: event.shiftKey,
      });
      try {
        if (gesture.staticPlacement) {
          const next = patchCorePlacement(gesture.baseClip, gesture.instanceId, { ...gesture.start, ...patch });
          gesture.last = next;
          onPreview(next);
        } else if (gesture.hasKey) {
          const next = writeCorePoseKey(gesture.baseClip, gesture.instanceId, gesture.localT, { base: patch });
          gesture.last = next;
          onPreview(next);
        } else if (gesture.autoKey) {
          const next = writeCorePoseKey(gesture.baseClip, gesture.instanceId, gesture.localT, {
            base: { ...gesture.start, ...patch },
          });
          gesture.last = next;
          onPreview(next);
        } else {
          onPending({
            instanceId: gesture.instanceId,
            localT: gesture.localT,
            base: { ...gesture.start, ...patch },
            bones: gesture.bones,
          });
        }
      } catch {
        /* 某一帧算出来不合法：忽略这一帧，画布保持上一个合法态 */
      }
      return;
    }
    if (gesture.kind === 'card-resize') {
      if (!gesture.moved) {
        if (Math.hypot(now.x - gesture.startX, now.y - gesture.startY) < 2) return;
        gesture.moved = true;
      }
      const localNow = unprojectPoint(now, gesture.basePose, { x: 0, y: 0 }, gesture.view0);
      const signs: readonly (readonly [number, number])[] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      const [sx, sy] = signs[gesture.corner] ?? [1, 1];
      try {
        let next: ClipCore;
        if (gesture.staticPlacement) {
          const w0 = gesture.startCard.width;
          const h0 = gesture.startCard.height;
          const ox = -sx * (w0 / 2);
          const oy = -sy * (h0 / 2);
          const width = Math.max(MIN_CARD_DIM, round1((localNow.x - ox) * sx));
          const height = Math.max(MIN_CARD_DIM, round1((localNow.y - oy) * sy));
          const edgeX = ox + sx * width;
          const edgeY = oy + sy * height;
          const centerLocalX = (ox + edgeX) / 2;
          const centerLocalY = (oy + edgeY) / 2;
          const delta = turnVec(
            centerLocalX * gesture.basePose.scale,
            centerLocalY * gesture.basePose.scale,
            gesture.basePose.rot,
          );
          const sized = patchCoreCard(gesture.baseClip, gesture.instanceId, { width, height });
          next = patchCorePlacement(sized, gesture.instanceId, {
            x: round2(gesture.basePose.x + delta.x),
            y: round2(gesture.basePose.y + delta.y),
          });
        } else {
          const width = Math.max(MIN_CARD_DIM, round1(gesture.startCard.width + sx * (localNow.x - gesture.fromLocal.x)));
          const height = Math.max(MIN_CARD_DIM, round1(gesture.startCard.height + sy * (localNow.y - gesture.fromLocal.y)));
          next = patchCoreCard(gesture.baseClip, gesture.instanceId, { width, height });
        }
        gesture.last = next;
        onPreview(next);
      } catch {
        /* 非法尺寸（越界 / 非有限数）：保持上一合法预览 */
      }
      return;
    }
    if (gesture.kind === 'camera') {
      if (!gesture.moved) {
        if (Math.hypot(now.x - gesture.startX, now.y - gesture.startY) < 2) return;
        gesture.moved = true;
        setPanning(true);
      }
      const dir = gesture.mode === 'pan-fixed' ? -1 : 1;
      const dx = (now.x - gesture.startX) / gesture.view0.scale;
      const dy = (now.y - gesture.startY) / gesture.view0.scale;
      const pose = clampCameraPose({
        cx: gesture.startPose.cx + dir * dx,
        cy: gesture.startPose.cy + dir * dy,
        zoom: gesture.startPose.zoom,
      });
      try {
        if (!gesture.hasKeys && !gesture.autoKey) {
          const next = setCoreCameraStatic(gesture.baseClip, pose);
          gesture.last = next;
          onPreview(next);
        } else if (gesture.hasKeyAtT) {
          const next = writeCoreCameraKey(gesture.baseClip, gesture.t, pose);
          gesture.last = next;
          onPreview(next);
        } else if (gesture.autoKey) {
          const next = writeCoreCameraKey(gesture.baseClip, gesture.t, pose);
          gesture.last = next;
          onPreview(next);
        } else {
          gesture.touchedPending = true;
          onCameraPending({ t: gesture.t, ...pose });
        }
      } catch {
        /* 非法机位忽略这一帧 */
      }
      return;
    }
    const dx = now.x - gesture.startX;
    const dy = now.y - gesture.startY;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      gesture.moved = true;
      if (gesture.fromSpace) onSpacePan();
      setPanning(true);
    }
    setViewState({ scale: gesture.view0.scale, ox: gesture.view0.ox + dx, oy: gesture.view0.oy + dy });
  };

  const endGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setPanning(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* 指针已经丢了 */
    }
    if (gesture.kind === 'bone') {
      setCursor('');
      if (cancelled) {
        if (gesture.last !== null) onPreview(gesture.baseClip);
        else if (gesture.touchedPending) onPending(gesture.priorPending);
        return;
      }
      if (!gesture.moved) {
        if (gesture.touchedPending) onPending(gesture.priorPending);
        return;
      }
      const what =
        gesture.mode === 'ik'
          ? `IK ${gesture.chain.join(' → ')}`
          : `转骨 ${gesture.instanceId} ${gesture.boneId}`;
      if (gesture.staticPose && gesture.last !== null) {
        onCommit(gesture.last, gesture.mode === 'ik' ? `IK ${gesture.instanceId} ${gesture.chain.join(' → ')}` : what);
      } else if ((gesture.hasKey || gesture.autoKey) && gesture.last !== null) {
        onCommit(gesture.last, gesture.hasKey ? `在 ${gesture.localT}s ${what}` : `在 ${gesture.localT}s ${what}（自动落帧）`);
        onSelectKey(gesture.localT);
      }
      return;
    }
    if (gesture.kind === 'pose') {
      setCursor('');
      if (cancelled) {
        if (gesture.last !== null) onPreview(gesture.baseClip);
        return;
      }
      if (gesture.staticPlacement) {
        if (gesture.last !== null) onCommit(gesture.last, `${POSE_NOTE[gesture.mode]} ${gesture.instanceId}（改基础姿态）`);
      } else if ((gesture.hasKey || gesture.autoKey) && gesture.last !== null) {
        onCommit(
          gesture.last,
          gesture.hasKey
            ? `在 ${gesture.localT}s ${POSE_NOTE[gesture.mode]} ${gesture.instanceId}`
            : `在 ${gesture.localT}s ${POSE_NOTE[gesture.mode]} ${gesture.instanceId}（自动落帧）`,
        );
        onSelectKey(gesture.localT);
      }
      return;
    }
    if (gesture.kind === 'card-resize') {
      setCursor('');
      if (cancelled) {
        if (gesture.last !== null) onPreview(gesture.baseClip);
        return;
      }
      if (gesture.moved && gesture.last !== null) {
        const card = gesture.last.instances.find((item) => item.id === gesture.instanceId)?.card;
        const sizeNote = card === undefined ? '' : ` → ${Math.round(card.width)}×${Math.round(card.height)}`;
        onCommit(gesture.last, `拉伸卡片 ${gesture.instanceId}${sizeNote}`);
      }
      return;
    }
    if (gesture.kind === 'camera') {
      setCursor('');
      if (cancelled) {
        if (gesture.last !== null) onPreview(gesture.baseClip);
        if (gesture.touchedPending) onCameraPending(gesture.priorPending);
        return;
      }
      if (!gesture.moved) {
        if (gesture.touchedPending) onCameraPending(gesture.priorPending);
        return;
      }
      if (!gesture.hasKeys && !gesture.autoKey) {
        if (gesture.last !== null) onCommit(gesture.last, '移动镜头（静态机位）');
      } else if ((gesture.hasKeyAtT || gesture.autoKey) && gesture.last !== null) {
        onCommit(
          gesture.last,
          gesture.hasKeyAtT
            ? `在 ${gesture.t.toFixed(2)}s 移动镜头`
            : `在 ${gesture.t.toFixed(2)}s 移动镜头（自动落帧）`,
        );
        onSelectCameraKey(gesture.t);
      }
      return;
    }
    if (!cancelled && gesture.kind === 'pick' && !gesture.moved) onSelect(null);
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const hit = hitAt(pointOf(event));
    if (hit !== null) {
      onSelect(hit);
      focusInstance(hit);
    } else if (!cameraFixed) {
      setViewState(null);
    }
  };

  const zoomBy = (factor: number): void => {
    if (cameraFixed && fixedData !== null) {
      const pose = cameraPoseForDisplay(clip, project, t, cameraPending).pose;
      commitCameraPose({ cx: pose.cx, cy: pose.cy, zoom: pose.zoom * factor }, '调整镜头缩放');
      return;
    }
    setViewState((current) => zoomAt(current ?? frameView, size.w / 2, size.h / 2, factor));
  };

  // 每次渲染都重画一帧：token 跟着渲染走，CanvasHost 的 effect 就会重跑。
  const tickRef = useRef(0);
  tickRef.current += 1;

  const paint = (raster: Raster): void => {
    const { w: W, h: H } = size;
    const outW = project.output.w;
    const outH = project.output.h;
    const fx = view.ox;
    const fy = view.oy;
    const screenFrame =
      fixedData !== null
        ? fixedData.frame
        : { x: fx, y: fy, w: outW * view.scale, h: outH * view.scale };
    raster.rect(0, 0, W, H, '#0b0e14');
    raster.rect(screenFrame.x, screenFrame.y, screenFrame.w, screenFrame.h, project.background ?? '#151920');
    // 顺序 = instances 数组顺序（0 最后层，先画；越靠后越前）。
    for (const state of states) {
      const instance = instanceById.get(state.id);
      if (instance?.card !== undefined) {
        drawCard(raster, instance.card, state, view, fx, fy);
        continue;
      }
      if (instance?.text !== undefined) {
        drawTextBox(raster, instance.text, state, view, fx, fy);
        continue;
      }
      const proto = byKind.get(state.proto);
      if (proto === undefined) {
        drawMaterialPlaceholder(raster, state, view, fx, fy, '素材丢失', state.proto, 'missing');
        continue;
      }
      if (proto.engine !== 'fig') continue;
      if (emptyMaterialReason(proto) !== null) {
        drawMaterialPlaceholder(raster, state, view, fx, fy, '空素材', proto.kind, 'empty');
        continue;
      }
      const origin = drawOrigin(state.base, centerOf(proto));
      drawFig(
        proto,
        state.pose,
        raster,
        world(fx + origin.x * view.scale, fy + origin.y * view.scale),
        undefined,
        { alphaOf: () => state.alpha },
        state.base.scale * view.scale,
        state.base.rot,
      );
    }
    // 取景框外压暗（4 条），再描取景框边：普通视图 = 输出画幅，固定视图 = 镜头框。
    const dim = fixedData !== null ? 'rgba(6,9,14,0.72)' : 'rgba(9,12,17,0.62)';
    const fr = screenFrame;
    if (fr.y > 0) raster.rect(0, 0, W, fr.y, dim);
    if (fr.y + fr.h < H) raster.rect(0, fr.y + fr.h, W, H - (fr.y + fr.h), dim);
    if (fr.x > 0) raster.rect(0, Math.max(0, fr.y), fr.x, fr.h, dim);
    if (fr.x + fr.w < W) raster.rect(fr.x + fr.w, Math.max(0, fr.y), W - (fr.x + fr.w), fr.h, dim);
    raster.path(
      `M${fr.x.toFixed(2)} ${fr.y.toFixed(2)} L${(fr.x + fr.w).toFixed(2)} ${fr.y.toFixed(2)} L${(fr.x + fr.w).toFixed(2)} ${(fr.y + fr.h).toFixed(2)} L${fr.x.toFixed(2)} ${(fr.y + fr.h).toFixed(2)} Z`,
      { stroke: fixedData !== null ? 'rgba(232,242,255,0.92)' : 'rgba(96,116,140,0.85)', lineWidth: fixedData !== null ? 1.4 : 1 },
    );

    // 普通视图：镜头已经离开默认完整画幅（或选中了镜头）时，在画幅上叠一圈白色虚线取景框。
    const showCameraFrame =
      fixedData === null && (cameraActive(clip, project) || cameraSelected || cameraPending !== null);
    if (showCameraFrame) {
      const r = cameraScreenRect(cameraWorld, view);
      if (cameraSelected) {
        const camDim = 'rgba(5,8,13,0.28)';
        if (r.y > 0) raster.rect(0, 0, W, Math.max(0, r.y), camDim);
        if (r.y + r.h < H) raster.rect(0, r.y + r.h, W, H - (r.y + r.h), camDim);
        if (r.x > 0) raster.rect(0, Math.max(0, r.y), Math.max(0, r.x), Math.max(0, r.h), camDim);
        if (r.x + r.w < W) raster.rect(r.x + r.w, Math.max(0, r.y), W - (r.x + r.w), Math.max(0, r.h), camDim);
      }
      const corners: ScreenPoint[] = [
        { x: r.x, y: r.y },
        { x: r.x + r.w, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ];
      for (let i = 0; i < 4; i += 1) {
        dashes(raster, corners[i] as ScreenPoint, corners[(i + 1) % 4] as ScreenPoint, 7, 5, 'rgba(236,243,252,0.9)', 1.3);
      }
      if (r.w > 54 && r.h > 30) {
        raster.text('镜头', r.x + 9, r.y + 12, {
          align: 'left',
          font: '600 11px ui-sans-serif, system-ui, sans-serif',
          color: 'rgba(236,243,252,0.92)',
        });
      }
    }

    if (selected !== undefined && selectedId !== null) {
      const instance = instanceById.get(selected.id);
      if (instance !== undefined) {
        const proto = byKind.get(instance.proto);
        const geo = geometryOf(instance);
        if (geo !== null) {
          // 卡片四角是自由拉伸（仍用同款方点）；文字 / 原型角点 = 等比缩放。
          const box = geo.box;
          const center = geo.center;
          const geometry = handlesOf(box, selected.base, center, view);
          const pts = geometry.corners;
          for (let i = 0; i < 4; i += 1) dashes(raster, pts[i] as ScreenPoint, pts[(i + 1) % 4] as ScreenPoint, 6, 4);
          // 旋转手柄：顶边中点往「上」引一条细杆 + 圆点。
          raster.path(
            `M${geometry.topMid.x.toFixed(2)} ${geometry.topMid.y.toFixed(2)} L${geometry.rotate.x.toFixed(2)} ${geometry.rotate.y.toFixed(2)}`,
            { stroke: 'rgba(143,180,255,0.9)', lineWidth: 1 },
          );
          const rr = 5.5;
          const { x: rx, y: ry } = geometry.rotate;
          raster.path(
            `M${(rx - rr).toFixed(2)} ${ry.toFixed(2)} A ${rr} ${rr} 0 1 0 ${(rx + rr).toFixed(2)} ${ry.toFixed(2)} A ${rr} ${rr} 0 1 0 ${(rx - rr).toFixed(2)} ${ry.toFixed(2)} Z`,
            { fill: '#4d86c8', stroke: 'rgba(220,238,255,0.9)', lineWidth: 1 },
          );
          // 四角手柄：实心方块 + 内白描边。
          for (const p of pts) raster.rect(p.x - 4, p.y - 4, 8, 8, '#4d86c8');
          for (const p of pts) {
            raster.path(`M${(p.x - 3.5).toFixed(2)} ${(p.y - 3.5).toFixed(2)} h7 v7 h-7 Z`, {
              stroke: 'rgba(220,238,255,0.9)',
              lineWidth: 1,
            });
          }
        }
        // 骨架画在手柄之后：小实例上关节与手柄重叠时，骨和关节点仍清晰可见、可拖。
        if (proto !== undefined) {
          const boneSel =
            selectedBone !== null && proto.engine === 'fig' && proto.bones.some((bone) => bone.id === selectedBone)
              ? selectedBone
              : null;
          drawSelectedBones(raster, proto, selected, view, boneSel);
        }
      }
    }
  };

  const zoomPct = `${Math.round(view.scale * 100)}%`;
  const showCameraBadge = cameraFixed || cameraActive(clip, project) || cameraSelected || cameraPending !== null;

  return (
    <div
      className="clip-stage"
      ref={hostRef}
      data-space={spaceHeld ? '1' : '0'}
      data-panning={panning ? '1' : '0'}
      data-camera-fixed={cameraFixed ? '1' : '0'}
      data-testid="clip-stage"
      style={{ cursor: spaceHeld || panning || cursor === '' ? undefined : cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endGesture(event, false)}
      onPointerCancel={(event) => endGesture(event, true)}
      onPointerLeave={() => {
        if (gestureRef.current === null) setCursor('');
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      {size.w > 0 && size.h > 0 ? (
        <CanvasHost
          width={size.w}
          height={size.h}
          paint={paint}
          paintToken={tickRef.current}
          resolveTexture={textures.resolve}
        />
      ) : null}
      <div className="clip-stage-badge">
        <span>
          {project.output.w}×{project.output.h}
        </span>
        <span className="clip-stage-time">{t.toFixed(2)}s</span>
        <span>{states.length} 个在场</span>
        {showCameraBadge ? (
          <span className="clip-stage-cam" data-testid="camera-badge">
            {cameraFixed ? '镜头固定' : `镜头 ${cameraWorld.zoom.toFixed(2)}×`}
          </span>
        ) : null}
      </div>
      <div className="clip-stage-zoom" data-testid="stage-zoom">
        <button type="button" title="缩小" onClick={() => zoomBy(1 / 1.25)}>
          −
        </button>
        <span className="clip-stage-zoom-pct">{zoomPct}</span>
        <button type="button" title="放大" onClick={() => zoomBy(1.25)}>
          ＋
        </button>
        {cameraFixed ? null : (
          <button
            type="button"
            title="适配画幅（Ctrl+0 / 双击空白）"
            onClick={() => {
              setViewState(null);
              if (cameraSelected) onSelectCamera();
            }}
          >
            适配
          </button>
        )}
      </div>
      {clip.instances.length === 0 ? (
        <div className="clip-stage-empty">这一段还没有实例 —— 从左侧「固有素材 / 其他素材」里加一个</div>
      ) : null}
    </div>
  );
}