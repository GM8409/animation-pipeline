// 绘画台工具条那句状态：只挑需要的字段，不读 store。
// 从 `PaintShell.tsx` 切出来只为压 400 行硬线。
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';

export function statusOf(paint: {
  readonly rectTool: boolean;
  readonly bones: { readonly status?: string };
  readonly edit: boolean;
  readonly addMode: PaintAddMode | null;
  readonly part: string | null;
  readonly editSub: PaintEditSub;
  readonly protoCreate: { readonly status?: string };
  readonly boneDrop: { readonly status?: string };
}): string {
  if (paint.rectTool) return '矩形工具：在画布上拖一个框，抬手落部件（Esc / 再点「矩形」退出）';
  if (paint.bones.status !== undefined) return paint.bones.status;
  if (paint.edit) {
    if (paint.addMode === 'inside') return '面内加点：在面内部（洞外）点一下；Esc / 再点按钮退出';
    if (paint.addMode === 'mid') return '增加中点：靠近边点一下；Esc / 再点按钮退出';
    if (paint.addMode === 'free') return '自由加点：靠近边、在点击处加一个点；Esc / 再点按钮退出';
    if (paint.part === null) return '编辑：先在对象态选一块部件，再在画布上点 / 拖它的点、边、面';
    const sub = paint.editSub;
    return sub === 'point'
      ? '编辑（点）：拖点移动 · Shift 点第二个点可连接 · 双击边加中点 · Delete 删选中点'
      : sub === 'edge'
        ? '编辑（边）：点边选中 · Shift 加减选 · 成环后「删除内面」· Delete 删边'
        : '编辑（面）：点面内选中 · Delete 只删面，边界留成 wire';
  }
  return paint.protoCreate.status ?? paint.boneDrop.status ?? '滚轮缩放 · 空白拖平移 · 双击适配 · Tab 切态 · 拖骨改静息角';
}
