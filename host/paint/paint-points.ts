// B8k · 绘画台编辑态的点命中（纯函数，画布只负责把指针换成素材坐标）
//
// 与 draw 的 `edit.js:vertexAt` 同一条判据：屏幕 8px 内取最近的点，不是"点进包围盒"。
// 拖点的数据改动在 `editPartOf({k:'points'})`；这里只回答"点到哪个点"和"挪完是什么样"。

/** 最近的点的下标；`tol` 是素材局部单位（画布传 8 / scale）。 */
export function hitPoint(points: readonly { readonly x: number; readonly y: number }[], point: { readonly x: number; readonly y: number }, tol: number): number {
  let best = -1;
  let bestD = tol;
  points.forEach((item, index) => {
    const d = Math.hypot(item.x - point.x, item.y - point.y);
    if (d <= bestD) {
      best = index;
      bestD = d;
    }
  });
  return best;
}

/** 只挪第 `index` 个点；其余点保持快照原值（draw 的 `dragVerts` 也是从 `pts0` 重算，不叠加误差）。 */
export function movedPoint(points: readonly (readonly [number, number])[], index: number, dx: number, dy: number): [number, number][] {
  return points.map(([x, y], i): [number, number] => (i === index ? [x + dx, y + dy] : [x, y]));
}
