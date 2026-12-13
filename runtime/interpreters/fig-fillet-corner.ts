// 圆角的单角几何（draw `fillet.js` 的 `ringOrient` / `filletCorner`）。
// 与拓扑 / 面环无关，只吃三个点；凸角切料、凹角补料，θ≈180° 退化成沿边插点。
type Pt = readonly [number, number];

/** 环走向：+1 / -1，用来区分凸角与凹角。 */
export function ringOrient(pts: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum >= 0 ? 1 : -1;
}

/**
 * 单个角点圆角：返回替换 `cur` 的坐标序列（p1 + 弧采样 + p2）；`null` = 这个角不圆。
 */
export function filletCorner(prev: Pt, cur: Pt, next: Pt, pct: number, segs: number | null): [number, number][] | null {
  let ux = prev[0] - cur[0];
  let uy = prev[1] - cur[1];
  let vx = next[0] - cur[0];
  let vy = next[1] - cur[1];
  const l1 = Math.hypot(ux, uy);
  const l2 = Math.hypot(vx, vy);
  if (l1 < 1e-9 || l2 < 1e-9) return null;
  ux /= l1; uy /= l1;
  vx /= l2; vy /= l2;
  const dot = Math.max(-1, Math.min(1, ux * vx + uy * vy));
  const k = Math.max(0, Math.min(50, pct)) / 100;
  if (k <= 0) return null;
  const segN = Math.max(0, Math.min(32, Math.round(segs ?? 4)));
  const d = k * Math.min(l1, l2);
  if (d < 1e-9) return null;
  const p1: [number, number] = [cur[0] + ux * d, cur[1] + uy * d];
  const p2: [number, number] = [cur[0] + vx * d, cur[1] + vy * d];
  if (dot < -0.999999) {
    const line: [number, number][] = [p1];
    for (let s = 1; s <= segN; s++) {
      const t = s / (segN + 1);
      line.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
    }
    line.push(p2);
    return line;
  }
  const half = Math.acos(dot) / 2;
  let bx = ux + vx;
  let by = uy + vy;
  const bl = Math.hypot(bx, by);
  if (half < 1e-4 || bl < 1e-9 || Math.cos(half) < 1e-6) return null;
  bx /= bl; by /= bl;
  const ox = cur[0] + bx * (d / Math.cos(half));
  const oy = cur[1] + by * (d / Math.cos(half));
  const r = d * Math.tan(half);
  const a1 = Math.atan2(p1[1] - oy, p1[0] - ox);
  const a2 = Math.atan2(p2[1] - oy, p2[0] - ox);
  let sweep = a2 - a1;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  const out: [number, number][] = [p1];
  for (let t = 1; t <= segN; t++) {
    const angle = a1 + sweep * (t / (segN + 1));
    out.push([ox + Math.cos(angle) * r, oy + Math.sin(angle) * r]);
  }
  out.push(p2);
  return out;
}
