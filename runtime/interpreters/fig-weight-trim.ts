// 逐点权重表（`wts`）的点表对齐：圆角插点 / 压点后拉长删行，删点时整行去掉。
// 从 `fig-part.ts` 切出来只为把那个文件压回 400 行硬线；这里只改 `wts`，不碰几何。
import type { FigProto } from '../../contract/schema/fig.ts';

/** 圆角会追加弧点、压掉角点：`wts` 先按"旧行 + 新点全 null"拉长，再按被压掉的旧索引删行。 */
export function refitWts(proto: FigProto, partId: string, drop: readonly number[], added: number): FigProto {
  if (added === 0 && drop.length === 0) return proto;
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined) return proto;
  const gone = new Set(drop);
  const rows = [...target.wts, ...Array.from({ length: added }, () => null)].filter((_row, i) => !gone.has(i));
  const keep = rows.length > 0 && rows.some((row) => row !== null);
  const parts = proto.parts.map((part) => {
    if (part.id !== partId) return part;
    const { wts: _old, ...rest } = part;
    return keep ? { ...rest, wts: rows } : rest;
  });
  return { ...proto, parts };
}

/** 删点时逐点权重表跟着删行（draw `meshDeletePoint` 同口径）；删空了就整项去掉。 */
export function trimDroppedWts(proto: FigProto, partId: string, dropped: readonly number[]): FigProto {
  const target = proto.parts.find((part) => part.id === partId);
  if (target?.wts === undefined || dropped.length === 0) return proto;
  const drop = new Set(dropped);
  const wts = target.wts.filter((_row, i) => !drop.has(i));
  const keep = wts.length > 0 && wts.some((row) => row !== null);
  const parts = proto.parts.map((part) => {
    if (part.id !== partId) return part;
    const { wts: _old, ...rest } = part;
    return keep ? { ...rest, wts } : rest;
  });
  return { ...proto, parts };
}
