// 跨帧转场合成：morph / reveal / crossfade / dip 的纯函数内核。
// 输入是两帧“已求值”的层（而非 ClipCore），所以既服务全片时间轴，也服务 PPT 页间任意帧转场。
import type {
  ClipInstance,
  CoreCard,
  CoreText,
  CoreTransform,
  CoreTransition,
} from '../contract/schema/clip-core.ts';
import { shortestAngleDelta } from './core-eval.ts';
import type { CoreInstanceState } from './core-eval.ts';
import { cardFillOpacity } from './core-card.ts';
import { lerpCameraView } from './camera.ts';
import type { CameraView } from './camera.ts';
import type { FilmLayer, FilmScene } from './film-types.ts';
import { lerp } from './time.ts';

const EPS = 1e-9;

export interface FilmContent {
  readonly background: string | null;
  readonly layers: readonly FilmLayer[];
  readonly camera?: CameraView;
  readonly subtitles?: readonly FilmLayer[];
}

export interface MixedFilmContent {
  readonly layers: readonly FilmLayer[];
  readonly scenes?: readonly FilmScene[];
  readonly camera?: CameraView;
  readonly subtitles?: readonly FilmLayer[];
}

const layerOf = (instance: ClipInstance, state: CoreInstanceState, camera?: CameraView): FilmLayer => ({
  instance,
  state,
  ...(camera === undefined ? {} : { camera }),
});

const blendedCamera = (from: CameraView | undefined, to: CameraView | undefined, p: number): CameraView | undefined => {
  if (from === undefined) return to;
  if (to === undefined) return from;
  const outW = from.w * from.zoom;
  const outH = from.h * from.zoom;
  return lerpCameraView(from, to, p, { output: { w: outW, h: outH } });
};

/**
 * 字幕跨段转场：屏幕空间按进度切换（不参与 morph 几何插值）。
 *   - 同 id 且文案相同的字幕视为同一条，直接沿用（alpha 随进度插值），跨段不闪；
 *   - 文案不同的字幕：前半段旧字幕淡出，后半段新字幕淡入，避免两行字叠在一起成重影。
 * dip 的压暗节奏天然就是「前半天旧、后半天新」，所有转场统一用这套口径。
 */
const mixSubtitles = (
  from: readonly FilmLayer[],
  to: readonly FilmLayer[],
  _kind: CoreTransition['kind'],
  p: number,
): FilmLayer[] => {
  const toById = new Map(to.map((layer) => [layer.state.id, layer] as const));
  const matched = new Set<string>();
  const out: FilmLayer[] = [];
  const fromOut = Math.max(0, 1 - 2 * p);
  const toIn = Math.max(0, 2 * p - 1);
  for (const layer of from) {
    const target = toById.get(layer.state.id);
    if (
      target !== undefined &&
      target.instance.text?.content === layer.instance.text?.content &&
      target.instance.text?.formula === layer.instance.text?.formula
    ) {
      matched.add(target.state.id);
      const alpha = lerp(layer.state.alpha, target.state.alpha, p);
      if (alpha > EPS) out.push(layerOf(target.instance, withAlpha(target.state, alpha)));
      continue;
    }
    const alpha = layer.state.alpha * fromOut;
    if (alpha > EPS) out.push(layerOf(layer.instance, withAlpha(layer.state, alpha)));
  }
  for (const layer of to) {
    if (matched.has(layer.state.id)) continue;
    const alpha = layer.state.alpha * toIn;
    if (alpha > EPS) out.push(layerOf(layer.instance, withAlpha(layer.state, alpha)));
  }
  return out;
};

const withAlpha = (state: CoreInstanceState, alpha: number): CoreInstanceState => ({
  ...state,
  alpha: Math.max(0, Math.min(1, alpha)),
});

/** 基础变换插值：位置/缩放线性，旋转沿最短弧。 */
export function lerpTransform(from: CoreTransform, to: CoreTransform, p: number): CoreTransform {
  if (p <= 0) return from;
  if (p >= 1) return to;
  return {
    x: lerp(from.x, to.x, p),
    y: lerp(from.y, to.y, p),
    rot: from.rot + shortestAngleDelta(from.rot, to.rot) * p,
    scale: lerp(from.scale, to.scale, p),
  };
}

interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const parseColor = (raw: string): Rgba | null => {
  const text = raw.trim();
  const hex = /^#([0-9a-f]+)$/i.exec(text)?.[1];
  if (hex !== undefined) {
    const read = (start: number, len: number): number =>
      len === 1
        ? parseInt(hex.slice(start, start + 1) + hex.slice(start, start + 1), 16)
        : parseInt(hex.slice(start, start + 2), 16);
    if (hex.length === 3) return { r: read(0, 1), g: read(1, 1), b: read(2, 1), a: 1 };
    if (hex.length === 4) return { r: read(0, 1), g: read(1, 1), b: read(2, 1), a: read(3, 1) / 255 };
    if (hex.length === 6) return { r: read(0, 2), g: read(2, 2), b: read(4, 2), a: 1 };
    if (hex.length === 8) return { r: read(0, 2), g: read(2, 2), b: read(4, 2), a: read(6, 2) / 255 };
    return null;
  }
  const fn = /^rgba?\(([^)]+)\)$/i.exec(text)?.[1];
  if (fn === undefined) return null;
  const parts = fn
    .split(/[\s,/]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length < 3) return null;
  const channel = (part: string): number =>
    part.endsWith('%') ? (Number(part.slice(0, -1)) / 100) * 255 : Number(part);
  const r = channel(parts[0] as string);
  const g = channel(parts[1] as string);
  const b = channel(parts[2] as string);
  const a =
    parts[3] === undefined ? 1 : parts[3].endsWith('%') ? Number(parts[3].slice(0, -1)) / 100 : Number(parts[3]);
  if (![r, g, b, a].every((value) => Number.isFinite(value))) return null;
  return { r, g, b, a };
};

const formatColor = (c: Rgba): string =>
  `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number(c.a.toFixed(3))})`;

/** 颜色插值（#rgb/#rgba/#rrggbb/#rrggbbaa/rgb()/rgba()）；解析不了的颜色在中点切换。 */
const lerpColor = (from: string, to: string, p: number): string => {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const a = parseColor(from);
  const b = parseColor(to);
  if (a === null || b === null) return p < 0.5 ? from : to;
  return formatColor({ r: lerp(a.r, b.r, p), g: lerp(a.g, b.g, p), b: lerp(a.b, b.b, p), a: lerp(a.a, b.a, p) });
};

/** 卡片渲染插值：填充色插值 RGB/原色 alpha，填充不透明度直接数值插值（有色↔无色连续淡出/淡入）。 */
const lerpCard = (from: CoreCard, to: CoreCard, p: number): CoreCard => {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const fillOpacity = lerp(cardFillOpacity(from), cardFillOpacity(to), p);
  const borderStyle = p < 0.5 ? from.borderStyle : to.borderStyle;
  return {
    width: lerp(from.width, to.width, p),
    height: lerp(from.height, to.height, p),
    radius: lerp(from.radius, to.radius, p),
    fill: lerpColor(from.fill, to.fill, p),
    ...(fillOpacity < 1 || from.fillOpacity !== undefined || to.fillOpacity !== undefined ? { fillOpacity } : {}),
    borderWidth: lerp(from.borderWidth, to.borderWidth, p),
    borderColor: lerpColor(from.borderColor, to.borderColor, p),
    ...(borderStyle !== undefined ? { borderStyle } : {}),
  };
};

const lerpText = (from: CoreText, to: CoreText, p: number): CoreText => {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const fontFamily = p < 0.5 ? from.fontFamily : to.fontFamily;
  const formula = p < 0.5 ? from.formula : to.formula;
  return {
    content: to.content,
    fontSize: lerp(from.fontSize, to.fontSize, p),
    color: lerpColor(from.color, to.color, p),
    weight: p < 0.5 ? from.weight : to.weight,
    lineHeight: lerp(from.lineHeight, to.lineHeight, p),
    align: p < 0.5 ? from.align : to.align,
    vertical: p < 0.5 ? from.vertical : to.vertical,
    width: lerp(from.width, to.width, p),
    minHeight: lerp(from.minHeight, to.minHeight, p),
    ...(fontFamily !== undefined ? { fontFamily } : {}),
    ...(formula !== undefined ? { formula } : {}),
  };
};

const lerpPose = (
  from: Readonly<Record<string, number>>,
  to: Readonly<Record<string, number>>,
  p: number,
): Record<string, number> => {
  const ids = Array.from(new Set([...Object.keys(from), ...Object.keys(to)])).sort();
  const pose: Record<string, number> = {};
  for (const bone of ids) {
    const a = from[bone] ?? 0;
    const b = to[bone] ?? 0;
    const value = a + shortestAngleDelta(a, b) * p;
    if (Math.abs(value) > EPS) pose[bone] = value;
  }
  return pose;
};

const morphKindOf = (instance: ClipInstance): string => {
  if (instance.card !== undefined) return 'card';
  if (instance.text !== undefined) return 'text';
  return `proto:${instance.proto}`;
};

const canMorph = (from: ClipInstance, to: ClipInstance): boolean =>
  from.id === to.id && morphKindOf(from) === morphKindOf(to);

