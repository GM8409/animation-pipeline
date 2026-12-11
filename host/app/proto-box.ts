// B6c · 造实例时的"摆在正中"：`appear` 的 `x/y` 是**实例原点**，不是盒子中心。
//
// 为什么需要这一步：demo 的 card 是 part.box (0,0,320,200)——原点在盒子左上角。
// 直接把取景中心填进 x/y，新卡就往右下偏了半个盒子（160,100），
// 而 draw 的"新建"落在参考图中心，人一眼就看出来没居中。
// 盒子的权威只有一个：`measureFig`（部件经骨链变换后的包围盒并集），这里不另算一份。
import type { Prototype } from '../../contract/schema/prototype.ts';
import { measureFig } from '../../runtime/interpreters/fig.ts';

/**
 * 静息姿态下，盒子中心相对实例原点的偏移。
 *
 * code / host 引擎的画法在脚本里，量不出盒子 → 返回 (0,0)：
 * 此时 `x/y` 就等于原点上，退化成"原点落在取景中心"，不假装居中。
 */
export function protoCenter(proto: Prototype): { x: number; y: number } {
  if (proto.engine !== 'fig') return { x: 0, y: 0 };
  const box = measureFig(proto, {});
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}
