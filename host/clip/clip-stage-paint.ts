// 剪辑画布单帧绘制（ClipStage.paint 的纯绘制部分）：舞台底色、实例层、取景框压暗/边线、字幕 HUD、镜头框与选中手柄/骨架。
import type { ClipInstance } from '../../contract/schema/clip-core.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { Material, Raster } from '../../contract/types.ts';
import type { CoreInstanceState } from '../../runtime/core-eval.ts';
import type { CameraView } from '../../runtime/camera.ts';
import { isSubtitleInstance, isSubtitleText } from '../../runtime/subtitle.ts';
import { cameraScreenRect, type CameraFrame } from './clip-camera.ts';
import { drawClipLayer, drawSubtitleBox, subtitleScreenRectOf } from './clip-draw.ts';
import { drawSelectedBones } from './clip-bones.ts';
import type { StageHitGeometry } from './clip-stage-hit.ts';
import { handlesOf } from './clip-transform.ts';
import type { ScreenPoint, View } from './clip-scale.ts';

export interface ClipStagePaintInput {
  readonly raster: Raster;
  readonly size: { readonly w: number; readonly h: number };
  readonly outW: number;
  readonly outH: number;
  readonly background: string;
  readonly view: View;
  /** 镜头固定视图的屏幕取景框；普通视图为 null。 */
  readonly fixedFrame: CameraFrame | null;
  readonly outputView: View;
  readonly states: readonly CoreInstanceState[];
  readonly instanceById: ReadonlyMap<string, ClipInstance>;
  readonly prototypes: ReadonlyMap<string, Prototype>;
  readonly materials: ReadonlyMap<string, Material>;
  readonly materialErrors: ReadonlyMap<string, string>;
  readonly selectedId: string | null;
  readonly selected: CoreInstanceState | undefined;
  readonly selectedBone: string | null;
  readonly geometryOf: (instance: ClipInstance) => StageHitGeometry | null;
  readonly cameraWorld: CameraView;
  /** 普通视图下是否显示镜头虚线框（镜头已激活/选中/有未落帧预览）。 */
  readonly cameraVisible: boolean;
  readonly cameraSelected: boolean;
}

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

const screenFrameOf = (input: ClipStagePaintInput): CameraFrame => {
  if (input.fixedFrame !== null) return input.fixedFrame;
  const { view, outW, outH } = input;
  return { x: view.ox, y: view.oy, w: outW * view.scale, h: outH * view.scale };
};

/** 舞台底色 + 实例层 + 取景框外压暗/边线。 */
function paintStageBase(input: ClipStagePaintInput): void {
  const { raster, size, view, states, instanceById } = input;
  const { w: W, h: H } = size;
  const screenFrame = screenFrameOf(input);
  raster.rect(0, 0, W, H, '#0b0e14');
  raster.rect(screenFrame.x, screenFrame.y, screenFrame.w, screenFrame.h, input.background);
  // 顺序 = instances 数组顺序（0 最后层，先画；越靠后越前）；绘制与成片预览共用 clip-draw。
  const layerCtx = {
    prototypes: input.prototypes,
    materials: input.materials,
    materialErrors: input.materialErrors,
    view,
    fx: view.ox,
    fy: view.oy,
  };
  for (const state of states) {
    const instance = instanceById.get(state.id);
    if (instance !== undefined && !isSubtitleInstance(instance)) drawClipLayer(raster, { instance, state }, layerCtx);
  }
  // 取景框外压暗（4 条），再描取景框边：普通视图 = 输出画幅，固定视图 = 镜头框。
  const dim = input.fixedFrame !== null ? 'rgba(6,9,14,0.72)' : 'rgba(9,12,17,0.62)';
  const fr = screenFrame;
  if (fr.y > 0) raster.rect(0, 0, W, fr.y, dim);
  if (fr.y + fr.h < H) raster.rect(0, fr.y + fr.h, W, H - (fr.y + fr.h), dim);
  if (fr.x > 0) raster.rect(0, Math.max(0, fr.y), fr.x, fr.h, dim);
  if (fr.x + fr.w < W) raster.rect(fr.x + fr.w, Math.max(0, fr.y), W - (fr.x + fr.w), fr.h, dim);
  raster.path(
    `M${fr.x.toFixed(2)} ${fr.y.toFixed(2)} L${(fr.x + fr.w).toFixed(2)} ${fr.y.toFixed(2)} L${(fr.x + fr.w).toFixed(2)} ${(fr.y + fr.h).toFixed(2)} L${fr.x.toFixed(2)} ${(fr.y + fr.h).toFixed(2)} Z`,
    { stroke: input.fixedFrame !== null ? 'rgba(232,242,255,0.92)' : 'rgba(96,116,140,0.85)', lineWidth: input.fixedFrame !== null ? 1.4 : 1 },
  );
}

