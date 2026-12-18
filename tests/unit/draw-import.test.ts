// M4-04 · draw 骨架导入：镜像骨 / 镜像挂点展开、角度限制取反、draw 独有键摘干净。
//
// 夹具照抄 draw 自己的用例（`apps/paint/tests/node/test_rig.js` 的 `mirror` 定义），
// 这样"展开后两边一致"有出处，不是我编一份形状自证。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import { expandDrawBones, expandDrawSockets, protoFromDrawProject, protoFromDrawRig, rigFromDraw } from '../../writer/draw-import.mjs';

/** 断言"校验过了"并收窄成 fig 分支：用 schema 再解一遍，不靠 `as` 硬说形状对。 */
function figOf(result: { readonly ok: boolean; readonly data?: unknown; readonly errors?: readonly { readonly message: string }[] }) {
  expect(result.ok).toBe(true);
  const parsed = PrototypeSchema.safeParse(result.data);
  if (!parsed.success) throw new Error(result.errors?.map((e) => e.message).join('; ') ?? '回包不是 Prototype');
  const proto = parsed.data;
  expect(proto.engine).toBe('fig');
  if (proto.engine !== 'fig') throw new Error('不是 fig');
  return proto;
}

/** draw 测试里那份：根骨 + 一条带 mirror 的左臂 + 一个镜像挂点。 */
const mirrorRig = () => ({
  bones: [
    { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
    { id: 'armL', parent: 'root', x: 0, y: -0.5, ang: 30, len: 1, mirror: 'R' },
  ],
  sockets: { handL: { bone: 'armL', at: [0.5, 0.2], mirror: 'R' } },
});

describe('镜像骨', () => {
  it('L→R：id / 父骨改名、y 与 ang 取反、mirror 摘掉、顺序 L 在前 R 在后', () => {
    const bones = expandDrawBones(mirrorRig().bones);
    expect(bones.map((b) => b.id)).toEqual(['root', 'armL', 'armR']);
    const right = bones[2]!;
    expect(right).toMatchObject({ parent: 'root', x: 0, y: 0.5, ang: -30, len: 1 });
    expect('mirror' in right).toBe(false);
    expect('keepAng' in right).toBe(false);
  });

  it('父骨也是 L：父引用跟着改成 R', () => {
    const bones = expandDrawBones([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upperL', parent: 'root', x: 0, y: 0, ang: 0, len: 1, mirror: 'R' },
      { id: 'foreL', parent: 'upperL', x: 1, y: 0, ang: 0, len: 1, mirror: 'R' },
    ]);
    const fore = bones.find((b) => b.id === 'foreR');
    expect(fore?.parent).toBe('upperR');
  });

  it('limit 取反并换序（角度限制是"相对静息的增量区间"）', () => {
    const bones = expandDrawBones([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'armL', parent: 'root', x: 0, y: 0, ang: 0, len: 1, limit: [10, 30], mirror: 'R' },
    ]);
    expect(bones[2]!.limit).toEqual([-30, -10]);
  });

  it('keepAng：角度不取反，位置照镜像', () => {
    const bones = expandDrawBones([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'legL', parent: 'root', x: 0, y: -1, ang: 12, len: 1, mirror: 'R', keepAng: true },
    ]);
    expect(bones[2]).toMatchObject({ id: 'legR', y: 1, ang: 12 });
  });

  it('id 不以 L 结尾：不复制，但 mirror 键也要摘掉（否则 strict schema 拒）', () => {
    const bones = expandDrawBones([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0, mirror: 'R' },
    ]);
    expect(bones.length).toBe(1);
    expect('mirror' in bones[0]!).toBe(false);
  });
});

