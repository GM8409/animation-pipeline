// B1 · 原型文档：三支引擎的形状 + H2.2 的四条校验 + 第 ⑨ 条表达力门禁
//
// 样例全部写在代码里（2026-12-18 洗牌：不再读 tests/fixtures 磁盘 JSON）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Issue } from '../../contract/validate';
import { validate } from '../../contract/validate';

const DOCS: Record<'fig' | 'card' | 'code' | 'host', Record<string, unknown>> = {
  fig: {
    kind: 'figure',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 48,
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 1 },
      { id: 'arm', parent: 'root', x: 0, y: 0.5, ang: 90, len: 1, limit: [-170, 60] },
    ],
    parts: [
      {
        id: 'torso',
        bone: 'root',
        box: { x: -0.5, y: -1, w: 1, h: 2 },
        paint: { type: 'shape', path: 'M0 0 L1 0 L1 2 Z', fill: '#333333' },
      },
      {
        id: 'hand',
        bone: 'arm',
        box: { x: 0, y: -0.2, w: 0.4, h: 0.4 },
        paint: { type: 'media', src: 'media/hand.png', fit: 'intrinsic' },
      },
    ],
    sockets: [{ id: 'grip', bone: 'arm', at: [1, 0] }],
  },
  card: {
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'body',
        bone: 'root',
        box: { x: 0, y: 0, w: 320, h: 200 },
        paint: { type: 'shape', radius: 12, fill: '#e8e8ef' },
      },
    ],
  },
  code: { kind: 'spark', engine: 'code', file: 'prototypes/spark/code.js', spec: {} },
  host: { kind: 'globe', engine: 'host', file: 'prototypes/globe/host.js', spec: {} },
};

const doc = (name: keyof typeof DOCS): Record<string, unknown> => structuredClone(DOCS[name]);

/** 深拷一份 fig 样例再改一处：用例只表达"哪一处坏了"。 */
function figWith(mutate: (d: any) => void): unknown {
  const clone = structuredClone(doc('fig'));
  mutate(clone);
  return clone;
}

function errorsOf(input: unknown, file = 'prototypes/person/proto.json'): Issue[] {
  const result = validate(PrototypeSchema, input, file);
  if (result.ok) throw new Error(`${file} 本该失败，却过了校验`);
  return result.errors;
}

const paths = (input: unknown): string[] =>
  errorsOf(input).map((e) => e.path.replace('prototypes/person/proto.json → ', ''));

describe('⑨ 表达力 · 每个 engine 一份样例都能过', () => {
  for (const name of ['fig', 'card', 'code', 'host'] as const) {
    it(`${name}.json`, () => {
      const result = validate(PrototypeSchema, doc(name), `prototypes/${name}/proto.json`);
      expect(result.ok, result.ok ? '' : JSON.stringify(result.errors)).toBe(true);
    });
  }
});

describe('按 engine 分联合 · 字段不串支', () => {
  it('code 分支里出现 bones 会被当多余键拒掉', () => {
    const bad = { kind: 'spark', engine: 'code', file: 'code.js', spec: {}, bones: [] };
    expect(paths(bad)).toEqual(['bones']);
  });

  it('code 的 spec 写了默认值就拒（默认值在 code.js 里，只有一处）', () => {
    const bad = { kind: 'spark', engine: 'code', file: 'code.js', spec: { arms: 5 } };
    expect(paths(bad)).toEqual(['spec.arms']);
  });

  it('fig 分支里出现 spec 会被当多余键拒掉（fig 没有参数面）', () => {
    const bad = figWith((d) => {
      d.spec = { w: 10 };
    });
    expect(paths(bad)).toEqual(['spec']);
  });

  it('未知 engine 报在 engine 上', () => {
    expect(paths({ kind: 'x', engine: 'skin', file: 'x.js' })).toEqual(['engine']);
  });
});

