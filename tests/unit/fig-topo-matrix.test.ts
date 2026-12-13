// M1-10 · 拓扑回归矩阵：共享边 / 洞环 / 开放链 / 非流形 / 单面实例各留一条，
// 外加一条直接从 draw `tests/studio/test_mesh_edit.py` 转过来的用例（共享边删面）。
//
// 这里只测解释器（纯函数），不碰 DOM：跑得快、能定位到"哪一类拓扑破了"，
// 画布那一层由 `docs/shots/m1/*.py` 的实测脚本兜。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { deleteFaces } from '../../runtime/interpreters/fig-face-delete';
import { deleteEdgesWithPoints } from '../../runtime/interpreters/fig-edge-points';
import { dissolveFaces } from '../../runtime/interpreters/fig-face-dissolve';
import { splitFacesOf } from '../../runtime/interpreters/fig-face-split';

type FigProto = Extract<Prototype, { engine: 'fig' }>;
type ShapePaint = Extract<FigProto['parts'][number]['paint'], { type: 'shape' }>;

const parse = (raw: unknown): FigProto => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error(`不是 fig 原型：${result.data.engine}`);
  return result.data;
};

const shapeOf = (paint: FigProto['parts'][number]['paint']): ShapePaint => {
  if (paint.type !== 'shape') throw new Error('不是 shape');
  return paint;
};

/** 只造"面 + 点"这一层，不掺骨 / 图层，拓扑题就只考拓扑。 */
const shape = (points: readonly (readonly [number, number])[], faces: ShapePaint['faces'], wires?: readonly (readonly [number, number])[]): ShapePaint => ({
  type: 'shape',
  points: points.map(([x, y]) => [x, y] as const),
  faces: faces?.map((face) => ({ loop: [...face.loop], ...(face.holes === undefined ? {} : { holes: face.holes.map((hole) => [...hole]) }) })),
  ...(wires === undefined ? {} : { wires: wires.map(([a, b]) => [a, b] as const) }),
});

const keyOf = (edge: readonly [number, number]): string => (edge[0] < edge[1] ? `${edge[0]}-${edge[1]}` : `${edge[1]}-${edge[0]}`);

describe('拓扑矩阵 · 共享边', () => {
  it('draw `test_delete_face_with_shared_edge_keeps_shared_edge`：删共享边的面，公共边留下、专属边降级 wire', () => {
    const paint = shape(
      [[0, 0], [100, 0], [100, 100], [0, 100]],
      [{ loop: [0, 1, 2] }, { loop: [0, 2, 3] }],
    );
    const out = deleteFaces(paint, [0]);
    expect(out.faces).toEqual([{ loop: [0, 2, 3] }]);
    expect(new Set((out.wires ?? []).map((edge) => keyOf(edge as readonly [number, number])))).toEqual(new Set(['0-1', '1-2']));
    // 点一个不动：公共边还要靠它们撑着邻面。
    expect(out.points).toHaveLength(4);
  });
});

describe('拓扑矩阵 · 洞环', () => {
  it('带洞的面整面删掉：外环与洞环的专属边都落 wire，点保留', () => {
    const paint = shape(
      [[0, 0], [100, 0], [100, 100], [0, 100], [30, 30], [70, 30], [70, 70], [30, 70]],
      [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }],
    );
    const out = deleteFaces(paint, [0]);
    expect(out.faces).toEqual([]);
    const keys = (out.wires ?? []).map((edge) => keyOf(edge as readonly [number, number]));
    expect(keys.sort()).toEqual(['0-1', '0-3', '1-2', '2-3', '4-5', '4-7', '5-6', '6-7']);
    expect(out.points).toHaveLength(8);
  });

  it('洞环不算"独立环"：只有一个面时融并面仍然拒绝', () => {
    const paint = shape(
      [[0, 0], [100, 0], [100, 100], [0, 100], [30, 30], [70, 30], [70, 70], [30, 70]],
      [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }],
    );
    expect(() => dissolveFaces(paint, [0])).toThrow(/至少选中两个面/);
  });
});

describe('拓扑矩阵 · 开放链', () => {
  it('删链尾一段线：边和端点一起走，前面的段原样留着', () => {
    const paint = shape(
      [[0, 0], [50, 0], [100, 0], [150, 0]],
      undefined,
      [[0, 1], [1, 2], [2, 3]],
    );
    const out = deleteEdgesWithPoints(paint, [[2, 3]]);
    expect(out.dropped).toEqual([2, 3]);
    // 不修环：删点后挂着被删点的 (1,2) 也留不住，链尾一起退，只剩 (0,1)。
    expect(shapeOf(out.paint).points).toEqual([[0, 0], [50, 0]]);
    expect((shapeOf(out.paint).wires ?? []).map((edge) => keyOf(edge as readonly [number, number])).sort()).toEqual(['0-1']);
  });
});

describe('拓扑矩阵 · 非流形', () => {
  it('一条边被三个面共用：融并这两个面时整体拒绝，不留半塌', () => {
    const paint = shape(
      [[0, 0], [100, 0], [100, 100], [0, 100], [50, -100], [50, 200]],
      [{ loop: [0, 1, 2, 3] }, { loop: [4, 5, 2, 0] }, { loop: [0, 2, 5, 4] }],
    );
    expect(() => dissolveFaces(paint, [1, 2])).toThrow(/两侧不都是面|自交/);
  });
});

describe('拓扑矩阵 · 单面实例', () => {
  it('只有一块面：拆面被拒（源实例会只剩点），提示改用复制部件', () => {
    const proto = parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'board',
          box: { x: 0, y: 0, w: 100, h: 100 },
          paint: { type: 'shape', points: [[0, 0], [100, 0], [100, 100], [0, 100]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });
    expect(() => splitFacesOf(proto, 'board', [0])).toThrow(/全部的面/);
  });
});
