// figEdit 分派穷尽：PartEdit / LayerEdit 的 k 表与联合逐键对齐，未知 k 必须抛错而不是静默当 add 加子骨。
import { describe, expect, it } from 'vitest';
import type { FigProto } from '../../contract/schema/fig.ts';
import type { Bone } from '../../contract/schema/fig.ts';
import { isLayerEdit, type LayerEdit } from '../../runtime/interpreters/layers.ts';
import type { PartEdit } from '../../runtime/interpreters/fig-part.ts';
import { figEdit, type BoneEdit } from '../../runtime/interpreters/fig.ts';

const makeProto = (): FigProto =>
  ({
    kind: 'test',
    engine: 'fig',
    unit: 1,
    bones: [{ id: 'b1', parent: null, x: 0, y: 0, ang: 0, len: 10 }],
    layers: [
      { id: 'l1', name: '底' },
      { id: 'l2', name: '顶' },
      { id: 'r1', name: '参考', kind: 'ref', ref: { src: 'media/a.png', w: 10, h: 10, box: { x: 0, y: 0, w: 10, h: 10 } } },
    ],
    parts: [
      {
        id: 's',
        layer: 'l1',
        box: { x: 0, y: 0, w: 10, h: 10 },
        paint: {
          type: 'shape',
          fill: '#fff',
          points: [[0, 0], [10, 0], [10, 10], [0, 10]],
          faces: [{ loop: [0, 1, 2, 3] }],
        },
      },
    ],
  }) as unknown as FigProto;

/** 每个 LayerEdit k 一个样本：Record 强制与联合逐键对齐，漏写新 k 直接编译报错。 */
const LAYER_EDIT_SAMPLES: Record<LayerEdit['k'], LayerEdit> = {
  layerAdd: { k: 'layerAdd' },
  layerAddRef: { k: 'layerAddRef', ref: { src: 'media/b.png', w: 8, h: 8, box: { x: 0, y: 0, w: 8, h: 8 } } },
  refBox: { k: 'refBox', layer: 'r1', box: { x: 0, y: 0, w: 20, h: 20 } },
  layerDup: { k: 'layerDup', layer: 'l1' },
  layerDelete: { k: 'layerDelete', layer: 'l2' },
  layerMove: { k: 'layerMove', layer: 'l1', to: 1 },
  layerVisible: { k: 'layerVisible', layer: 'l1', visible: false },
  layerLock: { k: 'layerLock', layer: 'l1', locked: true },
  layersVisible: { k: 'layersVisible', visible: true },
  layersLock: { k: 'layersLock', locked: false },
  layerOpacity: { k: 'layerOpacity', layer: 'l1', opacity: 0.5 },
  layerRename: { k: 'layerRename', layer: 'l1', name: '新层名' },
  partLayer: { k: 'partLayer', part: 's', layer: 'l2' },
  partPull: { k: 'partPull', part: 's', layer: 'l2' },
  partMove: { k: 'partMove', part: 's', layer: 'l2', at: 0 },
  partVisible: { k: 'partVisible', part: 's', visible: false },
};

