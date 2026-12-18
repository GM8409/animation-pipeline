// 逐点权重表（`wts`）的点表对齐：圆角插点 / 压点后拉长删行，细分与插点按位置插行，删点时整行去掉。
// 这里只改 `wts`，不碰几何。
import type { FigProto, Part } from '../../contract/schema/fig.ts';

type WtsRow = NonNullable<Part['wts']>[number];
type WtsWeight = NonNullable<WtsRow>[number];

/** 圆角会追加弧点、压掉角点：`wts` 先按"旧行 + 新点全 null"拉长，再按被压掉的旧索引删行。 */
export function refitWts(proto: FigProto, partId: string, drop: readonly number[], added: number): FigProto {
  if (added === 0 && drop.length === 0) return proto;
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined) return proto;
  const gone = new Set(drop);
  const rows = [...target.wts, ...Array.from({ length: added }, () => null)].filter((_row, i) => !gone.has(i));
  return withWtsRows(proto, partId, rows);
}

/** 删点时逐点权重表跟着删行（draw `meshDeletePoint` 同口径）；删空了就整项去掉。 */
export function trimDroppedWts(proto: FigProto, partId: string, dropped: readonly number[]): FigProto {
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined || dropped.length === 0) return proto;
  const drop = new Set(dropped);
  const wts = target.wts.filter((_row, i) => !drop.has(i));
  return withWtsRows(proto, partId, wts);
}

/** 边上插一个点：在 `a + 1` 处插一行，权重取两端点的中点混合（端点有一端无权重时抄另一端）。 */
export function insertPointWts(proto: FigProto, partId: string, a: number, b: number): FigProto {
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined) return proto;
  const rows = [...target.wts];
  const pos = Math.min(Math.max(a + 1, 0), rows.length);
  const left = rows[a];
  const right = rows[b];
  rows.splice(pos, 0, blendWts(left, right, 0.5));
  return withWtsRows(proto, partId, rows);
}

/**
 * 边细分插点：按与 `subdivideEdges` 完全相同的顺序和索引平移插入 `n - 1` 行。
 * `edit.from` 重刷时当前 `wts` 对应的是上一版细分结果：先按点坐标把基准点对应的旧行捞回来，
 * 再从基准权重重新插行，避免在已经加过点的表上继续叠。
 */
export function subdivideWts(
  proto: FigProto,
  partId: string,
  currentPoints: readonly (readonly [number, number])[],
  basePoints: readonly (readonly [number, number])[],
  edges: readonly (readonly [number, number])[],
  n: number,
): FigProto {
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined) return proto;
  const rows = baseRowsOf(currentPoints, target.wts, basePoints);
  const segs = Math.round(n);
  if (!Number.isFinite(segs) || segs < 2) return proto;
  const pending = edges.map(([a, b]) => (a < b ? [a, b] : [b, a]) as [number, number]);
  while (pending.length > 0) {
    const [a, b] = pending.shift()!;
    const pos = a + 1;
    const left = rows[a];
    const right = rows[b];
    const added = Array.from({ length: segs - 1 }, (_unused, k) => blendWts(left, right, (k + 1) / segs));
    rows.splice(pos, 0, ...added);
    for (const edge of pending) {
      if (edge[0] >= pos) edge[0] += segs - 1;
      if (edge[1] >= pos) edge[1] += segs - 1;
    }
  }
  return withWtsRows(proto, partId, rows);
}

/** 当前 `wts` 与 `basePoints` 对齐：同形直接复制；否则按点序在 currentPoints 里找每个基准点对应的行。 */
function baseRowsOf(
  currentPoints: readonly (readonly [number, number])[],
  currentRows: NonNullable<Part['wts']>,
  basePoints: readonly (readonly [number, number])[],
): WtsRow[] {
  if (currentPoints.length === basePoints.length && currentPoints.every((point, i) => samePoint(point, basePoints[i]!))) {
    return [...currentRows];
  }
  let cursor = 0;
  return basePoints.map((point) => {
    while (cursor < currentPoints.length && !samePoint(currentPoints[cursor]!, point)) cursor += 1;
    if (cursor >= currentPoints.length) return null;
    const row = currentRows[cursor] ?? null;
    cursor += 1;
    return row;
  });
}

function samePoint(a: readonly [number, number], b: readonly [number, number]): boolean {
  return Math.abs(a[0] - b[0]) <= 1e-9 && Math.abs(a[1] - b[1]) <= 1e-9;
}

/** 两端点权重按 t 线性混合；空行按另一端抄；两端都空保持 null。 */
function blendWts(left: WtsRow | undefined, right: WtsRow | undefined, t: number): WtsRow {
  const l = left ?? null;
  const r = right ?? null;
  if (l === null && r === null) return null;
  if (l === null) return r!.map((weight): WtsWeight => ({ ...weight }));
  if (r === null) return l.map((weight): WtsWeight => ({ ...weight }));
  const table = new Map<string, number>();
  for (const weight of l) table.set(weight.bone, (table.get(weight.bone) ?? 0) + weight.w * (1 - t));
  for (const weight of r) table.set(weight.bone, (table.get(weight.bone) ?? 0) + weight.w * t);
  const entries = [...table.entries()].filter(([, w]) => w > 0);
  const sum = entries.reduce((acc, [, w]) => acc + w, 0);
  if (!(sum > 0)) return null;
  return entries.map(([bone, w]): WtsWeight => ({ bone, w: w / sum }));
}

/** 写回权重表；全空 / 空表就删掉 `wts`（退回主绑定骨刚体口径）。 */
function withWtsRows(proto: FigProto, partId: string, rows: WtsRow[]): FigProto {
  const keep = rows.length > 0 && rows.some((row) => row !== null);
  if (!keep && !proto.parts.some((part) => part.id === partId && part.wts !== undefined)) return proto;
  const parts = proto.parts.map((part) => {
    if (part.id !== partId) return part;
    const { wts: _old, ...rest } = part;
    return keep ? { ...rest, wts: rows } : rest;
  });
  return { ...proto, parts };
}