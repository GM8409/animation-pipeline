// B8l · 非蒙干部件的落笔（path / text / media，以及没有逐点权重的几何）
//
// 从 `fig.ts` 切出来只为压 400 行硬线；它仍在 `runtime/interpreters/` 下，是解释器私有区。
// 几何实例的蒙皮 mesh 不在这里：那条路由 `drawFig` 按蒙皮后的点直接画。
import type { Raster } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { shapeMeshOf } from './fig-shape.ts';
import { paintTexturedMesh } from './fig-texture.ts';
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

/**
 * 一笔：整条折线拼成一条 SVG path 一次描边（draw `drawStrokeList`：一笔一次 beginPath/stroke）。
 * 逐段 stroke 会让每段平头收尾，转角处两条线段之间露楔形缺口；path 一次描边由
 * `raster2d` 给 round lineJoin / lineCap，转角与笔首都连续。浓度逐笔设、用完立刻还原。
 */
function strokeD(points: readonly (readonly [number, number])[]): string {
  if (points.length === 0) return '';
  const d = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
  const [x0, y0] = points[0]!;
  if (points.every(([x, y]) => x === x0 && y === y0)) return `${d} L ${x0 + 0.001} ${y0}`;
  return d;
}

function paintStroke(raster: Raster, stroke: { readonly points: readonly (readonly [number, number])[]; readonly color: string; readonly width: number; readonly alpha?: number }): void {
  raster.save();
  if (stroke.alpha !== undefined && stroke.alpha !== 1) raster.alpha(stroke.alpha);
  raster.path(strokeD(stroke.points), { stroke: stroke.color, lineWidth: stroke.width });
  raster.restore();
}

type StrokeOp = {
  readonly color: string;
  readonly width: number;
  readonly alpha?: number;
  readonly erase?: true;
  readonly points: readonly (readonly [number, number])[];
};

/**
 * 有序笔迹 + 橡皮掩码：没有 erase 时直接逐笔描到主画布；有 erase 时把这件笔迹单独画进隔离层，
 * 擦除笔在隔离层里 destination-out，合回来时只挖掉这件自己的颜料，不会伤到背景/别的部件。
 * 后面的颜料笔按数组顺序还能把洞盖回来。
 */
function paintStrokeOps(raster: Raster, strokes: readonly StrokeOp[]): void {
  const hasErase = strokes.some((stroke) => stroke.erase === true);
  if (!hasErase) {
    for (const stroke of strokes) paintStroke(raster, stroke);
    return;
  }
  if (raster.isolate === undefined || raster.cutPath === undefined) {
    throw new Error('当前 Raster 未实现 isolate/cutPath：无法渲染擦除掩码（不能静默丢掉挖洞）');
  }
  raster.isolate((layer) => {
    const cutPath = layer.cutPath;
    if (cutPath === undefined) throw new Error('当前 Raster 的 isolate 临时层未实现 cutPath：无法渲染擦除掩码');
    for (const stroke of strokes) {
      if (stroke.erase === true) {
        cutPath.call(layer, strokeD(stroke.points), stroke.width);
      } else {
        paintStroke(layer, stroke);
      }
    }
  });
}

/** 画一个已经处在骨帧里的部件。 */
export function paintFramePart(part: Part, raster: Raster, label: string | undefined): void {
  const paint = part.paint;
  const box = part.box;

  switch (paint.type) {
    case 'shape':
      if (paint.path === undefined) {
        const mesh = shapeMeshOf(part);
        if (mesh !== null) {
          if (paint.texture === undefined) {
            raster.mesh(mesh.points, mesh.faces, mesh.wires, {
              fill: paint.fill ?? '#000000',
              stroke: paint.stroke,
              lineWidthPx: paint.lineWidth ?? 1,
            });
          } else {
            // 位图纹理先压在填色上，再补样式描边 / 线框；手绘笔迹仍在下面单独按矢量画。
            raster.mesh(mesh.points, mesh.faces, mesh.wires, { fill: paint.fill ?? '#000000' });
            paintTexturedMesh(raster, part, mesh.points, mesh.points, mesh.faces, { includeStrokes: false }, mesh.tris);
            raster.mesh(mesh.points, mesh.faces, mesh.wires, {
              fill: 'transparent',
              stroke: paint.stroke,
              lineWidthPx: paint.lineWidth ?? 1,
            });
          }
        }
      } else {
        raster.path(paint.path, { fill: paint.fill, stroke: paint.stroke, lineWidthPx: paint.lineWidth ?? 1 });
      }
      // 几何实例上的附加笔迹（M2-02）：压在几何之上画，不参与拓扑。
      paintStrokeOps(raster, paint.strokes ?? []);
      return;
    case 'text': {
      // 实例级文案（`type` 写的 content）优先；没写就用原型自己的（静态文案）。
      // `undefined` 与 `''` 是两件事：前者"没覆盖"，后者"明确画空"。
      paintText(part, raster, label ?? paint.text);
      return;
    }
    case 'paint': {
      // 笔迹存在盒局部坐标（`makeStrokePart` 已减过盒原点）：这里先把原点补回来再画。
      raster.save();
      raster.translate(box.x, box.y);
      paintStrokeOps(raster, paint.strokes);
      raster.restore();
      return;
    }
    default:
      // media 在 createFig 就被拒了；走到这里说明有人绕过了那份检查。
      throw new Error(`部件 "${part.id}" 是 media 画法：B1 的 fig 解释器拿不到像素`);
  }
}
