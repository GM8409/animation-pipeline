// 时间轴「行顺序 = 图层层级 z」的纯换算。
//
// 约定（和 AE / PS 的图层面板一个直觉）：
//   - 时间轴**第一行 = 最前层**（盖在别人上面），最后一行 = 最后层；
//   - 数据里 `ClipCore.instances[0]` = 最后层（先画），数组越靠后越在前。
// 所以界面上显示的行数组 = instances 反转；上下拖块 = 在显示数组里挪位、再反转回去。

export const displayIndexOf = (instances: readonly { readonly id: string }[], id: string): number => {
  const index = instances.findIndex((item) => item.id === id);
  return index < 0 ? -1 : instances.length - 1 - index;
};

/** 显示顺序（第一行最前）-> 数据顺序（第一个最后）。 */
export function rowsOf<T>(instances: readonly T[]): T[] {
  return [...instances].reverse();
}

/** 把显示顺序里的第 `fromRow` 行挪到 `toRow` 行；返回新的数据顺序数组（不原地改）。 */
export function moveDisplayRow<T>(instances: readonly T[], fromRow: number, toRow: number): T[] {
  const n = instances.length;
  if (n < 2) return [...instances];
  const from = Math.min(Math.max(Math.trunc(fromRow), 0), n - 1);
  const to = Math.min(Math.max(Math.trunc(toRow), 0), n - 1);
  if (from === to) return [...instances];
  const display = rowsOf(instances);
  const moved = display.splice(from, 1)[0];
  if (moved === undefined) return [...instances];
  display.splice(to, 0, moved);
  return display.reverse();
}

/** 鼠标 y（相对行区顶边）落在第几行：按行高四舍五入，夹在 [0, count-1]。 */
export function rowAtY(y: number, rowH: number, count: number): number {
  if (count <= 1 || !(rowH > 0)) return 0;
  const row = Math.floor((y + rowH / 2) / rowH);
  return Math.min(Math.max(row, 0), count - 1);
}

export interface RowBand {
  readonly top: number;
  readonly bottom: number;
}

/**
 * 竖向拖动脱轨后「松手吸回最近行」：按每一行在屏幕上的实际纵向带（行高可能因并行动作不同）
 * 取离鼠标最近的一行；落在行内优先该行，越界夹在首/尾行。空数组返回 0。
 */
export function nearestRowBandIndex(bands: readonly RowBand[], clientY: number): number {
  if (bands.length === 0) return 0;
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < bands.length; i += 1) {
    const band = bands[i];
    if (band === undefined) continue;
    const inside = clientY >= band.top && clientY <= band.bottom;
    const center = (band.top + band.bottom) / 2;
    const distance = inside ? 0 : Math.abs(clientY - center);
    if (distance < bestDistance - 1e-9) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}