// 场景查找：按原型 kind 找它的文件与内容。
//
// 不变量只在这里写一次：`scene.prototypes` 只有内容、没有路径；路径在 `project.prototypes` 里，
// 两者同序（writer/read.mjs 按那张表逐份读、逐一 push）。
import type { Prototype } from '../contract/schema/prototype.ts';

export function findProto(
  scene: { prototypes: readonly Prototype[]; project: { prototypes: string[] } },
  kind: string,
): { proto: Prototype; path: string } | null {
  const index = scene.prototypes.findIndex((proto) => proto.kind === kind);
  const path = scene.project.prototypes[index];
  const proto = scene.prototypes[index];
  if (index < 0 || path === undefined || proto === undefined) return null;
  return { proto, path };
}