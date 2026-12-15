// 状态行第三段「耗时」：从回执句里抠出 `（40 ms）` / `(40 ms)`，没有就空着。
//
// 回执格式是"已撤销上一版（35.8 ms）"这类，耗时只在括号尾巴上；状态行不另存一份。
export function msOf(status: string | undefined): string {
  if (status === undefined) return '';
  const match = status.match(/[（(]([\d.]+)\s*ms[）)]/i);
  return match === null ? '' : `${match[1]} ms`;
}
