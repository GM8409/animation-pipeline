import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types';
import { world } from '../../contract/types';
import type { FigProto } from '../../contract/schema/fig.ts';
import { PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { drawFig } from '../../runtime/interpreters/fig.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';

const base = {
  kind: 'alpha',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [],
  parts: [{ id: 'p', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#7aa2ff' } }],
} as unknown as FigProto;

/** 记录每个部件实际拿到的 alpha（`raster.alpha` 调用值）；不记录 = 1。 */
function alphaRecorder(): { raster: Raster; alphas: number[] } {
  const alphas: number[] = [];
  const noop = (): void => {};
  const raster: Raster = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    alpha: (value) => void alphas.push(value),
    rect: noop,
    mesh: noop,
    path: noop,
    text: noop,
  };
  return { raster, alphas };
}

describe('素材自带透明度（M3-07）', () => {
  it('`partAlpha`：写 0–1、1 与 null 都是删键（不留冗余字段）', () => {
    const half = editPartOf(base, { k: 'partAlpha', part: 'p', alpha: 0.4 });
    expect(half.parts[0]!.alpha).toBe(0.4);
    expect(editPartOf(half, { k: 'partAlpha', part: 'p', alpha: 1 }).parts[0]!.alpha).toBeUndefined();
    expect(editPartOf(half, { k: 'partAlpha', part: 'p', alpha: null }).parts[0]!.alpha).toBeUndefined();
  });

  it('越界 / 非数 / 没这块都拒绝', () => {
    expect(() => editPartOf(base, { k: 'partAlpha', part: 'p', alpha: 1.2 })).toThrow(/0–1/);
    expect(() => editPartOf(base, { k: 'partAlpha', part: 'p', alpha: Number.NaN })).toThrow(/0–1/);
    expect(() => editPartOf(base, { k: 'partAlpha', part: 'nope', alpha: 0.5 })).toThrow(/没有部件/);
  });

  it('schema 收 0–1，越界文件被拒', () => {
    const ok = validate(PrototypeSchema, { ...base, parts: [{ ...base.parts[0], alpha: 0.5 }] }, 'alpha');
    expect(ok.ok).toBe(true);
    const bad = validate(PrototypeSchema, { ...base, parts: [{ ...base.parts[0], alpha: 2 }] }, 'alpha');
    expect(bad.ok).toBe(false);
  });

  it('`drawFig` 把 `part.alpha` 与层 / 压暗相乘后发给 raster（0 跳件）', () => {
    const proto = editPartOf(base, { k: 'partAlpha', part: 'p', alpha: 0.5 }) as FigProto;
    const rec = alphaRecorder();
    drawFig(proto, {}, rec.raster, world(0, 0), undefined, { alphaOf: () => 0.5 });
    expect(rec.alphas).toEqual([0.25]);

    const zero = editPartOf(base, { k: 'partAlpha', part: 'p', alpha: 0 }) as FigProto;
    const skipped = alphaRecorder();
    drawFig(zero, {}, skipped.raster, world(0, 0));
    expect(skipped.alphas).toEqual([]);
  });
});
