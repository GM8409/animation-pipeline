// 关坞 = 退对应工具。draw `closeDock`（dockRegistry.js:164）里的一串联动，
// 本页有对应工具的是这两条：引力场面板就是它的开关；创建坞关掉 = 退出创建（类型与待定件一起收，
// draw 那边是 `cancelPending()`）。
//
// 「视图」菜单把勾去掉、坞头 × 两处都走这一条，别让两边行为分叉。
import type { PaintState } from '../PaintShell.ts';
import type { PaintDockId } from './dock-layout.ts';

export function offToolsOnClose(paint: Pick<PaintState, 'setFieldOn' | 'exitCreate' | 'brush' | 'weight'>, id: PaintDockId): void {
  if (id === 'field') paint.setFieldOn(false);
  if (id === 'create') paint.exitCreate();
  if (id === 'brush') {
    const { on, eraser, toggle, setEraser } = paint.brush.dock;
    if (eraser !== 'off') setEraser('off');
    else if (on) toggle();
  }
  if ((id === 'weight' || id === 'rig') && paint.weight.active) paint.weight.toggle();
}