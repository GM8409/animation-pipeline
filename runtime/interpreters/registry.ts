// B1 · 引擎登记：`proto.json` 的 engine → 把文档变成素材的那一个函数
//
// 只有这里知道"有哪几种引擎"。渲染器只知道 `Material`，不知道 engine 这个字符串，
// 所以加一种引擎 = 加一个分支 + 一份 `interpreters/xxx.ts`，不动渲染器。
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { Material } from '../../contract/types.ts';
import { createFig } from './fig.ts';

/**
 * 加载期就拒绝：没实现的引擎不许"先跑起来再说"（D1）。
 * 报错点在这里，比让一帧画到一半再抛好查得多。
 */
export function createMaterial(proto: Prototype): Material {
  switch (proto.engine) {
    case 'fig':
      return createFig(proto);
    case 'code':
      throw new Error(
        `原型 "${proto.kind}" 是 engine:"code"：程序化引擎在 B2（arch-1.6 H5）。`,
      );
    case 'host':
      throw new Error(
        `原型 "${proto.kind}" 是 engine:"host"：外部合成器在 B6（arch-0 A13）。`,
      );
  }
}
