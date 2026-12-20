// 程序化素材（engine:'code'）的源码门禁（H5：与 arch-6 ④ 同一张规则表）。
//
// 放在 contract：runtime 的加载期校验、writer 的注册落盘、host 的导出 / agent 工具、
// tools 的产物编译都吃同一份规则表（一份事实一处定义），且 contract 不依赖任何层。
//
// 扫的是**去注释后**的源码：注释里写"不用 Math.random"是解释，不是违规。
// 去注释是启发式的（字符串里出现 `//` 会误伤），够用：这是门禁不是解析器，
// 误报的代价是让人把代码写清楚，漏报的代价是 `callHash` 在某些 t 上漂。
export function assertCodeSource(source: string, kind: string): void {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const forbidden: [RegExp, string][] = [
    [/\bMath\s*\.\s*random\b/, 'Math.random'],
    [/\bDate\s*\.\s*now\b/, 'Date.now'],
    [/\bnew\s+Date\b/, 'new Date'],
    [/\bperformance\s*\.\s*now\b/, 'performance.now'],
    [/\bdocument\b/, 'document'],
    [/\bwindow\b/, 'window'],
    [/^\s*import\b/m, 'import（code.js 是纯 ESM，不许 import 任何东西）'],
    [/\bimport\s*\(/, '动态 import'],
    [/\brequire\s*\(/, 'require'],
  ];
  for (const [pattern, name] of forbidden) {
    if (pattern.test(stripped)) {
      throw new Error(
        `原型 "${kind}" 的 code.js 用了 ${name}：` +
          '素材只能读入参（box / spec），读时钟与随机就破 D10 的"同 t 同 hash"',
      );
    }
  }
}