/** 每个 PartEdit k 一个样本：Record 强制与联合逐键对齐，漏写新 k 直接编译报错。 */
const PART_EDIT_SAMPLES: Record<PartEdit['k'], PartEdit> = {
  box: { k: 'box', part: 's', box: { x: 0, y: 0, w: 12, h: 12 } },
  boxAll: { k: 'boxAll', edits: [] },
  rotate: { k: 'rotate', part: 's', deg: 15, origin: [0, 0] },
  rotateAll: { k: 'rotateAll', edits: [] },
  scale: { k: 'scale', part: 's', factor: 2, origin: [0, 0] },
  scaleAll: { k: 'scaleAll', edits: [] },
  radius: { k: 'radius', part: 's', radius: 2 },
  points: { k: 'points', part: 's', points: [[0, 0], [10, 0], [10, 10], [0, 10]] },
  weights: { k: 'weights', part: 's', wts: [] },
  weightsAll: { k: 'weightsAll', edits: [] },
  weightsReset: { k: 'weightsReset' },
  pointInsert: { k: 'pointInsert', part: 's', a: 0, b: 1, point: [5, 0] },
  holeCut: { k: 'holeCut', part: 's', edges: [[0, 1]] },
  pointConnect: { k: 'pointConnect', part: 's', a: 0, b: 2 },
  pointAdd: { k: 'pointAdd', part: 's', point: [5, 5] },
  pointDelete: { k: 'pointDelete', part: 's', index: 0 },
  edgeSubdivide: { k: 'edgeSubdivide', part: 's', edges: [[0, 1]], n: 2 },
  faceFill: { k: 'faceFill', part: 's', edges: [[0, 1]] },
  edgeDissolve: { k: 'edgeDissolve', part: 's', edges: [[0, 1]] },
  edgePointsDelete: { k: 'edgePointsDelete', part: 's', edges: [[0, 1]] },
  edgeFillet: { k: 'edgeFillet', part: 's', edges: [[0, 1]], pct: 10, segs: 2 },
  faceFillet: { k: 'faceFillet', part: 's', faces: [0], pct: 10, segs: 2 },
  edgeDelete: { k: 'edgeDelete', part: 's', edges: [[0, 1]] },
  faceDelete: { k: 'faceDelete', part: 's', faces: [0] },
  faceDeleteClean: { k: 'faceDeleteClean', part: 's', faces: [0] },
  faceMelt: { k: 'faceMelt', part: 's', faces: [0] },
  faceDissolve: { k: 'faceDissolve', part: 's', faces: [0] },
  faceSplit: { k: 'faceSplit', part: 's', faces: [0] },
  triangulate: { k: 'triangulate', part: 's', density: 2 },
  style: { k: 'style', part: 's', fill: '#ff0000' },
  partAdd: { k: 'partAdd', id: 'new1', box: { x: 0, y: 0, w: 10, h: 10 }, bone: null },
  rename: { k: 'rename', part: 's', name: '新名' },
  partAlpha: { k: 'partAlpha', part: 's', alpha: 0.5 },
  strokeAdd: { k: 'strokeAdd', part: 's', strokes: [] },
  strokeCreate: { k: 'strokeCreate', id: 'pnew', strokes: [], bone: null },
  strokeErase: { k: 'strokeErase', part: 's', strokes: [] },
  strokeCutAll: { k: 'strokeCutAll', edits: [] },
  strokeEraseAll: { k: 'strokeEraseAll', edits: [] },
  partDelete: { k: 'partDelete', part: 's' },
};

describe('figEdit 分派与 k 清单', () => {
  it('未知 k 抛错，不再静默当 add 加子骨', () => {
    const proto = makeProto();
    const bogus = { k: 'noSuchEdit', parent: 'b1', len: 5 } as unknown as BoneEdit;
    expect(() => figEdit(proto, bogus)).toThrow(/未知的素材编辑 k：noSuchEdit/);
    expect(proto.bones).toHaveLength(1);
  });

  it('add 仍正常按父骨加子骨', () => {
    const out = figEdit(makeProto(), { k: 'add', parent: 'b1', len: 5 });
    expect(out.proto.bones).toHaveLength(2);
    expect(out.proto.bones[1]).toMatchObject({ parent: 'b1', len: 5 });
  });

  it('每个 LayerEdit k 都被 isLayerEdit 认出并走图层分派', () => {
    for (const [k, edit] of Object.entries(LAYER_EDIT_SAMPLES)) {
      expect(isLayerEdit(edit), k).toBe(true);
      const out = figEdit(makeProto(), edit);
      expect(typeof out.bone, k).toBe('string');
    }
    expect(isLayerEdit({ k: 'box' })).toBe(false);
    expect(isLayerEdit({ k: 'add' })).toBe(false);
  });

  it('每个 PartEdit k 都走 editPartOf 分派，结果骨 id 符合查表', () => {
    for (const [k, edit] of Object.entries(PART_EDIT_SAMPLES)) {
      let out: ReturnType<typeof figEdit> | null = null;
      try {
        out = figEdit(makeProto(), edit);
      } catch (err) {
        expect(String(err), k).not.toMatch(/未知的素材编辑/);
        continue;
      }
      expect(typeof out.bone, k).toBe('string');
    }
    // 抽查几条最容易回归的结果骨 id
    expect(figEdit(makeProto(), PART_EDIT_SAMPLES.box).bone).toBe('s');
    expect(figEdit(makeProto(), PART_EDIT_SAMPLES.rotate).bone).toBe('');
    expect(figEdit(makeProto(), PART_EDIT_SAMPLES.partAdd).bone).toBe('');
    // 空笔迹的 strokeCreate 会走到手绘校验，说明已进 editPartOf 分派而不是未知 k
    expect(() => figEdit(makeProto(), PART_EDIT_SAMPLES.strokeCreate)).toThrow(/手绘实例至少要有一笔/);
    expect(figEdit(makeProto(), PART_EDIT_SAMPLES.strokeErase).bone).toBe('');
  });

  it('bones() 返回的骨字段完整（夹具 sanity）', () => {
    const bone: Bone = makeProto().bones[0]!;
    expect(bone.id).toBe('b1');
  });
});