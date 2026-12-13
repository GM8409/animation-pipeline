// 色板（M3-06，抄 draw `core.js` 的 `PALETTE` + `colorOf` + `doc/normalize.js` 的默认回填）。
//
// draw 的口径只有一句：`colorOf(token)` 读 `state.project.palette`，命中就换色值、没命中原样返回。
// token 是**字符串**，不是第二套颜色字段——`paint.fill` / `paint.stroke` / `stroke.color` 里
// 既能放 `#7aa2ff`，也能放 `blue`。渲染前在一处把它们换掉，画布与产物才是同一份颜色。
import type { FigProto } from '../../contract/schema/fig.ts';

/** 新建素材的默认可色板（draw `core.js:63` 的十个，一个不改）。 */
export const PALETTE: Readonly<Record<string, string>> = {
  ink: '#1c2431',
  line: '#1c2431',
  skin: '#f4d6c2',
  skinDk: '#dfb6a0',
  white: '#ffffff',
  blue: '#7fb6e0',
  blue2: '#5b93c9',
  ice: '#dff3ff',
  navy: '#2f4d6e',
  navy2: '#3f5f82',
};

/** 工程色板 = 默认值打底 + 原型里的 `palette` 覆盖（draw `normalize.js` 同口径）。 */
export function paletteOf(proto: { readonly palette?: Readonly<Record<string, string>> }): Record<string, string> {
  return { ...PALETTE, ...(proto.palette ?? {}) };
}

/** token → 色值；不是 token 就原样返回（`undefined` 保持 `undefined`，不造 `#000`）。 */
export function colorOf(palette: Readonly<Record<string, string>>, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return palette[value] ?? value;
}

/** 这份原型里有没有 token：V 之前先扫一遍，没人用 token 就不复制（零拷贝是常态）。 */
function hasToken(proto: FigProto, palette: Readonly<Record<string, string>>): boolean {
  const is = (value: string | undefined): boolean => value !== undefined && palette[value] !== undefined && palette[value] !== value;
  return proto.parts.some((part) => {
    const paint = part.paint;
    if (paint.type === 'shape') return is(paint.fill) || is(paint.stroke) || (paint.strokes ?? []).some((stroke) => is(stroke.color));
    if (paint.type === 'paint') return paint.strokes.some((stroke) => is(stroke.color));
    if (paint.type === 'text') return is(paint.fill);
    return false;
  });
}

/** 把这份原型里的 token 都换成色值（逐件换 paint，不动任何几何）。 */
function resolve(proto: FigProto, palette: Readonly<Record<string, string>>): FigProto {
  const strokes = <T extends { readonly color: string }>(list: readonly T[]): T[] =>
    list.map((stroke) => ({ ...stroke, color: colorOf(palette, stroke.color) ?? stroke.color }));
  const parts = proto.parts.map((part) => {
    const paint = part.paint;
    if (paint.type === 'shape') {
      const next = { ...paint, fill: colorOf(palette, paint.fill), stroke: colorOf(palette, paint.stroke) };
      return { ...part, paint: paint.strokes === undefined ? next : { ...next, strokes: strokes(paint.strokes) } };
    }
    if (paint.type === 'paint') return { ...part, paint: { ...paint, strokes: strokes(paint.strokes) as typeof paint.strokes } };
    if (paint.type === 'text') return { ...part, paint: { ...paint, fill: colorOf(palette, paint.fill) } };
    return part;
  });
  return { ...proto, parts };
}

/** 换色缓存：`drawFig` 逐帧调用，原型对象在两次编辑之间是同一个（编辑都返回新对象）。 */
const CACHE = new WeakMap<FigProto, { readonly key: string; readonly proto: FigProto }>();

/**
 * 取"已经换好色"的原型。没人用 token 时返回原对象（零拷贝）；
 * 用了才复制，并按「原型对象 + 色板快照」缓存，播放时不会每帧重建。
 */
export function paintedProto(proto: FigProto): FigProto {
  const key = proto.palette === undefined ? '' : JSON.stringify(proto.palette);
  const hit = CACHE.get(proto);
  if (hit !== undefined && hit.key === key) return hit.proto;
  const palette = paletteOf(proto);
  const out = hasToken(proto, palette) ? resolve(proto, palette) : proto;
  CACHE.set(proto, { key, proto: out });
  return out;
}
