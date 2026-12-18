// B6c · 造实例时的"摆在正中"：`appear` 的 `x/y` 是**实例原点**，不是盒子中心。
//
// 为什么需要这一步：demo 的 card 是 part.box (0,0,320,200)——原点在盒子左上角。
// 直接把取景中心填进 x/y，新卡就往右下偏了半个盒子（160,100），
// 而 draw 的"新建"落在参考图中心，人一眼就看得出来没居中。
// 盒子的权威只有一个：`measureFig`（部件经骨链变换后的包围盒并集），这里不另算一份。
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { measureFig } from '../../runtime/interpreters/fig.ts';

/**
 * 静息姿态下，原型局部坐标系里的包围盒（相对实例原点）。
 *
 * code / host 引擎的画法在脚本里，量不出盒子 → 返回 null：
 * 调用方退化成"原点落在目标中心、不缩放"，不假装知道尺寸。
 */
export function protoBox(proto: Prototype): Box | null {
  if (proto.engine !== 'fig') return null;
  return measureFig(proto, {});
}

/** 盒子中心相对实例原点的偏移。 */
export function protoCenter(proto: Prototype): { x: number; y: number } {
  const box = protoBox(proto);
  if (box === null) return { x: 0, y: 0 };
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}