describe('H2.2 骨图四条', () => {
  it('第一根不是根骨', () => {
    const bad = figWith((d) => {
      d.bones[0].parent = 'arm';
    });
    expect(paths(bad)).toEqual(['bones[0].parent']);
  });

  // 口径变更（B8d1）：旧规矩"根骨只能一根"已废——draw 的换父骨支持"回根"，
  // 一个素材可以是多棵骨架（森林）。
  it('两个根骨合法（森林）：第二根也是合法根骨', () => {
    const ok = figWith((d) => {
      d.bones.push({ id: 'extra', parent: null, x: 0, y: 0, ang: 0, len: 1 });
    });
    const result = validate(PrototypeSchema, ok, 'prototypes/person/proto.json');
    expect(result.ok, result.ok ? '' : JSON.stringify(result.errors)).toBe(true);
  });

  it('父骨排在后面', () => {
    const bad = figWith((d) => {
      d.bones[1].parent = 'tip';
      d.bones.push({ id: 'tip', parent: 'arm', x: 0, y: 0, ang: 0, len: 1 });
    });
    expect(paths(bad)).toEqual(['bones[1].parent']);
  });

  it('骨 id 重复', () => {
    const bad = figWith((d) => {
      d.bones[1].id = 'root';
      d.bones[1].parent = null;
      d.parts[1].bone = 'root';
      d.sockets[0].bone = 'root';
    });
    // `parent: null` 不再是违规（B8d1 允许森林），只剩 id 撞了
    expect(paths(bad)).toEqual(['bones[1].id']);
  });

  it('部件挂在不存在（或没出现）的骨上', () => {
    const bad = figWith((d) => {
      d.parts[0].bone = 'nope';
    });
    expect(paths(bad)).toEqual(['parts[0].bone']);
  });

  it('挂点所在的骨不存在', () => {
    const bad = figWith((d) => {
      d.sockets[0].bone = 'nope';
    });
    expect(paths(bad)).toEqual(['sockets[0].bone']);
  });

  it('部件 id 重复 / 挂点 id 重复', () => {
    const bad = figWith((d) => {
      d.parts[1].id = 'torso';
      d.sockets.push({ id: 'grip', bone: 'root', at: [0, 0] });
    });
    expect(paths(bad)).toEqual(['parts[1].id', 'sockets[1].id']);
  });
});

describe('图层 · layer 归属与整层 z', () => {
  it('层 id 唯一；每个部件必须选真实层', () => {
    const dup = figWith((d) => {
      d.layers = [{ id: 'L' }, { id: 'L' }];
      d.parts.forEach((part: any) => { part.layer = 'L'; });
    });
    expect(paths(dup)).toEqual(['layers[1].id']);

    const missing = figWith((d) => {
      d.layers = [{ id: 'L' }, { id: 'M' }];
      d.parts[0].layer = 'L';
    });
    expect(paths(missing)).toContain('parts[1].layer');

    const unknown = figWith((d) => {
      d.layers = [{ id: 'L' }];
      d.parts.forEach((part: any, i: number) => { part.layer = i === 0 ? 'nope' : 'L'; });
    });
    expect(paths(unknown)).toContain('parts[0].layer');
  });

  it('多部件同层、多层按数组顺序合法', () => {
    const ok = figWith((d) => {
      d.layers = [{ id: 'back', name: '底' }, { id: 'front', name: '顶', visible: true }];
      d.parts.forEach((part: any, i: number) => { part.layer = i % 2 === 0 ? 'back' : 'front'; });
    });
    const result = validate(PrototypeSchema, ok, 'prototypes/person/proto.json');
    expect(result.ok, result.ok ? '' : JSON.stringify(result.errors)).toBe(true);
  });
});

describe('画法三型', () => {
  it('未知的画法 type 报在 parts[0].paint.type', () => {
    const bad = figWith((d) => {
      d.parts[0].paint = { type: 'blob' };
    });
    expect(paths(bad)).toEqual(['parts[0].paint.type']);
  });

  it('media 缺 src', () => {
    const bad = figWith((d) => {
      d.parts[1].paint = { type: 'media' };
    });
    expect(paths(bad)).toEqual(['parts[1].paint.src']);
  });

  it('shape 给了 path 又给 radius（同一形状两个来源）', () => {
    const bad = figWith((d) => {
      d.parts[1].paint = { type: 'shape', path: 'M0 0 L1 1', radius: 4 };
    });
    expect(paths(bad)).toEqual(['parts[1].paint.radius']);
  });

  it('media 的 frames 里出现未声明的键', () => {
    const bad = figWith((d) => {
      d.parts[1].paint.frames = { count: 8, cols: 4, fps: 12 };
    });
    expect(paths(bad)).toEqual(['parts[1].paint.frames.fps']);
  });
});