/** morph：同 id 同类型实例做基础变换 + 固有属性插值；其余实例交叉淡入淡出。 */
const composeMorph = (
  fromLayers: readonly FilmLayer[],
  toLayers: readonly FilmLayer[],
  p: number,
  keepOutgoing = true,
  fromCamera?: CameraView,
  toCamera?: CameraView,
): FilmLayer[] => {
  const morphCamera = blendedCamera(fromCamera, toCamera, p);
  const prevInstances = new Map(fromLayers.map((layer) => [layer.instance.id, layer.instance] as const));
  const prevStateById = new Map(fromLayers.map((layer) => [layer.state.id, layer.state] as const));
  const matched = new Set<string>();
  const incoming: FilmLayer[] = [];
  for (const targetLayer of toLayers) {
    const target = targetLayer.instance;
    const state = targetLayer.state;
    const incomingCamera = targetLayer.camera ?? toCamera;
    const source = prevInstances.get(state.id);
    const sourceState = prevStateById.get(state.id);
    if (source === undefined || sourceState === undefined || !canMorph(source, target)) {
      incoming.push(layerOf(target, withAlpha(state, state.alpha * p), incomingCamera));
      continue;
    }
    matched.add(state.id);
    const fromLayerCamera = fromLayers.find((layer) => layer.state.id === state.id)?.camera ?? fromCamera;
    const mixCamera = blendedCamera(fromLayerCamera, targetLayer.camera ?? toCamera, p) ?? morphCamera;
    const base = lerpTransform(sourceState.base, state.base, p);
    const pose = lerpPose(sourceState.pose, state.pose, p);
    if (source.card !== undefined && target.card !== undefined) {
      const morphed: ClipInstance = { ...target, card: lerpCard(source.card, target.card, p) };
      incoming.push(layerOf(morphed, { ...state, base, pose, alpha: lerp(sourceState.alpha, state.alpha, p) }, mixCamera));
      continue;
    }
    if (source.text !== undefined && target.text !== undefined) {
      const text = lerpText(source.text, target.text, p);
      if (source.text.content === target.text.content) {
        incoming.push(
          layerOf({ ...target, text }, { ...state, base, pose, alpha: lerp(sourceState.alpha, state.alpha, p) }, mixCamera),
        );
      } else {
        // 文字内容变了：前半段旧字原地淡出，后半段新字同位置淡入，避免两层字重叠成重影。
        const oldAlpha = sourceState.alpha * Math.max(0, 1 - 2 * p);
        const newAlpha = state.alpha * Math.max(0, 2 * p - 1);
        if (oldAlpha > EPS) {
          incoming.push(
            layerOf(
              { ...target, text: { ...text, content: source.text.content } },
              { ...state, base, pose, alpha: oldAlpha },
              mixCamera,
            ),
          );
        }
        if (newAlpha > EPS) {
          incoming.push(
            layerOf(
              { ...target, text: { ...text, content: target.text.content } },
              { ...state, base, pose, alpha: newAlpha },
              mixCamera,
            ),
          );
        }
      }
      continue;
    }
    incoming.push(
      layerOf(target, { ...state, base, pose, alpha: lerp(sourceState.alpha, state.alpha, p) }, mixCamera),
    );
  }
  const outgoing: FilmLayer[] = [];
  for (const source of fromLayers) {
    if (matched.has(source.instance.id)) continue;
    if (source.state.alpha * (1 - p) > EPS) {
      outgoing.push(
        layerOf(
          source.instance,
          withAlpha(source.state, source.state.alpha * (1 - p)),
          source.camera ?? fromCamera,
        ),
      );
    }
  }
  if (!keepOutgoing) return incoming;
  return [...outgoing, ...incoming];
};

/** 任意两帧内容之间的转场合成（已套入缓动后的进度 easedP）。 */
export function mixFilmContent(
  from: FilmContent,
  to: FilmContent,
  kind: CoreTransition['kind'],
  easedP: number,
): MixedFilmContent {
  const subtitles = mixSubtitles(from.subtitles ?? [], to.subtitles ?? [], kind, easedP);
  const subtitleField = subtitles.length > 0 ? { subtitles } : {};
  if (kind === 'reveal') {
    const incoming = composeMorph(from.layers, to.layers, easedP, false, from.camera, to.camera);
    const scenes: FilmScene[] = [
      {
        background: from.background,
        layers: from.layers,
        ...(from.camera === undefined ? {} : { camera: from.camera }),
      },
      {
        background: to.background,
        layers: incoming,
        circle: { ox: 1, oy: 0, radius: easedP },
        ...(to.camera === undefined ? {} : { camera: to.camera }),
      },
    ];
    return { layers: incoming, scenes, ...(to.camera === undefined ? {} : { camera: to.camera }), ...subtitleField };
  }
  if (kind === 'morph') {
    const layers = composeMorph(from.layers, to.layers, easedP, true, from.camera, to.camera);
    const camera = blendedCamera(from.camera, to.camera, easedP);
    return {
      layers,
      ...(camera === undefined ? {} : { camera }),
      ...subtitleField,
    };
  }
  const dip = kind === 'dip';
  const fromLayers = from.layers.map((layer) =>
    layerOf(
      layer.instance,
      withAlpha(layer.state, layer.state.alpha * (dip ? Math.max(0, 1 - 2 * easedP) : 1 - easedP)),
      layer.camera ?? from.camera,
    ),
  );
  const toLayers = to.layers.map((layer) =>
    layerOf(
      layer.instance,
      withAlpha(layer.state, layer.state.alpha * (dip ? Math.max(0, 2 * easedP - 1) : easedP)),
      layer.camera ?? to.camera,
    ),
  );
  return {
    layers: [...fromLayers, ...toLayers],
    ...(to.camera === undefined ? {} : { camera: to.camera }),
    ...subtitleField,
  };
}