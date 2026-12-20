// 角度换算的公共小工具：实例画布拖拽与运行时量盒必须共用同一口径（度、屏幕 y 向下顺时针为正）。
export const DEG = Math.PI / 180;

/** 归一化到 (-180, 180]，保留 4 位小数，避免 359.9999 / -180 之类的尾巴进数据。 */
export function normDeg(deg: number): number {
  let value = deg % 360;
  if (value > 180) value -= 360;
  if (value <= -180) value += 360;
  return Math.round(value * 10000) / 10000;
}