// B8l · 非蒙干部件的落笔入口：按画法查运行时 part-kind 注册表，具体分支在 `part-kinds/*`。
//
// 几何实例的蒙皮 mesh 不在这里：那条路由 `drawFig` 按蒙皮后的点直接画（`raster.mesh`）。
import type { Raster } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { partKindOf } from './part-kind.ts';

/** 画一个已经处在骨帧里的部件。 */
export function paintFramePart(part: Part, raster: Raster, label: string | undefined): void {
  partKindOf(part.paint).draw(part, raster, label);
}