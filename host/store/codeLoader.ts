// B3b · 工程里的 `code.js` 加载器（`engine:'code'` 的唯一来源）
//
// runtime 不碰文件系统（层门禁），所以"读文件"这件事必须由宿主做完再交进去。
// play 与 app 用的是同一份实现：dev 下经 vite 的 `/@fs/` 取源码，blob 里 `import()`。
//
// `code.js` 不许 import 任何东西（加载期门禁保证），所以 blob 里不会缺依赖。
import type { MaterialDeps } from '../../runtime/interpreters/registry.ts';

export function createCodeLoader(root: string): NonNullable<MaterialDeps['loadCode']> {
  const base = root.replace(/\\/g, '/');
  return async (file) => {
    const url = `/@fs/${encodeURI(base)}/${file}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`取不到 ${file}（${response.status}）：${url}`);
    const source = await response.text();
    const blob = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try {
      const module = (await import(/* @vite-ignore */ blob)) as { default: unknown };
      return { source, module: module.default };
    } finally {
      URL.revokeObjectURL(blob);
    }
  };
}
