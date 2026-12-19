// 策略取数：选中件能力从运行时 part-kind 注册表汇总（按实例细化），不能再拿“选中件数量”冒充几何数量。
import { describe, expect, it } from 'vitest';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { paintPolicyFor } from '../../host/paint/ops/paint-policy-input.ts';

const proto = {
  kind: 'probe',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [],
  parts: [
    { id: 'shape1', layer: 'layer1', paint: { type: 'shape', points: [[0, 0], [10, 0], [10, 10]] } },
    { id: 'shapeCompact', layer: 'layer1', paint: { type: 'shape', fill: '#ffffff' } },
    { id: 'shapePath', layer: 'layer1', paint: { type: 'shape', path: 'M0 0 L10 10' } },
    { id: 'stroke1', layer: 'layer1', paint: { type: 'paint', strokes: [] } },
    { id: 'text1', layer: 'layer1', paint: { type: 'text', text: 'hi' } },
    { id: 'media1', layer: 'layer1', paint: { type: 'media' } },
  ],
} as unknown as Prototype;

const scene = { found: { proto }, tree: [] as { id: string }[] };
const policyOf = (selected: string[], mode: 'object' | 'edit' = 'object') =>
  paintPolicyFor(scene, mode, 'point', 'pose', null, selected[0] ?? null, 'layer1', selected);

describe('paintPolicyFor · 按运行时能力汇总选中件', () => {
  it('图形：对象态可进编辑，编辑态几何编辑可用', () => {
    expect(policyOf(['shape1']).actions.enterEdit.enabled).toBe(true);
    expect(policyOf(['shape1'], 'edit').actions.editGeometry.enabled).toBe(true);
  });

  it('紧凑矩形 / path：几何编辑不可用，但可进编辑态挂手绘笔迹', () => {
    for (const id of ['shapeCompact', 'shapePath']) {
      expect(policyOf([id]).actions.enterEdit.enabled).toBe(true);
      expect(policyOf([id], 'edit').actions.editGeometry.enabled).toBe(false);
    }
  });

  it('手绘：可进编辑续画，但点 / 线 / 面几何编辑不可用', () => {
    expect(policyOf(['stroke1']).actions.enterEdit.enabled).toBe(true);
    expect(policyOf(['stroke1'], 'edit').actions.editGeometry.enabled).toBe(false);
  });

  it('文字 / 图片：没有几何也不能续画，进编辑被拦；删除不受影响', () => {
    for (const id of ['text1', 'media1']) {
      const action = policyOf([id]).actions;
      expect(action.enterEdit.enabled).toBe(false);
      expect(action.enterEdit.reason).toContain('没有点');
      expect(action.deleteSelection.enabled).toBe(true);
    }
  });

  it('多选混合：只要有一件几何就解锁几何编辑', () => {
    expect(policyOf(['text1', 'shape1']).actions.enterEdit.enabled).toBe(true);
    expect(policyOf(['text1', 'shape1'], 'edit').actions.editGeometry.enabled).toBe(true);
  });
});