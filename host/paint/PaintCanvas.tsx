// B8e · 绘画台的画布：只画**一份素材的静息态**，没有时间轴、没有实例、没有入场
//
// 与 `app/CanvasArea.tsx` 的边界：那边是编排（帧 / 实例 / 三态 / 播放），这边是绘画台
// （一份 proto + 一根骨）。两页共用的是 `runtime/interpreters/fig.ts` 的口径，不是壳。
//
// 拖骨只改 `ang`（静息角）：素材里没有"姿态"这回事——姿态是剪辑侧 `pose:<骨>` 的事，
// 绘画台写了它就等于替剪辑做主（用户第 4 次讲的职责线）。
import { useEffect, useRef, useState } from 'react';
import { world } from '../../contract/types.ts';
import type { Raster } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

/** 台面上只放 fig 素材（`Extract` 而不是 import `FigProto`：引擎私有类型不进 host）。 */
type FigProto = Extract<Prototype, { engine: 'fig' }>;
import { drawFig, measureFig } from '../../runtime/interpreters/fig.ts';
import { boneSticksOf } from '../../runtime/bones.ts';
import type { Stick } from '../../runtime/bones.ts';
import { contextRaster } from '../components/canvas/raster2d.ts';
import { angleAt, fitOf, hitBone, parentWorldAng, toLocal, withAng } from './paint-geom.ts';
import type { Fit } from './paint-geom.ts';

export interface PaintCanvasProps {
  /** 只有 fig 素材能上台面：code 素材没有部件与骨，绘画台不画它（由壳先挡一层）。 */
  readonly proto: FigProto;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly showBones: boolean;
  readonly onPick: (bone: string) => void;
  readonly onAng: (bone: string, ang: number) => void;
}

export function PaintCanvas({ proto, width, height, bone, showBones, onPick, onAng }: PaintCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [version, setVersion] = useState(0);
  const overrideRef = useRef<{ bone: string; ang: number } | null>(null);
  const dragRef = useRef<{ bone: string; joint: { x: number; y: number } } | null>(null);
  const fitRef = useRef<Fit | null>(null);
  const sticksRef = useRef<readonly Stick[]>([]);
  const angRef = useRef(onAng);
  angRef.current = onAng;

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ctx = el.getContext('2d');
    if (ctx === null) return;
    el.width = width;
    el.height = height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0b0f';
    ctx.fillRect(0, 0, width, height);
    const over = overrideRef.current;
    const view = over === null ? proto : withAng(proto, over.bone, over.ang);
    const box = measureFig(view, {});
    const fit = fitOf(box, width, height);
    fitRef.current = fit;
    const raster: Raster = contextRaster(ctx);
    ctx.save();
    ctx.translate(fit.ox, fit.oy);
    ctx.scale(fit.scale, fit.scale);
    drawFig(view, {}, raster, world(0, 0));
    ctx.restore();
    const sticks = boneSticksOf(view, {});
    sticksRef.current = sticks;
    if (showBones) drawSticks(ctx, sticks, fit, bone);
  }, [proto, width, height, bone, showBones, version]);

  /** 指针 → 素材局部坐标（画布被 CSS 缩放过，`offsetX` 是 CSS 像素，要先换算）。 */
  const localOf = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const el = ref.current;
    const fit = fitRef.current;
    if (el === null || fit === null) return null;
    const rect = el.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * el.width) / rect.width;
    const y = ((event.clientY - rect.top) * el.height) / rect.height;
    return toLocal(x, y, fit);
  };

  const down = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!showBones) return;
    const point = localOf(event);
    const fit = fitRef.current;
    if (point === null || fit === null) return;
    const id = hitBone(sticksRef.current, point, 10 / fit.scale);
    if (id === null) return;
    onPick(id);
    const stick = sticksRef.current.find((item) => item.id === id);
    if (stick === undefined) return;
    dragRef.current = { bone: id, joint: { x: stick.x1, y: stick.y1 } };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current;
    if (drag === null) return;
    const point = localOf(event);
    if (point === null) return;
    const ang = round1(angleAt(drag.joint, point) - parentWorldAng(proto, drag.bone));
    overrideRef.current = { bone: drag.bone, ang };
    setVersion((value) => value + 1);
  };

  const up = (): void => {
    const drag = dragRef.current;
    const over = overrideRef.current;
    dragRef.current = null;
    overrideRef.current = null;
    if (drag !== null && over !== null && over.bone === drag.bone) angRef.current(drag.bone, over.ang);
  };

  return (
    <canvas
      ref={ref}
      data-testid="paint-canvas"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      style={{ width: '100%', height: 'auto', display: 'block', cursor: showBones ? 'crosshair' : 'default', touchAction: 'none' }}
    />
  );
}

/** 骨链叠在素材上：选中那根加粗变亮（draw 骨架态里"选中的骨"就是这个观感）。 */
function drawSticks(ctx: CanvasRenderingContext2D, sticks: readonly Stick[], fit: Fit, bone: string | null): void {
  for (const stick of sticks) {
    const on = stick.id === bone;
    const x1 = stick.x1 * fit.scale + fit.ox;
    const y1 = stick.y1 * fit.scale + fit.oy;
    const x2 = stick.x2 * fit.scale + fit.ox;
    const y2 = stick.y2 * fit.scale + fit.oy;
    ctx.beginPath();
    ctx.strokeStyle = on ? '#ffd166' : '#39d98a';
    // 画布内部分辨率是工程输出尺寸（这里 1920×1080），显示时被 CSS 缩到几百像素：
    // 线宽按"显示后还要看得见"给（2.5 / 4），否则骨链会缩成半像素。
    ctx.lineWidth = on ? 4 : 2.5;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = on ? '#ffd166' : '#2a8a5c';
    ctx.arc(x1, y1, on ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function round1(value: number): number {
  const wrapped = ((value % 360) + 360) % 360;
  return Math.round(wrapped * 10) / 10;
}
