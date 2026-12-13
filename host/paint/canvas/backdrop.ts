// B8i · 画布底色 / 网格 / 坐标轴：照 draw 的视口装饰
//
// 三样都不进 proto、不进 clip：它们是"人此刻怎么看"，不是素材数据（draw 的
// `doc/state.js:91-97` 也只把它们放在 state 里）。所以这一层只被绘画台的画布调用，
// 剪辑页不共享——剪辑看到的是片子，不是绘图台。
//
// 网格步长为什么不是直接抄 0.02 / 0.1：draw 的世界单位是"头高"，它的常用缩放约
// 440 px/单位，0.1 正好 44 px、0.02 被 9 px 阈值挡掉；我们的原型单位是像素量级
// （卡 320 宽、缩放约 3.75），照抄两个数会一格都看不见。这里保留 draw 的**两档
// 5 倍关系**与 **9 px 跳过**，按当前缩放从 1/2/5 阶梯里挑一档，使主格保持在
// draw 那样的四十来像素；世界锚点仍然是 `view.ox/oy`，平移时线跟着世界走。
import type { Fit } from './paint-geom.ts';

const BG = '#12151b';
/** draw 的两档是 0.02 / 0.1（5 倍）；主格屏幕间距约 44 px。 */
const MAJOR_RATIO = 5;
const TARGET_MAJOR_PX = 44;
const MIN_STEP_PX = 9;

/** 1/2/5 × 10^n 里离 `want` 最近的一档（对数距离，避免 11 被抬到 20）。 */
function niceStep(want: number): number {
  const pow = 10 ** Math.floor(Math.log10(want));
  const norm = want / pow;
  const candidates = [1, 2, 5, 10];
  let best = candidates[0]!;
  let bestGap = Infinity;
  for (const candidate of candidates) {
    const gap = Math.abs(Math.log(candidate) - Math.log(norm));
    if (gap < bestGap) {
      best = candidate;
      bestGap = gap;
    }
  }
  return best * pow;
}

/** 两档世界步长：`[minor, major]`，major = 5 × minor。 */
export function gridSteps(scale: number): readonly [number, number] {
  const major = niceStep(TARGET_MAJOR_PX / scale);
  return [major / MAJOR_RATIO, major];
}

/** 底色 → 网格 → 坐标轴，顺序与 draw 的 `paint()` 一致（实例之前）。 */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: Fit,
  show: { readonly grid?: boolean; readonly axes?: boolean } = {},
): void {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);
  if (show.grid !== false) drawGrid(ctx, width, height, view);
  if (show.axes !== false) drawAxes(ctx, width, height, view);
}

function drawGrid(ctx: CanvasRenderingContext2D, width: number, height: number, view: Fit): void {
  const [minor, major] = gridSteps(view.scale);
  for (const stepWorld of [minor, major]) {
    const step = stepWorld * view.scale;
    if (step < MIN_STEP_PX) continue;
    // draw 用 state.cx % step：画布原点对应的世界线相位。
    const ox = view.ox % step;
    const oy = view.oy % step;
    ctx.strokeStyle = stepWorld === minor ? 'rgba(255,255,255,.045)' : 'rgba(255,255,255,.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ox; x < width; x += step) {
      const px = Math.round(x) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = oy; y < height; y += step) {
      const py = Math.round(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();
  }
}

function drawAxes(ctx: CanvasRenderingContext2D, width: number, height: number, view: Fit): void {
  const ox = view.ox;
  const oy = view.oy;
  const far = Math.max(width, height) * 1.5;
  const axis = (dx: number, dy: number, color: string): void => {
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(ox - ux * far, oy - uy * far);
    ctx.lineTo(ox + ux * far, oy + uy * far);
    ctx.stroke();
  };
  axis(1, 0, 'rgba(226,100,77,.38)');
  axis(0, 1, 'rgba(80,160,220,.38)');
  ctx.fillStyle = 'rgba(226,100,77,.85)';
  ctx.beginPath();
  ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
  ctx.fill();
}