describe('镜像挂点', () => {
  it('draw 的对象键 → 我们的数组 + id，镜像点 at 的 y 与 rot 取反', () => {
    const sockets = expandDrawSockets({ handL: { bone: 'armL', at: [0.5, 0.2], rot: 15, mirror: 'R' } });
    expect(sockets.map((s) => s.id)).toEqual(['handL', 'handR']);
    expect(sockets[0]).toMatchObject({ id: 'handL', bone: 'armL', at: [0.5, 0.2], rot: 15 });
    expect(sockets[1]).toMatchObject({ id: 'handR', bone: 'armR', at: [0.5, -0.2], rot: -15 });
    expect('mirror' in sockets[1]!).toBe(false);
  });

  it('已经是我们数组形状的：不重复展开，只摘 mirror', () => {
    const sockets = expandDrawSockets([{ id: 'tip', bone: 'root', at: [1, 2] }]);
    expect(sockets).toEqual([{ id: 'tip', bone: 'root', at: [1, 2] }]);
  });

  it('所挂骨不是 L 结尾 / 名字不是 L 结尾：不镜像', () => {
    expect(expandDrawSockets({ gunL: { bone: 'root', at: [0, 1], mirror: 'R' } }).length).toBe(1);
    expect(expandDrawSockets({ gun: { bone: 'armL', at: [0, 1], mirror: 'R' } }).length).toBe(1);
  });
});

describe('整份原型', () => {
  it('rigFromDraw 不带 checks：没有挂点时输出里就没有 sockets 键', () => {
    expect('sockets' in rigFromDraw({ bones: [] })).toBe(false);
  });

  it('protoFromDrawRig 过得了 strict schema（说明 draw 独有键已摘干净）', () => {
    const proto = figOf(protoFromDrawRig({ kind: 'armor', unit: 2, ...mirrorRig() }));
    expect(proto.bones.map((b) => b.id)).toEqual(['root', 'armL', 'armR']);
    expect(proto.sockets?.map((s) => s.id)).toEqual(['handL', 'handR']);
    expect(proto.parts).toEqual([]);
    expect(proto.layers.length).toBe(1);
  });

  it('部件不搬：draw 若有 parts 字段，到这里一律是空（迁移是 M5 的活）', () => {
    expect(figOf(protoFromDrawRig({ kind: 'x', ...mirrorRig(), parts: [{ id: 'p' }] })).parts).toEqual([]);
  });
});

