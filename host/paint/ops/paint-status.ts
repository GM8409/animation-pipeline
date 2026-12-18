// 绘画台工具条那句状态：只挑需要的字段，不读 store。
// 从 `PaintShell.tsx` 切出来只为压 400 行硬线。
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintCreateTool } from './paint-create.ts';
import { CREATE_LABELS } from './paint-create.ts';

/** 左下提示条：比状态句更长的一句操作提示（draw 的 hint）。 */
export function hintOf(mode: 'object' | 'edit' | 'skeleton', editSub: PaintEditSub, addMode: PaintAddMode | null, bindPick = false, superPick = false, pullMode = false, bindPickMode: 'bone' | 'part' | 'relChild' | 'relParent' | null = null): string {
  if (pullMode) return '迁入实例：在画布上点一个实例（组合按整组）搬进当前层；Esc / 右键取消。';
  if (superPick) return '超级选择：实例压暗成底图，点击穿透取最底层；Shift 加减选；Esc / 右键退出。';
  if (bindPickMode === 'relChild') return '绑定子骨：点画布上的骨段 / 关节，挂到选中骨下；可连点，Esc / 右键取消。';
  if (bindPickMode === 'relParent') return '绑定父骨：点画布上的一根骨，把选中骨挂到它下面；Esc / 右键取消。';
  if (bindPickMode === 'bone') return '绑定拾取（点骨）：点骨架上的骨，把已选实例挂上去；Esc / 右键 / 点空退出。';
  if (bindPickMode === 'part') return '绑定拾取（点实例）：点画布上的实例，把已选骨挂上去；Esc / 右键 / 点空退出。';
  if (bindPick) return '绑定拾取：点目标完成绑定，Esc / 右键 / 点空退出。';
  if (addMode !== null) return '加点中：Esc 退出；落点后自动选中新点。';
  if (mode === 'edit') {
    if (editSub === 'bone') return '编辑·骨架：选骨改静息角 / 骨长 / 父骨；Tab 回对象。';
    return editSub === 'point'
      ? '编辑模式：拖点移动；Shift 点第二个点可连接；双击边加点；1/2/3 切点线面。'
      : editSub === 'edge'
        ? '编辑（线）：点线选中，Shift 加减选；闭合环可「删除内面」；Delete 删线。'
        : '编辑（面）：点面内选中；Delete 只删面，边界留成 wire。';
  }
  if (mode === 'skeleton') return '骨架模式：骨架树选骨；姿态下拖骨做 FK，设 IK 链后拖末端解算；改结构进骨架编辑。';
  return '对象模式：点部件选中 · 拖四角改盒 · 空白左键拖框选 · 中键 / 空格拖平移 · 双击适配';
}

export function statusOf(paint: {
  readonly createOpen?: boolean;
  readonly createTool: PaintCreateTool | null;
  readonly bones: { readonly status?: string };
  readonly edit: boolean;
  readonly addMode: PaintAddMode | null;
  readonly part: string | null;
  readonly editSub: PaintEditSub;
  readonly protoCreate: { readonly status?: string };
  readonly bindPick?: boolean;
  readonly bindPickMode?: 'bone' | 'part' | 'relChild' | 'relParent' | null;
}): string {
  if (paint.bindPickMode === 'relChild') return '对象 · 绑定子骨 · 点画布上的骨';
  if (paint.bindPickMode === 'relParent') return '对象 · 绑定父骨 · 点画布上的骨';
  if (paint.bindPickMode === 'bone') return '对象 · 拾取骨 · 点骨架上的骨完成绑定';
  if (paint.bindPickMode === 'part') return '对象 · 拾取实例 · 点画布上的实例完成绑定';
  if (paint.bindPick === true) return '对象 · 绑定拾取中';
  if (paint.createTool !== null) {
    if (paint.createTool === 'rect' || paint.createTool === 'circle') return `${CREATE_LABELS[paint.createTool]}工具：在画布上拖框创建；再点类型或 Esc 退出`;
    return `${CREATE_LABELS[paint.createTool]}工具：逐点点击；回车 / 右键 / 双击结束`;
  }
  if (paint.createOpen === true) return '创建：在「创建几何」坞里选一个类型；Esc 退出';
  if (paint.bones.status !== undefined) return paint.bones.status;
  if (paint.edit) {
    if (paint.addMode === 'inside') return '面内加点：在面内部（洞外）点一下；Esc / 再点按钮退出';
    if (paint.addMode === 'mid') return '增加中点：靠近边点一下；Esc / 再点按钮退出';
    if (paint.addMode === 'free') return '自由加点：靠近边、在点击处加一个点；Esc / 再点按钮退出';
    if (paint.editSub === 'bone') return '编辑·骨架：改静息角 / 骨长 / 父骨；添加根骨只在空骨架';
    if (paint.part === null) return '编辑：先在对象态选一块部件，再在画布上点 / 拖它的点、边、面';
    const sub = paint.editSub;
    return sub === 'point'
      ? '编辑（点）：拖点移动 · Shift 点第二个点可连接 · 双击边加中点 · Delete 删选中点'
      : sub === 'edge'
        ? '编辑（线）：点线选中 · Shift 加减选 · 成环后「删除内面」· Delete 删线'
        : '编辑（面）：点面内选中 · Delete 只删面，边界留成 wire';
  }
  // 兜底句别再复述左边那条 hint（"滚轮缩放 · 空白拖框选 …"曾是同一句话说两遍），只报当前态。
  return paint.protoCreate.status ?? '对象态就绪';
}
