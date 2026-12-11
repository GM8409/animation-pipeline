// B1 · 引擎登记：`proto.json` 的 engine → 把文档变成素材的那一个函数
//
// 只有这里知道"有哪几种引擎"。渲染器只知道 `Material`，不知道 engine 这个字符串，
// 所以加一种引擎 = 加一个分支 + 一份 `interpreters/xxx.ts`，不动渲染器。
//
// 为什么是 async：`code` 要加载工程里的 `code.js`，dev 走动态 `import()`。
// 为了不让 fig 也变成"同步一把、异步一把"两条路，整个入口统一 async。
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { Material } from '../../contract/types.ts';
import { createFig } from './fig.ts';
import { loadCode } from './code.ts';
import type { CodeLoader } from './code.ts';

export interface MaterialDeps {
  /** `engine: 'code'` 的加载器。文件系统归 writer，runtime 只收这一份回调（层门禁）。 */
  readonly loadCode?: CodeLoader;
}

/**
 * 加载期就拒绝：没实现的引擎不许"先跑起来再说"（D1）。
 * 报错点在这里，比让一帧画到一半再抛好查得多。
 */
export async function createMaterial(proto: Prototype, deps: MaterialDeps = {}): Promise<Material> {
  switch (proto.engine) {
    case 'fig':
      return createFig(proto);
    case 'code': {
      const load = deps.loadCode;
      if (load === undefined) {
        throw new Error(
          `原型 "${proto.kind}" 是 engine:"code"，但没给加载器：` +
            'code.js 由 writer 读出来（dev 用 import()，产物期内联），runtime 不碰文件系统',
        );
      }
      return await loadCode(proto, load);
    }
    case 'host':
      throw new Error(
        `原型 "${proto.kind}" 是 engine:"host"：外部合成器在 B6（arch-0 A13）。`,
      );
  }
}