describe('整份 draw 角色工程（M5）', () => {
  /** 父骨排在子骨后面、带 role；两层含组；geo 带权重/面洞/线；paint 带 bind + rot。 */
  const fullDraw = () => ({
    kind: 'whale',
    unit: 400,
    palette: { ink: '#1c2431', blue: '#7fb6e0' },
    layers: [
      {
        id: 'l-back',
        name: '后层',
        visible: true,
        locked: false,
        opacity: 0.8,
        slot: 'head',
        groups: [{ id: 'g1', name: '组合 1', shapeIds: ['geo1', 'paint1'] }],
        shapes: [
          {
            id: 'geo1',
            kind: 'geo',
            name: '形状一',
            visible: true,
            alpha: 1,
            points: [[0, 0], [1, 0], [1, 1], [0, 1], [0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]],
            faces: [
              { loop: [0, 1, 2, 3], holes: [] },
              { loop: [0, 1, 7], holes: [[4, 5, 6, 7]] },
            ],
            tension: 1.2,
            fill: '#7fb6e0',
            line: '#1c2431',
            lw: 0.005,
            rot: 12,
            pivot: [0.5, 0.5],
            binds: ['bRoot', 'bArm'],
            wts: [
              [{ bone: 'bRoot', w: 0.75 }, { bone: 'bArm', w: 0.25 }],
              [{ bone: 'bRoot', w: 1 }],
              [{ bone: 'bRoot', w: 1 }],
              [{ bone: 'bRoot', w: 1 }],
              null,
              null,
              null,
              null,
            ],
          },
          {
            id: 'paint1',
            kind: 'paint',
            name: '笔迹一',
            visible: true,
            alpha: 1,
            rot: 90,
            pivot: [0.2, 0.3],
            bind: { bone: 'bArm' },
            strokes: [{ id: 'st1', color: '#7fb6e0', width: 0.02, alpha: 0.5, points: [[0.1, 0.2], [0.5, 0.6]] }],
          },
        ],
      },
      { id: 'l-front', name: '前层', visible: true, locked: false, opacity: 1, groups: [], shapes: [] },
    ],
    skeleton: {
      unit: 48,
      bones: [
        { id: 'bArm', parent: 'bRoot', x: 0.5, y: 0, ang: 30, len: 0.5, wtR: 0.2, name: '手臂', role: 'arm' },
        { id: 'bRoot', parent: null, x: 0.1, y: 0.2, ang: -10, len: 0.3 },
      ],
      sockets: {},
      ik: { chain: ['bRoot', 'bArm'], bend: 1, enabled: true },
    },
  });

  it('过 strict schema，骨拓扑排成父先子后并摘掉 role；层/组/色板/IK 保留', () => {
    const proto = figOf(protoFromDrawProject(fullDraw()));
    expect(proto.bones.map((b) => b.id)).toEqual(['bRoot', 'bArm']);
    expect(proto.bones[1]).toMatchObject({ parent: 'bRoot', name: '手臂', wtR: 0.2 });
    expect('role' in proto.bones[1]!).toBe(false);
    expect(proto.layers).toEqual([
      { id: 'l-back', name: '后层', visible: true, locked: false, opacity: 0.8, groups: [{ id: 'g1', name: '组合 1', shapeIds: ['geo1', 'paint1'] }] },
      { id: 'l-front', name: '前层', visible: true, locked: false },
    ]);
    expect(proto.palette).toEqual({ ink: '#1c2431', blue: '#7fb6e0' });
    expect(proto.ik).toEqual({ chain: ['bRoot', 'bArm'], bend: 1, enabled: true });
    expect(proto.unit).toBe(400);
    expect(proto.parts.map((p) => p.id)).toEqual(['geo1', 'paint1']);
  });

  it('geo：点/面/洞/平滑/线宽/lw×unit→px/基准骨+binds+wts、rot/pivot 全搬', () => {
    const proto = figOf(protoFromDrawProject(fullDraw()));
    const geo = proto.parts[0]!;
    expect(geo).toMatchObject({ id: 'geo1', layer: 'l-back', name: '形状一', bone: 'bRoot', binds: ['bRoot', 'bArm'], rot: 12, pivot: [0.5, 0.5] });
    expect(geo.box).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    if (geo.paint.type !== 'shape') throw new Error('不是 shape');
    expect(geo.paint).toMatchObject({ type: 'shape', tension: 1.2, fill: '#7fb6e0', stroke: '#1c2431', lineWidth: 2 });
    expect(geo.paint.faces).toEqual([{ loop: [0, 1, 2, 3] }, { loop: [0, 1, 7], holes: [[4, 5, 6, 7]] }]);
    expect(geo.wts?.[0]).toEqual([{ bone: 'bRoot', w: 0.75 }, { bone: 'bArm', w: 0.25 }]);
    expect(geo.wts?.[4]).toBeNull();
  });

  it('paint：笔迹折成盒局部坐标，box 含半线宽，只挂单骨 bone（不写 binds）', () => {
    const proto = figOf(protoFromDrawProject(fullDraw()));
    const paint = proto.parts[1]!;
    // 笔迹 (0.1,0.2)-(0.5,0.6)，线宽 0.02 → pad 0.01，box=(0.09,0.19,0.42,0.42)
    expect(paint.box.x).toBeCloseTo(0.09, 10);
    expect(paint.box.y).toBeCloseTo(0.19, 10);
    expect(paint.box.w).toBeCloseTo(0.42, 10);
    expect(paint.box.h).toBeCloseTo(0.42, 10);
    expect(paint).toMatchObject({ id: 'paint1', layer: 'l-back', bone: 'bArm', rot: 90, pivot: [0.2, 0.3] });
    expect('binds' in paint).toBe(false);
    if (paint.paint.type !== 'paint') throw new Error('不是 paint');
    const stroke = paint.paint.strokes[0]!;
    expect(stroke).toMatchObject({ color: '#7fb6e0', width: 0.02, alpha: 0.5 });
    expect(stroke.points[0]![0]).toBeCloseTo(0.01, 10);
    expect(stroke.points[0]![1]).toBeCloseTo(0.01, 10);
    expect(stroke.points[1]![0]).toBeCloseTo(0.41, 10);
    expect(stroke.points[1]![1]).toBeCloseTo(0.41, 10);
  });
});
