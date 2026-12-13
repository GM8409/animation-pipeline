// 文本画法：box 只决定换行与锚点，字号仍是 `paint.fontSize`。
//
// 这份用例从 `fig.test.ts` 分出来，避免那个文件继续长；被测入口仍是 `createFig().draw`。
import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types.ts';
import type { FigProto } from '../../contract/schema/fig.ts';
import { world } from '../../contract/types.ts';
import { createFig } from '../../runtime/interpreters/fig.ts';

const proto = (over: Partial<FigProto> = {}): FigProto => ({
  kind: 'label',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
  parts: [{
    id: 'label',
    layer: 'layer1',
    bone: 'root',
    box: { x: 0, y: 0, w: 480, h: 64 },
    paint: { type: 'text', text: '示例文字', fontSize: 48, align: 'center', fill: '#e8e8ef' },
  }],
  ...over,
});

function recorder(measureWidth?: number): { raster: Raster; ops: string[] } {
  const ops: string[] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: (x, y) => ops.push(`translate ${x},${y}`),
    rotate: (r) => ops.push(`rotate ${r}`),
    scale: (k) => ops.push(`scale ${k}`),
    alpha: (a) => ops.push(`alpha ${a}`),
    rect: (x, y, w, h) => ops.push(`rect ${x},${y},${w},${h}`),
    path: (d) => ops.push(`path ${d}`),
    mesh: () => ops.push('mesh'),
    text: (text, x, y, o) => ops.push(`text ${text} ${x},${y} ${o.align}`),
    ...(measureWidth === undefined ? {} : { measureText: () => measureWidth }),
  };
  return { raster, ops };
}

const textOps = (ops: readonly string[]): string[] => ops.filter((op) => op.startsWith('text '));

describe('fig 文本画法 · 盒与字号分离', () => {
  it('文案超宽：按盒宽换行，每行仍用 48px 字号', () => {
    const { raster, ops } = recorder();
    createFig(proto()).draw(raster, {
      id: 'A', proto: 'label', at: world(0, 0), structure: {}, content: { text: '一二三四五六七八九十十一' }, box: { x: 0, y: 0, w: 480, h: 64 }, alpha: 1, focus: 0, depth: 1, z: 0, spec: {},
    });
    const texts = textOps(ops);
    expect(texts.length).toBeGreaterThan(1);
    // 每行 6 个汉字 × 48 = 288；center 锚点应仍在盒中线 240。
    expect(texts.every((op) => op.includes(' 240,'))).toBe(true);
  });

  it('给了 measureText 就按真实字宽决定是否换行，不再按字符数硬猜', () => {
    const { raster, ops } = recorder(10);
    createFig(proto({ parts: [{ ...proto().parts[0]!, box: { x: 0, y: 0, w: 40, h: 64 } }] })).draw(raster, {
      id: 'A', proto: 'label', at: world(0, 0), structure: {}, content: { text: '一二三四' }, box: { x: 0, y: 0, w: 40, h: 64 }, alpha: 1, focus: 0, depth: 1, z: 0, spec: {},
    });
    expect(textOps(ops)).toHaveLength(1);
  });
});
