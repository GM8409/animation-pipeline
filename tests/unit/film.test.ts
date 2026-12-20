// 全片时间轴 + 跨段转场（尤其 morph / PPT 平滑转场）的纯函数用例。
import { describe, expect, it } from 'vitest';
import type { ClipCore, ClipInstance, CoreCard, CoreText } from '../../contract/schema/clip-core.ts';
import { buildFilmTimeline, filmFrameAt } from '../../runtime/film.ts';
import { cardFillOf, cardFillOpacity } from '../../runtime/core-card.ts';

const card = (overrides: Partial<CoreCard> = {}): CoreCard => ({
  width: 200,
  height: 100,
  radius: 12,
  fill: '#000000',
  borderWidth: 0,
  borderColor: '#000000',
  ...overrides,
});

const text = (overrides: Partial<CoreText> = {}): CoreText => ({
  content: '标题',
  fontSize: 40,
  color: '#ffffff',
  weight: 'bold',
  lineHeight: 1.2,
  align: 'center',
  vertical: 'middle',
  width: 400,
  minHeight: 60,
  ...overrides,
});

const cardInstance = (id: string, overrides: Partial<ClipInstance> = {}): ClipInstance => ({
  id,
  proto: '',
  card: card(),
  existence: { at: 0, dur: 3 },
  placement: { x: 100, y: 100, rot: 0, scale: 1 },
  ...overrides,
});

const textInstance = (id: string, overrides: Partial<ClipInstance> = {}): ClipInstance => ({
  id,
  proto: '',
  text: text(),
  existence: { at: 0, dur: 3 },
  placement: { x: 100, y: 100, rot: 0, scale: 1 },
  ...overrides,
});

const clip = (id: string, duration: number, instances: ClipInstance[], transitionIn?: ClipCore['transitionIn']): ClipCore => ({
  id,
  duration,
  ...(transitionIn === undefined ? {} : { transitionIn }),
  exit: { kind: 'cut' },
  instances,
});

describe('buildFilmTimeline', () => {
  it('按顺序拼起止与总时长；第一段的 transitionIn 不生效', () => {
    const a = clip('a', 3, []);
    const b = clip('b', 4, [], { kind: 'morph', dur: 1 });
    const c = clip('c', 2, [], { kind: 'crossfade', dur: 0.5 });
    const timeline = buildFilmTimeline([a, b, c]);
    expect(timeline.total).toBe(9);
    expect(timeline.entries.map((entry) => [entry.clip.id, entry.start, entry.end])).toEqual([
      ['a', 0, 3],
      ['b', 3, 7],
      ['c', 7, 9],
    ]);
    expect(timeline.entries[0]?.transitionIn).toBeUndefined();
    expect(timeline.entries[1]?.transitionIn).toEqual({ kind: 'morph', dur: 1 });
    expect(timeline.entries[2]?.transitionIn).toEqual({ kind: 'crossfade', dur: 0.5 });
  });
});

describe('filmFrameAt · 普通帧与边界', () => {
  it('没有片段返回 null；段边界与段内时刻取对应片段', () => {
    expect(filmFrameAt([], 0)).toBeNull();
    const a = clip('a', 2, [cardInstance('hero')]);
    const b = clip('b', 2, [cardInstance('hero', { placement: { x: 500, y: 400, rot: 0, scale: 1 } })]);
    const clips = [a, b];
    expect(filmFrameAt(clips, 0)?.clipId).toBe('a');
    expect(filmFrameAt(clips, 1.99)?.clipId).toBe('a');
    expect(filmFrameAt(clips, 2)?.clipId).toBe('b');
    expect(filmFrameAt(clips, 2)?.localT).toBe(0);
    const end = filmFrameAt(clips, 99);
    expect(end?.clipId).toBe('b');
    expect(end?.localT).toBe(2);
    expect(end?.transition).toBeNull();
  });

  it('crossfade：前半段叠化两段，两张都在且 alpha 互补', () => {
    const a = clip('a', 3, [cardInstance('a1')]);
    const b = clip('b', 3, [cardInstance('b1')], { kind: 'crossfade', dur: 1 });
    const frame = filmFrameAt([a, b], 3.5);
    expect(frame?.transition?.kind).toBe('crossfade');
    expect(frame?.layers.map((layer) => [layer.state.id, layer.state.alpha])).toEqual([
      ['a1', 0.5],
      ['b1', 0.5],
    ]);
  });

  it('dip：先压暗上一段，再亮起下一段（中点两段都不可见）', () => {
    const a = clip('a', 3, [cardInstance('a1')]);
    const b = clip('b', 3, [cardInstance('b1')], { kind: 'dip', dur: 1 });
    const early = filmFrameAt([a, b], 3.25);
    const easedQuarter = 0.25 * 0.25 * (3 - 2 * 0.25);
    expect(early?.transition?.eased).toBeCloseTo(easedQuarter, 6);
    expect(early?.layers[0]?.state.alpha).toBeCloseTo(1 - 2 * easedQuarter, 5);
    expect(early?.layers[1]?.state.alpha).toBeCloseTo(0, 5);
    const middle = filmFrameAt([a, b], 3.5);
    expect(middle?.layers.every((layer) => layer.state.alpha === 0)).toBe(true);
    const late = filmFrameAt([a, b], 3.75);
    expect(late?.layers[1]?.state.alpha).toBeCloseTo(1 - 2 * easedQuarter, 5);
    expect(late?.layers[0]?.state.alpha).toBeCloseTo(0, 5);
  });
});

