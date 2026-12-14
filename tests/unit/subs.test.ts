// 字幕的落笔（`runtime/subs.ts`）：跟播放头、贴屏幕、压在实例之上
//
// 三条断言各有它挡的那类错：
//   · 区间左闭右开 —— 相邻两句在交界帧只亮一句，不会叠成一坨；
//   · x 居中在输出宽度一半 —— 字幕用的是**屏幕坐标**，被取景吹大就说明有人把它当实例算；
//   · 它在 `ops` 的尾部 —— 画在实例之后（白卡压住字幕时，人应该看到字幕在卡上面，
//     而不是"字幕被卡盖住"这件 demo 里实际发生过的债）。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import type { Raster } from '../../contract/types.ts';
import { buildStage, render } from '../../runtime/render.ts';
import { withTextBlocks } from '../../runtime/channels.ts';
import { drawSubs, subsAt } from '../../runtime/subs.ts';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8')) as unknown;
  const result = validate(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

function recorder(): { raster: Raster; ops: string[] } {
  const ops: string[] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: (dx, dy) => ops.push(`translate ${dx},${dy}`),
    rotate: (radians) => ops.push(`rotate ${radians.toFixed(4)}`),
    scale: (factor) => ops.push(`scale ${factor}`),
    alpha: (value) => ops.push(`alpha ${value}`),
    rect: (x, y, w, h, color, radius) => ops.push(`rect ${x.toFixed(1)},${y.toFixed(1)},${w.toFixed(1)},${h.toFixed(1)} ${color}${radius === undefined ? '' : ` r${radius}`}`),
    path: (d) => ops.push(`path ${d}`),
    text: (t, x, y, o) => ops.push(`text ${t} ${x.toFixed(1)},${y.toFixed(1)} ${o.align} ${o.font} ${o.color}`),
    mesh: (points, faces, wires) => ops.push(`mesh ${points.length}/${faces.length}/${wires.length}`),
    measureText: (text, font) => text.length * Number.parseFloat(font),
  };
  return { raster, ops };
}

const intro = () => demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');

const stageWithSubs = async (clip: Clip) => {
  const project = demo<Project>('project.json', ProjectSchema, 'project.json');
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema, relative),
  );
  return await buildStage(project, [clip], prototypes);
};

const blank = (clip: Clip) => validate(ClipSchema, clip, 'clips/intro.json');

describe('subsAt', () => {
  it('左闭右开：块尾那一刻不算，块头算', () => {
    const blocks = [{ bid: 's1', at: 1, dur: 1, text: 'a' }];
    expect(subsAt(blocks, 0.999)).toHaveLength(0);
    expect(subsAt(blocks, 1)).toHaveLength(1);
    expect(subsAt(blocks, 1.999)).toHaveLength(1);
    expect(subsAt(blocks, 2)).toHaveLength(0);
  });
});

describe('drawSubs', () => {
  const out = { w: 1920, h: 1080 };

  it('没有块：一笔都不画（不画空底衬）', () => {
    const { raster, ops } = recorder();
    drawSubs(raster, [], out, 0.5);
    expect(ops).toEqual([]);
  });

  it('一句话：底衬 + 一行字，字居中在输出宽度一半', () => {
    const { raster, ops } = recorder();
    drawSubs(raster, [{ bid: 's1', at: 1, dur: 1, text: '你好' }], out, 1.5);
    expect(ops[0]).toBe('save');
    expect(ops).toContain('alpha 1');
    // 底衬：半透明圆角黑条（没有它，白字落在浅色卡片上读不出来）
    expect(ops.some((op) => op.startsWith('rect ') && op.includes('rgba(0,0,0,0.55)'))).toBe(true);
    const line = ops.find((op) => op.startsWith('text 你好'));
    expect(line).toBeDefined();
    expect(line).toContain(' 960.0,'); // 1920 / 2：屏幕居中，不是世界坐标
    expect(line).toContain('center');
  });

  it('dim 把整句压淡（骨架态复用）', () => {
    const { raster, ops } = recorder();
    drawSubs(raster, [{ bid: 's1', at: 0, dur: 1, text: 'a' }], out, 0.5, { alpha: 0.4 });
    expect(ops).toContain('alpha 0.4');
  });
});

describe('render 之后字幕在最后一笔', () => {
  it('3s 段里一句 1..2s：t=1.5 画在实例之后、t=0.5 不画', async () => {
    const clip = withTextBlocks(intro(), [{ bid: 's1', at: 1, dur: 1, text: '你好世界' }]);
    const checked = blank(clip);
    if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
    const stage = await stageWithSubs(checked.data);

    const { raster, ops } = recorder();
    render(stage, raster, 1.5);
    // 尾部一串就是 drawSubs：save / alpha / 底衬 / 一行字 / restore
    expect(ops.slice(-5)[0]).toBe('save');
    expect(ops.slice(-1)[0]).toBe('restore');
    expect(ops.filter((op) => op.startsWith('text 你好世界'))).toHaveLength(1);

    const early = recorder();
    render(stage, early.raster, 0.5);
    expect(early.ops.filter((op) => op.startsWith('text 你好世界'))).toHaveLength(0);
  });
});