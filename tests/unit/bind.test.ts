// 2026-12-12 · 绑定落点：**素材**（`part.bone`，draw 的 `shape.binds`）
//
// 这一条定死的理由（用户第 4 次讲职责线）：画素材的人从画实例到出素材，完全不知道视频剪辑
// 存在；剪辑侧只从工程拿素材、按素材给出的 `pose:<骨>` 接口编排。绑定若挂在 clip 上，
// 剪辑侧就必须读骨架结构——"视频剪辑时要调骨架结构，说明前置素材没装好"。
//
// 守四条：
//   1. 绑 / 解绑**几何一格不动**（draw 的 bind 不改变外观）；
//   2. 换到父角非 0 的骨也一样（局部坐标换算 + 朝向差额记进 `part.rot`）；
//   3. `partBindsOf` / `boundKindsOf` 是宿主看到的素材事实（骨架态可见面用它）；
//   4. 删骨时 clip 侧只剩 `pose:<骨>` 轨道要清。
import { describe, expect, it } from 'vitest';
import { ClipSchema, PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { bindPartOf, dragTipOf } from '../../runtime/interpreters/fig-struct';
import { bindChainOf } from '../../runtime/interpreters/fig-bind';
import { figEdit, figPartBinds, measureFig } from '../../runtime/interpreters/fig';
import { boundKindsOf, partBindsOf } from '../../runtime/bones';
import { dropBoneTracks } from '../../host/app/patch-bind';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = (input: unknown): FigProto => {
  const result = PrototypeSchema.safeParse(input);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data as FigProto;
};

/** a 在原点、b 挂在 a 末端且静息角 45°：换骨时"父角非 0"这一格必须算对。 */
const arm = (): FigProto =>
  proto({
    kind: 'arm2',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [
      { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'b', parent: 'a', x: 100, y: 0, ang: 45, len: 60 },
    ],
    parts: [
      { id: 'p1', box: { x: 0, y: 0, w: 20, h: 20 }, paint: { type: 'shape', fill: '#111' } },
      { id: 'p2', bone: 'b', box: { x: 0, y: -5, w: 30, h: 10 }, paint: { type: 'shape', fill: '#222' } },
    ],
  });

const clipOf = (actions: readonly { readonly action: string; readonly params: unknown }[]) =>
  ClipSchema.parse({
    id: 'c',
    duration: 2,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors: actions.map((item, i) => ({ bid: `b${i + 1}`, id: 'A', action: item.action, at: i * 0.1, dur: 0.1, params: item.params })),
  });

describe('bindPartOf：绑 / 解绑不改外观（draw 的 bind 不改变外观）', () => {
  it('把无骨部件绑到父角 45° 的骨上：静息盒子一格不差', () => {
    const p = arm();
    const bound = bindPartOf(p, 'p1', 'b').proto;
    expect(measureFig(bound, {})).toEqual(measureFig(p, {}));
    expect(bound.parts.find((item) => item.id === 'p1')?.bone).toBe('b');
  });

  it('再解绑回来：盒子还是那一格，`bone` 与 `rot` 都收干净', () => {
    const p = arm();
    const back = bindPartOf(bindPartOf(p, 'p1', 'b').proto, 'p1', null).proto;
    expect(measureFig(back, {})).toEqual(measureFig(p, {}));
    const part = back.parts.find((item) => item.id === 'p1');
    expect(part?.bone).toBeUndefined();
    expect(part?.rot).toBeUndefined();
  });

  it('换到另一根骨：必须先解绑，解绑后再绑几何照样不动', () => {
    const p = arm();
    expect(() => bindPartOf(p, 'p2', 'a')).toThrow(/暂不支持绑定多骨/);
    const moved = bindPartOf(bindPartOf(p, 'p2', null).proto, 'p2', 'a').proto;
    expect(measureFig(moved, {})).toEqual(measureFig(p, {}));
    const part = moved.parts.find((item) => item.id === 'p2');
    expect(part?.bone).toBe('a');
    // 45° → 0°：朝向差额记进 rot
    expect(part?.rot).toBeCloseTo(45, 6);
  });

  it('已绑一根骨后再点另一根：明确失败，不改数据', () => {
    const p = arm();
    expect(() => bindPartOf(p, 'p2', 'a')).toThrow(/绑定失败：暂不支持绑定多骨/);
  });

  it('刷过第二根骨的影响不算多骨绑定：提示只提基准骨', () => {
    const p = arm();
    // p2 基准骨是 b，binds 里多出的 a 只是刷过影响
    const influenced = proto({ ...p, parts: p.parts.map((item) => (item.id === 'p2' ? { ...item, binds: ['b', 'a'] } : item)) });
    expect(() => bindPartOf(influenced, 'p2', 'a')).toThrow(/已绑在 b 上/);
  });

  it('绑上之后才跟姿态：同一份 pose 下，绑了会动、没绑不动', () => {
    const p = arm();
    // arm() 的 p2 本来就绑着 b，先把绑都摘掉再看"没绑"的基线
    const free = proto({ ...p, parts: p.parts.map(({ bone: _bone, ...part }) => part) });
    const bound = bindPartOf(free, 'p1', 'b').proto;
    expect(measureFig(free, { b: 45 })).toEqual(measureFig(free, {}));
    expect(measureFig(bound, { b: 45 })).not.toEqual(measureFig(bound, {}));
  });

  it('本来就在这根骨上 / 不存在：前者原样返回，后者抛（不静默当没绑）', () => {
    const p = arm();
    expect(bindPartOf(p, 'p2', 'b').proto).toBe(p);
    expect(() => bindPartOf(p, 'ghost', 'b')).toThrow(/没有部件/);
    expect(() => bindPartOf(p, 'p1', 'ghost')).toThrow(/没有骨/);
  });

  it('`figEdit({k:\'bone\'})` 走同一条路；改骨长之后仍然跟手', () => {
    const out = figEdit(arm(), { k: 'bone', part: 'p1', bone: 'b' });
    expect(out.bone).toBe('b');
    const longer = dragTipOf(out.proto, 'b', 45, 120, {}).proto;
    // 子骨变长不挪部件：部件挂在 b 的原点，不是末端
    expect(measureFig(longer, {}).w).toBeGreaterThan(0);
  });

  it('boneAll：一次把选中集全绑到同一根骨；任何一块已绑别骨 → 整批不写', () => {
    const p = arm();
    const out = figEdit(proto({ ...p, parts: p.parts.map(({ bone: _bone, ...part }) => part) }), {
      k: 'boneAll',
      parts: ['p1', 'p2'],
      bone: 'b',
    });
    expect(out.proto.parts.map((part) => part.bone)).toEqual(['b', 'b']);
    expect(() => figEdit(p, { k: 'boneAll', parts: ['p1', 'p2'], bone: 'a' })).toThrow(/暂不支持绑定多骨/);
  });

  it('boneAll 解绑：两块一起摘掉，几何仍按世界位置保持', () => {
    const p = arm();
    const out = figEdit(p, { k: 'boneAll', parts: ['p2'], bone: null });
    expect(out.proto.parts.find((part) => part.id === 'p2')?.bone).toBeUndefined();
    expect(measureFig(out.proto, { b: 45 })).toEqual(measureFig(out.proto, {}));
  });
});

describe('bindChainOf：多骨只走同一条骨链（draw 的 bindRelation 收窄）', () => {
  /** a → b → c 是一条链，d 与 b 是兄弟（a 的另一支）：混选 d 必须整批拒。 */
  const tree = (): FigProto =>
    proto({
      kind: 'tree',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      unit: 1,
      bones: [
        { id: 'a', parent: null, x: 0, y: 0, ang: 0, len: 100 },
        { id: 'b', parent: 'a', x: 100, y: 0, ang: 45, len: 60 },
        { id: 'c', parent: 'b', x: 60, y: 0, ang: 0, len: 40 },
        { id: 'd', parent: 'a', x: 100, y: 0, ang: -45, len: 50 },
      ],
      parts: [
        {
          id: 'p',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });

  it('新实例一次绑三节骨：基准骨取链首，binds 全登记，逐点权重只铺首骨（draw 的 rigidWeightsOf）', () => {
    const p = tree();
    const out = bindChainOf(p, ['p'], ['a', 'b', 'c']);
    const part = out.proto.parts[0]!;
    expect(part.bone).toBe('a');
    expect(part.binds).toEqual(['a', 'b', 'c']);
    expect(part.wts?.every((row) => row?.length === 1 && row[0]!.bone === 'a' && row[0]!.w === 1)).toBe(true);
    expect(out.bone).toBe('a');
    expect(measureFig(out.proto, {})).toEqual(measureFig(p, {}));
  });

  it('已绑在链中某节骨（c）再加整链：基准骨不换、已有 wts 一个数不动，只追加 binds', () => {
    const p = tree();
    const bound = bindPartOf(p, 'p', 'c').proto;
    const brushed = proto({
      ...bound,
      parts: bound.parts.map((part) => ({
        ...part,
        binds: ['c', 'b'],
        wts: part.wts?.map(() => [{ bone: 'c', w: 0.75 }, { bone: 'b', w: 0.25 }]),
      })),
    });
    const out = bindChainOf(brushed, ['p'], ['a', 'b', 'c']).proto;
    const part = out.parts[0]!;
    expect(part.bone).toBe('c');
    expect(part.binds).toEqual(['c', 'b', 'a']);
    expect(part.wts).toEqual(brushed.parts[0]!.wts);
    expect(measureFig(out, {})).toEqual(measureFig(brushed, {}));
  });

  it('已绑但旧素材没有 wts：多骨前补 1/N 基线（schema 要求多骨必须逐点写清）', () => {
    const p = tree();
    const legacy = proto({ ...p, parts: p.parts.map((part) => ({ ...part, bone: 'c' })) });
    const out = bindChainOf(legacy, ['p'], ['a', 'b', 'c']).proto;
    const part = out.parts[0]!;
    expect(part.binds).toEqual(['c', 'a', 'b']);
    expect(part.wts?.[0]).toEqual([{ bone: 'c', w: 1 }]);
    expect(() => proto(out)).not.toThrow();
  });

  it('混入另一支的兄弟骨：整批拒，数据不动', () => {
    const p = tree();
    expect(() => bindChainOf(p, ['p'], ['a', 'b', 'd'])).toThrow(/不在同一条骨链上/);
    expect(() => bindChainOf(p, ['p'], ['b', 'd'])).toThrow(/不在同一条骨链上/);
  });

  it('实例已绑在链外的骨：拒并说清先解绑', () => {
    const p = bindPartOf(tree(), 'p', 'd').proto;
    expect(() => bindChainOf(p, ['p'], ['a', 'b'])).toThrow(/不在选中的骨链里/);
  });

  it('`figEdit({k:\'bones\'})` 走同一入口；批量实例任一块不合规就整批不写', () => {
    const p = tree();
    const out = figEdit(p, { k: 'bones', parts: ['p'], bones: ['a', 'b'] });
    expect(out.bone).toBe('a');
    expect(out.proto.parts[0]?.binds).toEqual(['a', 'b']);
    const two = proto({ ...p, parts: [p.parts[0]!, { ...p.parts[0]!, id: 'q', bone: 'd' }] });
    expect(() => figEdit(two, { k: 'bones', parts: ['p', 'q'], bones: ['a', 'b'] })).toThrow(/不在选中的骨链里/);
  });
});

describe('素材侧的绑定事实（宿主只看到 id 与骨名）', () => {
  it('figPartBinds：按部件顺序列出 bone，没绑的是 null', () => {
    expect(figPartBinds(arm())).toEqual([
      { id: 'p1', bone: null },
      { id: 'p2', bone: 'b' },
    ]);
  });

  it('boundKindsOf：有部件绑了骨才算（骨架态可见面的判据）', () => {
    const bare = proto({
      kind: 'bare',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'box', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    expect([...boundKindsOf([arm(), bare])]).toEqual(['arm2']);
    expect(partBindsOf(bare)).toEqual([{ id: 'box', bone: null }]);
  });
});

describe('删骨时 clip 侧只剩姿态轨道（绑定已经不是 clip 的事）', () => {
  it('清掉 `pose:<骨>` 轨道并报数', () => {
    const clip = clipOf([
      { action: 'appear', params: { proto: 'arm2', x: 0, y: 0 } },
      { action: 'pose:b', params: { deg: 30 } },
      { action: 'pose:a', params: { deg: 10 } },
    ]);
    const out = dropBoneTracks(clip, 'b');
    expect(out.tracks).toBe(1);
    expect(out.clip.behaviors.some((item) => item.action === 'pose:b')).toBe(false);
    expect(out.clip.behaviors.some((item) => item.action === 'pose:a')).toBe(true);
  });

  it('没有轨道就返回同一份（调用方据此跳过写盘）', () => {
    const clip = clipOf([{ action: 'appear', params: { proto: 'arm2', x: 0, y: 0 } }]);
    expect(dropBoneTracks(clip, 'b').clip).toBe(clip);
  });
});
