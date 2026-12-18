// 地址栏参数读取（`?proto=` 等）。空串当没写。
export function urlParamOf(name: string): string | null {
  const value = new URLSearchParams(location.search).get(name);
  return value === null || value === '' ? null : value;
}