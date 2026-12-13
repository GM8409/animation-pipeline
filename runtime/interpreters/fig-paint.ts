// B8l · 非蒙干部件的落笔（path / text / media，以及没有逐点权重的几何）
//
// 从 `fig.ts` 切出来只为压 400 行硬线；它仍在 `runtime/interpreters/` 下，是解释器私有区。
// 几何实例的蒙皮 mesh 不在这里：那条路由 `drawFig` 按蒙皮后的点直接画。
import type { Raster } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { shapeMeshOf } from './fig-shape.ts';
import { layoutText } from './text-layout.ts';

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

/** 文本画法：先排版，再逐行画；`fontSize` 是排版量，box 只决定换行与锚点。 */
function paintText(part: Part, raster: Raster, text: string): void {
  const paint = part.paint;
  if (paint.type !== 'text') return;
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

/** 画一个已经处在骨帧里的部件。 */
export function paintFramePart(part: Part, raster: Raster, label: string | undefined): void {
  const paint = part.paint;
  const box = part.box;

  switch (paint.type) {
    case 'shape':
      if (paint.path === undefined) {
        const mesh = shapeMeshOf(part);
        if (mesh === null) return;
        raster.mesh(mesh.points, mesh.faces, mesh.wires, {
          fill: paint.fill ?? '#000000',
          stroke: paint.stroke,
          lineWidth: paint.lineWidth,
        });
        return;
      }
      raster.path(paint.path, { fill: paint.fill, stroke: paint.stroke, lineWidth: paint.lineWidth });
      return;
    case 'text': {
      // 实例级文案（`type` 写的 content）优先；没写就用原型自己的（静态文案）。
      // `undefined` 与 `''` 是两件事：前者"没覆盖"，后者"明确画空"。
      paintText(part, raster, label ?? paint.text);
      return;
    }
    default:
      // media 在 createFig 就被拒了；走到这里说明有人绕过了那份检查。
      throw new Error(`部件 "${part.id}" 是 media 画法：B1 的 fig 解释器拿不到像素`);
  }
}
