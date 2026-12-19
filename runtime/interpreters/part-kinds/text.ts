// text 画法在运行时注册表里的处理项（排版绘制 / 色板 / 盒）。
import { layoutText } from '../text-layout.ts';
import { round6 } from '../../round.ts';
import type { PartKindDef, PartOf, RuntimeAbilities } from './types.ts';

type TextPart = PartOf<'text'>;

const isWide = (ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0;
  return (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
};

/** 没有 `measureText` 的记录器/离屏环境才走这里：宽字符 1em、窄字符 0.5em。 */
const approxWidth = (text: string, fontSize: number): number =>
  Array.from(text).reduce((sum, ch) => sum + (isWide(ch) ? fontSize : fontSize * 0.5), 0);

function draw(part: TextPart, raster: Parameters<PartKindDef<'text'>['draw']>[1], label: string | undefined): void {
  const paint = part.paint;
  const text = label ?? paint.text;
  if (text === '') return;
  const font = `${paint.fontSize}px sans-serif`;
  const measure = (line: string, fontSize: number): number =>
    raster.measureText?.(line, `${fontSize}px sans-serif`) ?? approxWidth(line, fontSize);
  const layout = layoutText({
    text,
    box: { w: part.box.w, h: part.box.h },
    fontSize: paint.fontSize,
    measure,
    align: paint.align ?? 'left',
    vertical: 'middle',
    wrap: 'box',
    overflow: 'clip',
  });
  const align = paint.align ?? 'left';
  for (const line of layout.lines) {
    const x = align === 'center'
      ? part.box.x + line.x + line.width / 2
      : align === 'right'
        ? part.box.x + line.x + line.width
        : part.box.x + line.x;
    raster.text(line.text, x, part.box.y + line.y + layout.lineHeight / 2, {
      align,
      font,
      color: paint.fill ?? '#000000',
    });
  }
}

function abilities(_part: TextPart): RuntimeAbilities {
  return {
    geometry: false,
    mesh: false,
    brushEdit: false,
    strokes: false,
    strokeOnly: false,
    weights: false,
    texture: false,
    rebox: true,
    rotate: false,
    scale: false,
    style: false,
    palette: true,
  };
}

export const textKind: PartKindDef<'text'> = {
  abilities,
  draw,
  palette: {
    hasToken: (paint, isToken) => isToken(paint.fill),
    resolve: (paint, color) => ({ ...paint, fill: color(paint.fill) }),
  },
  strokes: null,
  rebox: (paint) => paint,
  rotate: null,
  scale: null,
  style: null,
  points: null,
  texture: null,
  bake: (part, dx, dy) => ({
    box: { ...part.box, x: round6(part.box.x + dx), y: round6(part.box.y + dy) },
    paint: part.paint,
  }),
};