/** 字幕 HUD：画在舞台层与取景框压暗之上，固定在输出画幅（固定镜头视图 = 镜头框）底部安全区。 */
function paintStageSubtitles(input: ClipStagePaintInput): void {
  for (const state of input.states) {
    const instance = input.instanceById.get(state.id);
    if (instance !== undefined && instance.text !== undefined && isSubtitleText(instance.text)) {
      drawSubtitleBox(input.raster, instance.text, state, input.outputView, input.outW, input.outH);
    }
  }
}

/** 普通视图：镜头已经离开默认完整画幅（或选中了镜头）时，在画幅上叠一圈白色虚线取景框。 */
function paintStageCameraOverlay(input: ClipStagePaintInput): void {
  if (input.fixedFrame !== null || !input.cameraVisible) return;
  const { raster, view } = input;
  const { w: W, h: H } = input.size;
  const r = cameraScreenRect(input.cameraWorld, view);
  if (input.cameraSelected) {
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

function paintSubtitleSelection(input: ClipStagePaintInput, text: NonNullable<ClipInstance['text']>): void {
  // 字幕是屏幕固定层：只描虚线外框（不可拖动 / 缩放 / 旋转，时间与样式在右栏改）。
  const r = subtitleScreenRectOf(text, input.outputView, input.outW, input.outH);
  const pts: ScreenPoint[] = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
  for (let i = 0; i < 4; i += 1) {
    dashes(input.raster, pts[i] as ScreenPoint, pts[(i + 1) % 4] as ScreenPoint, 6, 4);
  }
}

function paintTransformSelection(input: ClipStagePaintInput, instance: ClipInstance, selected: CoreInstanceState): void {
  const geo = input.geometryOf(instance);
  if (geo === null) return;
  const { raster, view } = input;
  // 卡片四角是自由拉伸（仍用同款方点）；文字 / 原型角点 = 等比缩放。
  const geometry = handlesOf(geo.box, selected.base, geo.center, view);
  const pts = geometry.corners;
  for (let i = 0; i < 4; i += 1) {
    dashes(raster, pts[i] as ScreenPoint, pts[(i + 1) % 4] as ScreenPoint, 6, 4);
  }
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

function paintSelectedSkeleton(
  input: ClipStagePaintInput,
  proto: Prototype | undefined,
  selected: CoreInstanceState,
): void {
  if (proto === undefined) return;
  const boneSel =
    input.selectedBone !== null &&
    proto.engine === 'fig' &&
    proto.bones.some((bone) => bone.id === input.selectedBone)
      ? input.selectedBone
      : null;
  drawSelectedBones(input.raster, proto, selected, input.view, boneSel);
}

function paintStageSelection(input: ClipStagePaintInput): void {
  const selected = input.selected;
  if (selected === undefined || input.selectedId === null) return;
  const instance = input.instanceById.get(selected.id);
  if (instance === undefined) return;
  const proto = input.prototypes.get(instance.proto);
  if (instance.text !== undefined && isSubtitleText(instance.text)) {
    paintSubtitleSelection(input, instance.text);
    return;
  }
  paintTransformSelection(input, instance, selected);
  // 骨架画在手柄之后：小实例上关节与手柄重叠时，骨和关节点仍清晰可见、可拖。
  paintSelectedSkeleton(input, proto, selected);
}

/** 画一帧舞台：顺序与旧 ClipStage.paint 完全一致（底色 → 实例 → 压暗/画幅框 → 字幕 → 镜头框 → 选中手柄/骨架）。 */
export function paintClipStage(input: ClipStagePaintInput): void {
  paintStageBase(input);
  paintStageSubtitles(input);
  paintStageCameraOverlay(input);
  paintStageSelection(input);
}