// 字幕（屏幕 HUD 层）与 clip.camera 进成片帧的口径；PPT 拍点/字幕过滤。
import { describe, expect, it } from 'vitest';
import type { ClipCore, ClipInstance, CoreCamera, CoreText } from '../../contract/schema/clip-core.ts';
import { ClipCoreSchema } from '../../contract/schema/clip-core.ts';
import { cameraAt } from '../../runtime/camera.ts';
import type { CameraOutput } from '../../runtime/camera.ts';
import { clipFrameAt, filmFrameAt } from '../../runtime/film.ts';
import { autoClipBeats } from '../../runtime/film-ppt.ts';
import { isSubtitleInstance, subtitleBottomGap, subtitleCenterInOutput, subtitleRectInOutput } from '../../runtime/subtitle.ts';

const project: CameraOutput = { output: { w: 1920, h: 1080 } };

const text = (overrides: Partial<CoreText> = {}): CoreText => ({
  content: '字幕文本',
  fontSize: 40,
  color: '#ffffff',
  weight: 'normal',
  lineHeight: 1.2,
  align: 'center',
  vertical: 'middle',
  width: 1400,
  minHeight: 0,
  ...overrides,
});

const textInstance = (id: string, overrides: Partial<ClipInstance> = {}): ClipInstance => ({
  id,
  proto: '',
  text: text(),
  existence: { at: 0, dur: 2 },
  placement: { x: 100, y: 100, rot: 0, scale: 1 },
  ...overrides,
});

const clip = (id: string, duration: number, instances: ClipInstance[], extra: Partial<ClipCore> = {}): ClipCore => ({
  id,
  duration,
  exit: { kind: 'cut' },
  instances,
  ...extra,
});

const camera = (keys: { t: number; cx: number; cy: number; zoom: number }[]): CoreCamera => ({
  cx: keys[0]?.cx ?? 960,
  cy: keys[0]?.cy ?? 540,
  zoom: keys[0]?.zoom ?? 1,
  keys,
});

describe('subtitle schema / 锚定几何', () => {
  it('CoreTextSchema 接受可选 subtitle（缺省仍合法），严格模式仍拒绝未知字段', () => {
    const base = clip('a', 2, [textInstance('t')]);
    expect(ClipCoreSchema.parse(base).instances[0]?.text?.subtitle).toBeUndefined();
    const sub = clip('a', 2, [textInstance('t', { text: text({ subtitle: true }) })]);
    expect(ClipCoreSchema.parse(sub).instances[0]?.text?.subtitle).toBe(true);
    const bad = { ...base, instances: [{ ...textInstance('t'), text: { ...text(), subtitle: 'yes' } }] };
    expect(() => ClipCoreSchema.parse(bad)).toThrow();
  });

  it('字幕框：水平居中、底边距 7% 画幅高，多行只向上长', () => {
    expect(subtitleBottomGap(1080)).toBe(76);
    const rect = subtitleRectInOutput(600, 90, 1920, 1080);
    expect(rect).toEqual({ x: 660, y: 1080 - 76 - 90, w: 600, h: 90 });
    const center = subtitleCenterInOutput(600, 90, 1920, 1080);
    expect(center.x).toBe(960);
    expect(center.y).toBe(rect.y + 45);
  });
});

