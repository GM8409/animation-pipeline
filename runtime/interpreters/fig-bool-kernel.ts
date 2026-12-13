// B8o · 多边形布尔内核（逐字移植 draw `src/lib/geom/bool.js`，去掉全局命名空间）
//
// A / B 都是「环数组」：外环 + 若干洞环。做法是线段分割 + 中点内外分类 + 串环；
// 与 draw 同一条限制：重合边不保证稳定，需要精确重合时先轻微错开。
// 这是解释器私有的几何小件，不放 lib/ 共享层。
import { pointInPoly } from './fig-poly.ts';
import type { Pt } from './fig-poly.ts';

export type BoolOp = 'union' | 'intersect' | 'diff';
export type Ring = readonly Pt[];

interface Frag {
  readonly a: Pt;
  readonly b: Pt;
}

const EPS = 1e-9;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function insideRings(rings: readonly Ring[], x: number, y: number): boolean {
  let odd = false;
  for (const ring of rings) if (pointInPoly([x, y], ring)) odd = !odd;
  return odd;
}

function allPoints(rings: readonly Ring[]): Pt[] {
  const out: Pt[] = [];
  for (const ring of rings) out.push(...ring);
  return out;
}

function segInt(p1: Pt, p2: Pt, q1: Pt, q2: Pt, eps: number): { t: number; x: number; y: number } | null {
  const rx = p2[0] - p1[0];
  const ry = p2[1] - p1[1];
  const sx = q2[0] - q1[0];
  const sy = q2[1] - q1[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-14) return null;

  const qpx = q1[0] - p1[0];
  const qpy = q1[1] - p1[1];
  let t = (qpx * sy - qpy * sx) / den;
  const u = (qpx * ry - qpy * rx) / den;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
  t = clamp01(t);
  return { t, x: p1[0] + rx * t, y: p1[1] + ry * t };
}

/** 把 ring 的每条边按与 otherRings 的交点切开。 */
function splitRing(ring: Ring, otherRings: readonly Ring[], eps: number): Frag[] {
  const frags: Frag[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const ts: number[] = [];
    for (const other of otherRings) {
      other.forEach((q, k) => {
        const hit = segInt(a, b, q, other[(k + 1) % other.length]!, eps);
        if (hit !== null && hit.t > 1e-9 && hit.t < 1 - 1e-9) ts.push(hit.t);
      });
    }
    ts.sort((m, n) => m - n);
    const uniq: number[] = [];
    for (const t of ts) {
      if (uniq.length === 0 || Math.abs(t - uniq[uniq.length - 1]!) > 1e-7) uniq.push(t);
    }
    let prev = a;
    for (const t of uniq) {
      const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      frags.push({ a: prev, b: p });
      prev = p;
    }
    frags.push({ a: prev, b });
  });
  return frags;
}

const rev = (frag: Frag): Frag => ({ a: frag.b, b: frag.a });

const same = (p: Pt, q: Pt, tol: number): boolean =>
  Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;

function chain(frags: readonly Frag[], tol: number): Pt[][] {
  const left = frags.slice();
  const loops: Pt[][] = [];
  while (left.length > 0) {
    const start = left.shift()!;
    const pts: Pt[] = [start.a, start.b];
    let cur = start.b;
    let guard = 0;
    while (!same(cur, pts[0]!, tol) && guard++ < 20000) {
      const idx = left.findIndex((frag) => same(frag.a, cur, tol));
      if (idx < 0) break;
      const frag = left.splice(idx, 1)[0]!;
      pts.push(frag.b);
      cur = frag.b;
    }
    if (same(cur, pts[0]!, tol) && pts.length >= 4) {
      pts.pop();
      loops.push(pts);
    }
  }
  return loops;
}

/** 有向面积（与 draw `G.area` 同符号）。 */
export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** 外环给正面积、洞给负面积，交给 nonzero 填充。 */
function orient(rings: Pt[][]): Pt[][] {
  rings.forEach((ring, i) => {
    if (ring.length < 3) return;
    let depth = 0;
    rings.forEach((other, j) => {
      if (i !== j && pointInPoly(ring[0]!, other)) depth += 1;
    });
    const wantPositive = depth % 2 === 0;
    if ((signedArea(ring) > 0) !== wantPositive) ring.reverse();
  });
  return rings;
}

