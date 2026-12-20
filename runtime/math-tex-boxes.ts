// LaTeX 子集公式的盒子构造：文字原子、行、分数、根号、上下标与极限。
// 所有盒子只暴露 { width, ascent, descent, draw(raster, x, baseline, color) }，与 Raster 解耦。
import type { Raster } from '../contract/types.ts';
import type { MathBox, MathCtx } from './math-tex-types.ts';

export function textAtom(content: string, c: MathCtx, size: number, italic: boolean, stack: string): MathBox {
  const font = `${italic && !c.bold ? 'italic ' : c.bold ? 'bold ' : ''}${size}px ${stack}`;
  return {
    width: c.measure(content, size),
    ascent: size * 0.78,
    descent: size * 0.22,
    draw: (raster, x, baseline, color) => {
      raster.text(content, x, baseline - size * 0.34, { align: 'left', font, color });
    },
  };
}

export const spaceBox = (width: number): MathBox => ({ width, ascent: 0, descent: 0, draw: () => undefined });

export const paddedBox = (box: MathBox, left: number, right: number): MathBox => ({
  width: box.width + left + right,
  ascent: box.ascent,
  descent: box.descent,
  draw: (raster, x, baseline, color) => box.draw(raster, x + left, baseline, color),
});

export function rowBox(items: readonly MathBox[]): MathBox {
  if (items.length === 0) return spaceBox(0);
  let width = 0;
  let ascent = 0;
  let descent = 0;
  for (const item of items) {
    width += item.width;
    ascent = Math.max(ascent, item.ascent);
    descent = Math.max(descent, item.descent);
  }
  return {
    width,
    ascent,
    descent,
    draw: (raster, x, baseline, color) => {
      let cx = x;
      for (const item of items) {
        item.draw(raster, cx, baseline, color);
        cx += item.width;
      }
    },
  };
}

export function fracBox(numerator: MathBox, denominator: MathBox, c: MathCtx): MathBox {
  const s = 0.86;
  const axis = c.fs * 0.3;
  const gap = c.fs * 0.12;
  const pad = c.fs * 0.18;
  const rule = Math.max(1, c.fs * 0.055);
  const width = Math.max(numerator.width, denominator.width) * s + pad * 2;
  const ascent = axis + gap + (numerator.ascent + numerator.descent) * s;
  const descent = Math.max(c.fs * 0.25, gap + (denominator.ascent + denominator.descent) * s - axis);
  return {
    width,
    ascent,
    descent,
    draw: (raster, x, baseline, color) => {
      const ruleY = baseline - axis;
      raster.path(`M${x + pad * 0.3} ${ruleY} H${x + width - pad * 0.3}`, { stroke: color, lineWidth: rule });
      raster.save();
      raster.translate(x + (width - numerator.width * s) / 2, ruleY - gap - numerator.descent * s);
      raster.scale(s);
      numerator.draw(raster, 0, 0, color);
      raster.restore();
      raster.save();
      raster.translate(x + (width - denominator.width * s) / 2, ruleY + gap + denominator.ascent * s);
      raster.scale(s);
      denominator.draw(raster, 0, 0, color);
      raster.restore();
    },
  };
}

export function sqrtBox(body: MathBox, c: MathCtx): MathBox {
  const lead = c.fs * 0.62;
  const ascent = Math.max(body.ascent, c.fs * 0.82);
  const stroke = Math.max(1, c.fs * 0.055);
  const width = body.width + lead + c.fs * 0.12;
  return {
    width,
    ascent,
    descent: body.descent + c.fs * 0.06,
    draw: (raster, x, baseline, color) => {
      const top = baseline - ascent + c.fs * 0.05;
      const bottom = baseline + c.fs * 0.12;
      const path = [
        `M${x + c.fs * 0.04} ${baseline - c.fs * 0.28}`,
        `L${x + c.fs * 0.16} ${baseline - c.fs * 0.38}`,
        `L${x + lead * 0.52} ${bottom}`,
        `L${x + lead} ${top}`,
        `H${x + width}`,
      ].join(' ');
      raster.path(path, { stroke: color, lineWidth: stroke });
      body.draw(raster, x + lead, baseline, color);
    },
  };
}

export function scriptBox(base: MathBox, sub: MathBox | null, sup: MathBox | null, c: MathCtx): MathBox {
  if (sub === null && sup === null) return base;
  const s = 0.68;
  const supRise = c.fs * 0.38;
  const subDrop = c.fs * 0.2;
  const gap = c.fs * 0.04;
  const scriptW = Math.max(sub === null ? 0 : sub.width * s, sup === null ? 0 : sup.width * s);
  const ascent = Math.max(base.ascent, sup === null ? 0 : supRise + sup.ascent * s);
  const descent = Math.max(base.descent, sub === null ? 0 : subDrop + sub.descent * s);
  const drawScript = (raster: Raster, box: MathBox, x: number, baseline: number, color: string): void => {
    raster.save();
    raster.translate(x, baseline);
    raster.scale(s);
    box.draw(raster, 0, 0, color);
    raster.restore();
  };
  return {
    width: base.width + (scriptW > 0 ? gap + scriptW : 0),
    ascent,
    descent,
    draw: (raster, x, baseline, color) => {
      base.draw(raster, x, baseline, color);
      const sx = x + base.width + gap;
      if (sup !== null) drawScript(raster, sup, sx, baseline - supRise, color);
      if (sub !== null) drawScript(raster, sub, sx, baseline + subDrop, color);
    },
  };
}

export function limitsBox(op: MathBox, lower: MathBox | null, upper: MathBox | null, c: MathCtx): MathBox {
  const s = 0.64;
  const gap = c.fs * 0.1;
  const upperW = upper === null ? 0 : upper.width * s;
  const lowerW = lower === null ? 0 : lower.width * s;
  const upperH = upper === null ? 0 : (upper.ascent + upper.descent) * s;
  const lowerH = lower === null ? 0 : (lower.ascent + lower.descent) * s;
  const width = Math.max(op.width, upperW, lowerW);
  const ascent = op.ascent + (upper === null ? 0 : gap + upperH);
  const descent = op.descent + (lower === null ? 0 : gap + lowerH);
  const drawLimit = (raster: Raster, box: MathBox, x: number, baseline: number, color: string): void => {
    raster.save();
    raster.translate(x, baseline);
    raster.scale(s);
    box.draw(raster, 0, 0, color);
    raster.restore();
  };
  return {
    width,
    ascent,
    descent,
    draw: (raster, x, baseline, color) => {
      op.draw(raster, x + (width - op.width) / 2, baseline, color);
      if (upper !== null) {
        drawLimit(raster, upper, x + (width - upperW) / 2, baseline - op.ascent - gap - upper.descent * s, color);
      }
      if (lower !== null) {
        drawLimit(raster, lower, x + (width - lowerW) / 2, baseline + op.descent + gap + lower.ascent * s, color);
      }
    },
  };
}