describe('clipFrameAt / filmFrameAt · 字幕是独立屏幕层，不跟镜头', () => {
  it('字幕从 layers 拆到 subtitles；placement / motion 不改字幕语义', () => {
    const sub = textInstance('sub', {
      text: text({ subtitle: true }),
      placement: { x: 200, y: 200, rot: 20, scale: 2 },
      motion: { base: { x: [{ t: 0, v: 100 }, { t: 1, v: 800 }] } },
    });
    const title = textInstance('title');
    const c = clip('a', 2, [title, sub]);
    const frame = clipFrameAt(c, 1, 0, project);
    expect(frame.layers.map((layer) => layer.state.id)).toEqual(['title']);
    expect(frame.subtitles?.map((layer) => layer.state.id)).toEqual(['sub']);
    expect(isSubtitleInstance(sub)).toBe(true);
    expect(isSubtitleInstance(title)).toBe(false);
  });

  it('没有 camera 时 frame.camera = 完整输出画幅；有 camera 关键帧时按局部时刻取景', () => {
    const plain = clip('a', 2, [textInstance('t')]);
    const full = clipFrameAt(plain, 0, 0, project).camera;
    expect(full).toMatchObject({ x: 0, y: 0, w: 1920, h: 1080, zoom: 1, cx: 960, cy: 540 });

    const cam = camera([
      { t: 0, cx: 960, cy: 540, zoom: 1 },
      { t: 2, cx: 480, cy: 270, zoom: 2 },
    ]);
    const zoomed = clip('b', 2, [textInstance('t')], { camera: cam });
    const early = clipFrameAt(zoomed, 0, 0, project).camera;
    const mid = clipFrameAt(zoomed, 1, 0, project).camera;
    const late = clipFrameAt(zoomed, 2, 0, project).camera;
    expect(early).toMatchObject({ x: 0, y: 0, w: 1920, h: 1080, zoom: 1 });
    expect(mid?.zoom).toBeCloseTo(1.5, 5);
    expect(mid?.w).toBeCloseTo(1920 / 1.5, 5);
    expect(mid!.x + mid!.w / 2).toBeCloseTo(720, 5);
    expect(late).toMatchObject({ zoom: 2, w: 960, h: 540 });
    expect(late?.x).toBeCloseTo(0, 5);
    expect(late?.y).toBeCloseTo(0, 5);
    expect(cameraAt(zoomed, project, 2).zoom).toBe(2);
  });

  it('字幕不随镜头变化：同一字幕在 camera 推近前后位置都是底部安全区（由独立 subtitles 层表达）', () => {
    const sub = textInstance('sub', { text: text({ subtitle: true }) });
    const c = clip('a', 2, [sub], {
      camera: camera([
        { t: 0, cx: 960, cy: 540, zoom: 1 },
        { t: 2, cx: 480, cy: 270, zoom: 2 },
      ]),
    });
    const f0 = clipFrameAt(c, 0, 0, project);
    const f2 = clipFrameAt(c, 2, 0, project);
    expect(f0.camera?.zoom).toBe(1);
    expect(f2.camera?.zoom).toBe(2);
    expect(f0.camera?.w).not.toBe(f2.camera?.w);
    expect(f0.subtitles?.[0]?.state.base.x).toBe(f2.subtitles?.[0]?.state.base.x);
    expect(f0.subtitles?.[0]?.instance.text?.subtitle).toBe(true);
    expect(f0.subtitles?.[0]?.camera).toBeUndefined();
  });
});