/** 输入环可能正反不一：先统一成「外环正、洞负」，否则串环会在交点处断掉。 */
function normalize(rings: readonly Ring[]): Pt[][] {
  const out = rings.map((ring) => ring.slice());
  out.forEach((ring, i) => {
    let depth = 0;
    out.forEach((other, j) => {
      if (i !== j && pointInPoly(ring[0]!, other)) depth += 1;
    });
    const positive = depth % 2 === 0;
    if ((signedArea(ring) > 0) !== positive) ring.reverse();
  });
  return out;
}

function bboxOf(points: readonly Pt[]): { w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return Number.isFinite(x0) ? { w: x1 - x0, h: y1 - y0 } : { w: 0, h: 0 };
}

function anyHit(A: readonly Ring[], B: readonly Ring[], eps: number): boolean {
  for (const ringA of A) {
    for (let j = 0; j < ringA.length; j += 1) {
      const a = ringA[j]!;
      const b = ringA[(j + 1) % ringA.length]!;
      for (const ringB of B) {
        for (let k = 0; k < ringB.length; k += 1) {
          if (segInt(a, b, ringB[k]!, ringB[(k + 1) % ringB.length]!, eps) !== null) return true;
        }
      }
    }
  }
  return false;
}

/** 布尔主函数：入参与 draw 一样是环数组，返回方向归一化后的环。 */
export function boolRings(A0: readonly Ring[], B0: readonly Ring[], op: BoolOp): Ring[] {
  const A = normalize(A0.filter((ring) => ring.length >= 3));
  const B = normalize(B0.filter((ring) => ring.length >= 3));
  if (A.length === 0) return op === 'union' ? B : [];
  if (B.length === 0) return op === 'intersect' ? [] : A;

  const box = bboxOf(allPoints([...A, ...B]));
  const diag = Math.hypot(box.w, box.h) || 1;
  const eps = Math.max(1e-9, diag * 1e-7);
  const tol = Math.max(1e-7, diag * 1e-6);
  const aInB = insideRings(B, A[0]![0]![0], A[0]![0]![1]);
  const bInA = insideRings(A, B[0]![0]![0], B[0]![0]![1]);

  if (!anyHit(A, B, eps)) {
    if (op === 'union') {
      if (aInB) return B;
      if (bInA) return A;
      return [...A, ...B];
    }
    if (op === 'intersect') {
      if (aInB) return A;
      if (bInA) return B;
      return [];
    }
    if (aInB) return [];
    if (bInA) return orient([...A, [...B[0]!].reverse()]);
    return A;
  }

  const frags: Frag[] = [];
  for (const ring of A) frags.push(...splitRing(ring, B, eps));
  const fragB: Frag[] = [];
  for (const ring of B) fragB.push(...splitRing(ring, A, eps));

  const kept: Frag[] = [];
  for (const frag of frags) {
    const mid: Pt = [(frag.a[0] + frag.b[0]) / 2, (frag.a[1] + frag.b[1]) / 2];
    const inB = insideRings(B, mid[0], mid[1]);
    if (op === 'union' && !inB) kept.push(frag);
    else if (op === 'intersect' && inB) kept.push(frag);
    else if (op === 'diff' && !inB) kept.push(frag);
  }
  for (const frag of fragB) {
    const mid: Pt = [(frag.a[0] + frag.b[0]) / 2, (frag.a[1] + frag.b[1]) / 2];
    const inA = insideRings(A, mid[0], mid[1]);
    if (op === 'union' && !inA) kept.push(frag);
    else if (op === 'intersect' && inA) kept.push(frag);
    else if (op === 'diff' && inA) kept.push(rev(frag));
  }
  return orient(chain(kept, tol));
}

export const BOOL_EPS = EPS;
