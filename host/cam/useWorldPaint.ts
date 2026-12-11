// B4b · 世界层的两种画法：世界（走 runtime 的 render）与蒙版（四块压暗 + 描边）
//
// 拆成 hook 的原因只有一个：`WorldView` 组件本体要留在 80 行以内（check-size 硬线），
// 而这两种画法各自有独立的依赖（世界层看 t，蒙版层看视口）。
import { useCallback, useEffect, useRef } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { render as renderFrame } from '../../runtime/render.ts';
import { layoutOf, toScreen } from '../../runtime/framing.ts';
import { maskRects } from '../../runtime/mask.ts';
import { contextRaster } from '../components/canvas/raster2d.ts';
import { perf } from '../perf.ts';
import { paintMask } from './mask.ts';

export interface WorldPaint {
  readonly worldRef: React.RefObject<HTMLCanvasElement | null>;
  readonly maskRef: React.RefObject<HTMLCanvasElement | null>;
  /** 画一帧世界（播放时由外壳直接调，不经 React）。 */
  readonly draw: (t: number) => void;
}

export function useWorldPaint(stage: Stage, t: number, viewport: Box, overview: Box): WorldPaint {
  const worldRef = useRef<HTMLCanvasElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  // 播放时 `draw` 要看到最新 stage / 取景，但不能进依赖数组（否则每次变都重挂时钟）。
  const latest = useRef({ stage, overview });
  latest.current = { stage, overview };

  const draw = useCallback((frameT: number) => {
    const canvas = worldRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas === null || ctx === null || ctx === undefined) return;
    const { stage: current, overview: world } = latest.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = current.project.background ?? '#0b0b0f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const frame = renderFrame(current, contextRaster(ctx), frameT, { cam: world });
    perf().frames += 1;
    perf().lastT = frameT;
    perf().lastHash = frame.callHash;
  }, []);

  useEffect(() => {
    draw(t);
  }, [draw, t, stage, overview]);

  useEffect(() => {
    const canvas = maskRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas === null || ctx === null || ctx === undefined) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const size = { w: canvas.width, h: canvas.height };
    const layout = layoutOf(overview, size);
    const rects = maskRects(overview, viewport).map((rect) => toScreen(rect, overview, layout));
    paintMask(contextRaster(ctx), rects);

    const box = toScreen(viewport, overview, layout);
    ctx.strokeStyle = '#59d0ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }, [viewport, overview]);

  return { worldRef, maskRef, draw };
}