describe('跨段转场 · 各侧保留镜头，字幕在屏幕层叠化', () => {
  const a = clip('a', 2, [textInstance('subA', { text: text({ content: 'A', subtitle: true }) })], {
    camera: camera([{ t: 0, cx: 960, cy: 540, zoom: 1 }]),
  });
  const b = clip('b', 2, [textInstance('subB', { text: text({ content: 'B', subtitle: true }) })], {
    transitionIn: { kind: 'crossfade', dur: 1 },
    camera: camera([{ t: 0, cx: 480, cy: 270, zoom: 2 }]),
  });

  it('crossfade：不同文案字幕前半段只淡出旧字幕、后半段只淡入新字幕，中点不重影', () => {
    const early = filmFrameAt([a, b], 2.25, project);
    expect(early?.transition?.kind).toBe('crossfade');
    // 两段都只有字幕，没有舞台层；前半段旧字幕仍在淡出，新字幕还没出现。
    expect(early?.layers).toEqual([]);
    expect(early?.subtitles?.map((layer) => layer.state.id)).toEqual(['subA']);
    const mid = filmFrameAt([a, b], 2.5, project);
    expect(mid?.subtitles).toBeUndefined();
    const late = filmFrameAt([a, b], 2.75, project);
    expect(late?.subtitles?.map((layer) => layer.state.id)).toEqual(['subB']);
  });

  it('同 id 同文案的字幕跨段保持连续，不闪断', () => {
    const sameA = clip('a', 2, [textInstance('sub', { text: text({ content: '同一句', subtitle: true }) })]);
    const sameB = clip('b', 2, [textInstance('sub', { text: text({ content: '同一句', subtitle: true }) })], {
      transitionIn: { kind: 'morph', dur: 1 },
    });
    const mid = filmFrameAt([sameA, sameB], 2.5, project);
    expect(mid?.subtitles?.map((layer) => [layer.state.id, layer.state.alpha])).toEqual([['sub', 1]]);
  });

  it('morph 中点：舞台层用新旧镜头插值；reveal 两个场景各带旧/新镜头', () => {
    const card = (id: string, x: number): ClipInstance => ({
      id,
      proto: '',
      existence: { at: 0, dur: 2 },
      placement: { x, y: 540, rot: 0, scale: 1 },
      card: { width: 100, height: 80, radius: 8, fill: '#3d5a80', borderWidth: 0, borderColor: '#fff' },
    });
    const a2 = clip('a', 2, [card('c', 300)], { camera: camera([{ t: 0, cx: 960, cy: 540, zoom: 1 }]) });
    const b2 = clip('b', 2, [card('c', 700)], {
      transitionIn: { kind: 'morph', dur: 1 },
      camera: camera([{ t: 0, cx: 480, cy: 270, zoom: 2 }]),
    });
    const mix = filmFrameAt([a2, b2], 2.5, project);
    expect(mix?.layers[0]?.camera?.zoom).toBeCloseTo(1.5, 5);
    expect(mix?.camera?.zoom).toBeCloseTo(1.5, 5);

    const b3 = clip('b', 2, [card('c', 700)], {
      transitionIn: { kind: 'reveal', dur: 1 },
      camera: camera([{ t: 0, cx: 480, cy: 270, zoom: 2 }]),
    });
    const rev = filmFrameAt([a2, b3], 2.5, project);
    expect(rev?.scenes?.length).toBe(2);
    expect(rev?.scenes?.[0]?.camera?.zoom).toBe(1);
    expect(rev?.scenes?.[1]?.camera?.zoom).toBe(2);
    // reveal 的圆内匹配层镜头取插值。
    expect(rev?.layers[0]?.camera?.zoom).toBeCloseTo(1.5, 5);
  });
});

describe('autoClipBeats · 字幕不进 PPT 画面也不参与自动落拍', () => {
  it('只有字幕关键帧的片段没有拍点；舞台关键帧照常计拍', () => {
    const stageCard: ClipInstance = {
      id: 'stage',
      proto: '',
      existence: { at: 0, dur: 4 },
      placement: { x: 300, y: 540, rot: 0, scale: 1 },
      motion: { base: { x: [{ t: 0, v: 300 }, { t: 2, v: 500 }] } },
      card: { width: 100, height: 80, radius: 8, fill: '#111', borderWidth: 0, borderColor: '#fff' },
    };
    const sub: ClipInstance = textInstance('sub', {
      text: text({ subtitle: true }),
      existence: { at: 0, dur: 4 },
      motion: { base: { x: [{ t: 0, v: 100 }, { t: 0.5, v: 800 }, { t: 1.5, v: 200 }] } },
    });
    const c = clip('p', 4, [stageCard, sub]);
    expect(autoClipBeats(c, 0)).toEqual([2]);

    const subtitleOnly = clip('s', 3, [
      textInstance('sub', {
        text: text({ subtitle: true }),
        existence: { at: 0, dur: 3 },
        motion: { base: { x: [{ t: 0, v: 100 }, { t: 1.5, v: 900 }] } },
      }),
    ]);
    expect(autoClipBeats(subtitleOnly, 0)).toEqual([]);
  });
});