describe('filmFrameAt · morph（PPT 平滑转场）', () => {
  it('同 id 卡片：基础变换 + 宽高/圆角/颜色平滑插值；0s 等于上一段末帧，dur 后等于本段真帧', () => {
    const a = clip(
      'a',
      3,
      [
        cardInstance('hero', {
          card: card({ width: 200, height: 100, radius: 12, fill: '#000000' }),
          placement: { x: 100, y: 100, rot: 170, scale: 1 },
        }),
      ],
    );
    const b = clip(
      'b',
      4,
      [
        cardInstance('hero', {
          card: card({ width: 600, height: 300, radius: 32, fill: '#ffffff' }),
          placement: { x: 500, y: 300, rot: -170, scale: 2 },
          existence: { at: 0, dur: 4 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const clips = [a, b];

    // 入口 0s：画面仍等于上一段末帧（同位置 / 同大小 / 同色）。
    const atStart = filmFrameAt(clips, 3);
    expect(atStart?.transition?.kind).toBe('morph');
    expect(atStart?.transition?.progress).toBe(0);
    const startLayer = atStart?.layers.find((layer) => layer.state.id === 'hero');
    expect(startLayer?.state.base).toEqual({ x: 100, y: 100, rot: 170, scale: 1 });
    expect(startLayer?.instance.card).toEqual(card({ width: 200, height: 100, radius: 12, fill: '#000000' }));
    expect(startLayer?.state.alpha).toBe(1);

    // 中转 0.5s：inOut(0.5)=0.5；旋转走最短弧 170→-170 经过 180。
    const mid = filmFrameAt(clips, 3.5);
    expect(mid?.transition?.progress).toBeCloseTo(0.5, 6);
    expect(mid?.transition?.eased).toBeCloseTo(0.5, 6);
    const midLayer = mid?.layers.find((layer) => layer.state.id === 'hero');
    expect(midLayer?.state.base.x).toBeCloseTo(300, 5);
    expect(midLayer?.state.base.y).toBeCloseTo(200, 5);
    expect(midLayer?.state.base.scale).toBeCloseTo(1.5, 5);
    expect(midLayer?.state.base.rot).toBeCloseTo(180, 5);
    expect(midLayer?.instance.card?.width).toBeCloseTo(400, 5);
    expect(midLayer?.instance.card?.height).toBeCloseTo(200, 5);
    expect(midLayer?.instance.card?.radius).toBeCloseTo(22, 5);
    expect(midLayer?.instance.card?.fill).toBe('rgba(128, 128, 128, 1)');

    // 转场末尾：精确落到本段在 dur 时刻的真帧。
    const atEnd = filmFrameAt(clips, 4);
    expect(atEnd?.transition).toBeNull();
    const endLayer = atEnd?.layers.find((layer) => layer.state.id === 'hero');
    expect(endLayer?.state.base).toEqual({ x: 500, y: 300, rot: -170, scale: 2 });
    expect(endLayer?.instance.card?.width).toBe(600);
    expect(endLayer?.instance.card?.fill).toBe('#ffffff');
  });

  it('卡片透明填充与虚线边线：跨段同 id morph 时两端保持自己的样式', () => {
    const a = clip('a', 3, [
      cardInstance('frame', {
        card: card({ fillOpacity: 0, borderStyle: 'dashed', borderWidth: 4, borderColor: '#ffcf6a' }),
        placement: { x: 300, y: 200, rot: 0, scale: 1 },
      }),
    ]);
    const b = clip(
      'b',
      3,
      [
        cardInstance('frame', {
          card: card({ fillOpacity: 0, borderStyle: 'dashed', borderWidth: 4, borderColor: '#ffcf6a' }),
          placement: { x: 1200, y: 600, rot: 0, scale: 1 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const mid = filmFrameAt([a, b], 3.5);
    const layer = mid?.layers.find((item) => item.state.id === 'frame');
    expect(layer?.instance.card).toBeDefined();
    if (layer?.instance.card === undefined) return;
    expect(cardFillOpacity(layer.instance.card)).toBe(0);
    expect(cardFillOf(layer.instance.card)).toBeUndefined();
    expect(layer.instance.card.borderStyle).toBe('dashed');
    expect(layer.instance.card.borderWidth).toBe(4);
    expect(layer.instance.card.fillTransparent).toBeUndefined();
    expect(layer.state.base.x).toBeCloseTo(750, 5);
  });

  it('卡片有色↔无色：morph 中 fillOpacity 直接数值插值，按半透明填充连续淡出/淡入', () => {
    const filled = clip('a', 3, [
      cardInstance('frame', {
        card: card({ fill: '#000000', borderWidth: 2, borderColor: '#000000' }),
        placement: { x: 300, y: 200, rot: 0, scale: 1 },
      }),
    ]);
    const hollow = clip(
      'b',
      3,
      [
        cardInstance('frame', {
          card: card({
            fill: '#ffffff',
            fillOpacity: 0,
            borderStyle: 'dashed',
            borderWidth: 4,
            borderColor: '#ffcf6a',
          }),
          placement: { x: 300, y: 200, rot: 0, scale: 1 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const mid = filmFrameAt([filled, hollow], 3.5);
    const midCard = mid?.layers.find((item) => item.state.id === 'frame')?.instance.card;
    expect(midCard?.fillOpacity).toBeCloseTo(0.5, 6);
    expect(midCard?.fill).toBe('rgba(128, 128, 128, 1)');
    expect(cardFillOf(midCard!)).toBe('rgba(128, 128, 128, 0.5)');
    expect(midCard?.fillTransparent).toBeUndefined();
    expect(midCard?.borderStyle).toBe('dashed');
    // 反向（透明→有色）中点同样是半透明填充。
    const filledNext = clip(
      'c',
      3,
      [cardInstance('frame', { card: card({ fill: '#000000', borderWidth: 2, borderColor: '#000000' }) })],
      { kind: 'morph', dur: 1 },
    );
    const reverse = filmFrameAt([hollow, filledNext], 3.5);
    const reverseCard = reverse?.layers.find((item) => item.state.id === 'frame')?.instance.card;
    expect(reverseCard?.fillOpacity).toBeCloseTo(0.5, 6);
    expect(reverseCard?.fill).toBe('rgba(128, 128, 128, 1)');
    expect(cardFillOf(reverseCard!)).toBe('rgba(128, 128, 128, 0.5)');
    // 转场前半段就已经在淡出：不是旧行为那种 p<0.5 全填充 / p≥0.5 突然无填充。
    // t=3.25 → raw p=0.25，缓动 smoothstep(0.25)=0.15625 → fillOpacity=0.84375。
    const early = filmFrameAt([filled, hollow], 3.25);
    const earlyCard = early?.layers.find((item) => item.state.id === 'frame')?.instance.card;
    expect(earlyCard?.fillOpacity).toBeCloseTo(0.84375, 6);
    expect(cardFillOf(earlyCard!)).toBe('rgba(40, 40, 40, 0.844)');
  });

  it('卡片 fillOpacity 与旧 fillTransparent 混用：旧透明端按 0 参与插值，连续不透明度可直接互插', () => {
    const legacyHollow = clip('legacy', 3, [
      cardInstance('frame', {
        card: card({ fill: '#ffffff', fillTransparent: true, borderWidth: 4, borderColor: '#ffcf6a' }),
        placement: { x: 300, y: 200, rot: 0, scale: 1 },
      }),
    ]);
    const partial = clip(
      'partial',
      3,
      [
        cardInstance('frame', {
          card: card({ fill: '#ffffff', fillOpacity: 0.8, borderWidth: 4, borderColor: '#ffcf6a' }),
          placement: { x: 300, y: 200, rot: 0, scale: 1 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const midCard = filmFrameAt([legacyHollow, partial], 3.5)?.layers.find((item) => item.state.id === 'frame')?.instance.card;
    expect(midCard?.fillOpacity).toBeCloseTo(0.4, 6);
    expect(midCard?.fillTransparent).toBeUndefined();
  });

  it('同一条时间轴里转场占后一段开头 dur 秒；dur 之后照常显示后一段自己的运动', () => {
    const a = clip('a', 3, [cardInstance('hero')]);
    const b = clip('b', 3, [cardInstance('hero', { existence: { at: 0, dur: 3 }, placement: { x: 500, y: 100, rot: 0, scale: 1 } })], {
      kind: 'morph',
      dur: 1,
    });
    expect(filmFrameAt([a, b], 4.01)?.transition).toBeNull();
    expect(filmFrameAt([a, b], 4.5)?.layers[0]?.state.base.x).toBe(500);
  });

  it('文字：内容不变时长宽/字号/字色一起插值；内容变了则旧字淡出、新字同位淡入', () => {
    const a = clip('a', 3, [
      textInstance('title', { text: text({ content: '旧标题', fontSize: 40, color: '#ffffff', width: 400 }) }),
    ]);
    const b = clip(
      'b',
      3,
      [
        textInstance('title', {
          text: text({ content: '新标题', fontSize: 80, color: '#ff0000', width: 800 }),
          placement: { x: 500, y: 100, rot: 0, scale: 1 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const early = filmFrameAt([a, b], 3.25);
    const q = 0.25 * 0.25 * (3 - 2 * 0.25); // eased('inOut', 0.25) = 0.15625
    const earlyOld = early?.layers.find((layer) => layer.instance.text?.content === '旧标题');
    expect(earlyOld?.state.base.x).toBeCloseTo(100 + 400 * q, 5);
    expect(earlyOld?.state.alpha).toBeCloseTo(1 - 2 * q, 5);
    expect(earlyOld?.instance.text?.fontSize).toBeCloseTo(40 + 40 * q, 5);
    expect(earlyOld?.instance.text?.width).toBeCloseTo(400 + 400 * q, 5);
    expect(early?.layers.some((layer) => layer.instance.text?.content === '新标题')).toBe(false);

    const mid = filmFrameAt([a, b], 3.5);
    expect(mid?.layers).toHaveLength(0); // 中点旧字已退完、新字尚未进，避免双层叠字重影

    const late = filmFrameAt([a, b], 3.75);
    const qLate = 0.75 * 0.75 * (3 - 2 * 0.75); // eased('inOut', 0.75) = 0.84375
    const lateNew = late?.layers.find((layer) => layer.instance.text?.content === '新标题');
    expect(lateNew?.state.base.x).toBeCloseTo(100 + 400 * qLate, 5);
    expect(lateNew?.state.alpha).toBeCloseTo(2 * qLate - 1, 5);
    expect(lateNew?.instance.text?.fontSize).toBeCloseTo(40 + 40 * qLate, 5);
    expect(lateNew?.instance.text?.width).toBeCloseTo(400 + 400 * qLate, 5);
    expect(late?.layers.some((layer) => layer.instance.text?.content === '旧标题')).toBe(false);

    const same = clip(
      'same',
      3,
      [
        textInstance('title', {
          text: text({ content: '旧标题', fontSize: 80, color: '#ff0000', width: 800 }),
          placement: { x: 100, y: 100, rot: 0, scale: 1 },
        }),
      ],
      { kind: 'morph', dur: 1 },
    );
    const sameMid = filmFrameAt([a, same], 3.5);
    expect(sameMid?.layers).toHaveLength(1);
    expect(sameMid?.layers[0]?.instance.text?.content).toBe('旧标题');
    expect(sameMid?.layers[0]?.instance.text?.fontSize).toBeCloseTo(60, 5);
    expect(sameMid?.layers[0]?.state.alpha).toBe(1);
  });

  it('跨段不匹配的实例交叉淡入淡出；同 id 但类型不同（卡片↔文字）不算同一个实例', () => {
    const a = clip('a', 3, [cardInstance('stay'), cardInstance('onlyA'), cardInstance('mix')]);
    const b = clip(
      'b',
      3,
      [cardInstance('stay', { placement: { x: 300, y: 100, rot: 0, scale: 1 } }), cardInstance('onlyB'), textInstance('mix')],
      { kind: 'morph', dur: 1 },
    );
    const mid = filmFrameAt([a, b], 3.5);
    const layers = mid?.layers ?? [];
    const stay = layers.filter((layer) => layer.state.id === 'stay');
    expect(stay).toHaveLength(1);
    expect(stay[0]?.state.base.x).toBe(200);
    expect(layers.find((layer) => layer.state.id === 'onlyA')?.state.alpha).toBeCloseTo(0.5, 5);
    expect(layers.find((layer) => layer.state.id === 'onlyB')?.state.alpha).toBeCloseTo(0.5, 5);
    const mix = layers.filter((layer) => layer.state.id === 'mix');
    expect(mix).toHaveLength(2);
    expect(mix.map((layer) => layer.instance.card !== undefined ? 'card' : 'text').sort()).toEqual(['card', 'text']);
    expect(mix.every((layer) => layer.state.alpha === 0.5)).toBe(true);
  });
});

describe('filmFrameAt · reveal（圆形揭示 / 主题切换）', () => {
  it('底层旧段整幅、上层新段裁在右上角扩张圆里；圆内同 id 实例继续 morph，未匹配实例按 p 淡入', () => {
    const a: ClipCore = {
      ...clip('day', 3, [
        cardInstance('orb', {
          card: card({ fill: '#f6b73c', radius: 50 }),
          placement: { x: 100, y: 100, rot: 0, scale: 1 },
        }),
        cardInstance('oldOnly'),
      ]),
      background: '#f4efe2',
    };
    const b: ClipCore = {
      ...clip(
        'night',
        3,
        [
          cardInstance('orb', {
            card: card({ fill: '#dfe7ff', radius: 50 }),
            placement: { x: 500, y: 100, rot: 0, scale: 1 },
          }),
          cardInstance('newOnly'),
        ],
        { kind: 'reveal', dur: 1 },
      ),
      background: '#0b1020',
    };
    const clips = [a, b];

    const atStart = filmFrameAt(clips, 3);
    expect(atStart?.transition?.kind).toBe('reveal');
    expect(atStart?.transition?.progress).toBe(0);
    expect(atStart?.background).toBe('#0b1020');
    expect(atStart?.scenes).toHaveLength(2);
    expect(atStart?.scenes?.[0]?.background).toBe('#f4efe2');
    expect(atStart?.scenes?.[0]?.layers.map((layer) => layer.state.id)).toEqual(['orb', 'oldOnly']);
    expect(atStart?.scenes?.[0]?.circle).toBeUndefined();
    expect(atStart?.scenes?.[1]?.background).toBe('#0b1020');
    expect(atStart?.scenes?.[1]?.circle).toEqual({ ox: 1, oy: 0, radius: 0 });

    const mid = filmFrameAt(clips, 3.5);
    expect(mid?.transition?.eased).toBeCloseTo(0.5, 6);
    expect(mid?.scenes?.[1]?.circle).toEqual({ ox: 1, oy: 0, radius: 0.5 });
    const orb = mid?.scenes?.[1]?.layers.find((layer) => layer.state.id === 'orb');
    expect(orb?.state.base.x).toBeCloseTo(300, 5);
    expect(orb?.instance.card?.fill).toBe('rgba(235, 207, 158, 1)');
    const top = mid?.scenes?.[1]?.layers ?? [];
    expect(top.some((layer) => layer.state.id === 'oldOnly')).toBe(false);
    expect(top.find((layer) => layer.state.id === 'newOnly')?.state.alpha).toBeCloseTo(0.5, 5);
    expect(mid?.layers.map((layer) => layer.state.id).sort()).toEqual(['newOnly', 'orb']);

    const atEnd = filmFrameAt(clips, 4);
    expect(atEnd?.transition).toBeNull();
    expect(atEnd?.scenes).toBeUndefined();
    expect(atEnd?.background).toBe('#0b1020');
    expect(atEnd?.layers.map((layer) => layer.state.id)).toEqual(['orb', 'newOnly']);
  });

  it('普通帧带片段背景覆盖；没设 background 时回落 null（由渲染层回落工程背景）', () => {
    const a: ClipCore = { ...clip('a', 2, []), background: '#ffffff' };
    const b = clip('b', 2, []);
    expect(filmFrameAt([a, b], 0.5)?.background).toBe('#ffffff');
    expect(filmFrameAt([a, b], 2.5)?.background).toBeNull();
    const reveal = filmFrameAt([a, { ...b, transitionIn: { kind: 'reveal', dur: 0.5 } }], 2.25);
    expect(reveal?.scenes?.[0]?.background).toBe('#ffffff');
    expect(reveal?.scenes?.[1]?.background).toBeNull();
  });
});