// 绑定指示虚线：已绑部件的盒中心 → 所绑骨的关节，淡色虚线。
//
// 只吃世界几何与视图，不读选择集；绑没绑、绑给谁由 scene 递进来。
import type { Viewport } from '../../viewport.ts';
import type { Stick } from '../../../runtime/bones.ts';
import type { Box } from '../../../contract/types.ts';

/** partId → 所绑骨（null = 未绑）。 */
export type BindLinkMap = ReadonlyMap<string, string | null>;

/** 逐根画一条中心到骨关节的虚线；找不到盒 / 骨就跳过。 */
export function drawBindLinks(
  ctx: CanvasRenderingContext2D,
  boxes: readonly { readonly id: string; readonly box: Box }[],
  sticks: readonly Stick[],
  bound: BindLinkMap,
  cam: Viewport,
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(150,170,255,.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  for (const [partId, bone] of bound) {
    if (bone === null) continue;
    const box = boxes.find((item) => item.id === partId);
    const stick = sticks.find((item) => item.id === bone);
    if (box === undefined || stick === undefined) continue;
    const cx = box.box.x + box.box.w / 2;
    const cy = box.box.y + box.box.h / 2;
    ctx.beginPath();
    ctx.moveTo(cx * cam.scale + cam.ox, cy * cam.scale + cam.oy);
    ctx.lineTo(stick.x1 * cam.scale + cam.ox, stick.y1 * cam.scale + cam.oy);
    ctx.stroke();
  }
  ctx.restore();
}
