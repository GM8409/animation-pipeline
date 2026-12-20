// 导出播放器的运行期装配：内联 code.js → blob import → Material，内联图片 → HTMLImageElement，
// 再把共享的 film-paint 挂到 canvas 上。零网络请求，可直接 file:// 打开。
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { Material } from '../../contract/types.ts';
import type { FilmFrame } from '../../runtime/film.ts';
import { assertCodeSource } from '../../runtime/interpreters/code.ts';
import type { CodeLoader } from '../../runtime/interpreters/code.ts';
import { createMaterial } from '../../runtime/interpreters/registry.ts';
import { contextRaster } from '../components/canvas/raster2d.ts';
import { paintFilmFrame } from '../components/clip/film-paint.ts';
import type { ExportPayload } from './types.ts';

export interface ExportRuntime {
  readonly payload: ExportPayload;
  readonly prototypes: Map<string, Prototype>;
  readonly materials: Map<string, Material>;
  readonly materialErrors: Map<string, string>;
  readonly images: Map<string, HTMLImageElement>;
  readonly assetErrors: string[];
}

const inlineCodeLoader = (codes: Readonly<Record<string, string>>): CodeLoader => async (file, kind) => {
  const source = codes[file];
  if (source === undefined) throw new Error(`导出包缺少 ${file}（原型 "${kind}"）`);
  assertCodeSource(source, kind);
  const blob = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const module = (await import(/* @vite-ignore */ blob)) as { default: unknown };
    return { source, module: module.default };
  } finally {
    URL.revokeObjectURL(blob);
  }
};

const loadImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });

async function loadImages(assets: Readonly<Record<string, string>>): Promise<{
  images: Map<string, HTMLImageElement>;
  errors: string[];
}> {
  const images = new Map<string, HTMLImageElement>();
  const errors: string[] = [];
  await Promise.all(
    Object.entries(assets).map(async ([rel, dataUrl]) => {
      const image = await loadImage(dataUrl);
      if (image === null) errors.push(rel);
      else images.set(rel, image);
    }),
  );
  return { images, errors };
}

/** 装配所有原型素材 + 图片；单个 code 素材失败只记占位错误，不拖垮整片。 */
export async function prepareExportRuntime(payload: ExportPayload): Promise<ExportRuntime> {
  const prototypes = new Map(payload.prototypes.map((proto) => [proto.kind, proto] as const));
  const materials = new Map<string, Material>();
  const materialErrors = new Map<string, string>();
  const loadCode = inlineCodeLoader(payload.codes);
  await Promise.all(
    payload.prototypes.map(async (proto) => {
      try {
        materials.set(proto.kind, await createMaterial(proto, { loadCode }));
      } catch (error) {
        materialErrors.set(proto.kind, error instanceof Error ? error.message : String(error));
      }
    }),
  );
  const { images, errors } = await loadImages(payload.assets);
  return {
    payload,
    prototypes,
    materials,
    materialErrors,
    images,
    assetErrors: errors,
  };
}

/** 把一帧成片画到 canvas：自动等比铺满 canvas 后备尺寸（舞台=输出分辨率，缩略图=小尺寸同比例）。 */
export function drawExportFrame(runtime: ExportRuntime, canvas: HTMLCanvasElement, frame: FilmFrame): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('无法创建 2D 画布上下文');
  const { project } = runtime.payload;
  const outW = project.output.w;
  const outH = project.output.h;
  const scale = Math.min(canvas.width / outW, canvas.height / outH);
  const view = {
    scale,
    ox: (canvas.width - outW * scale) / 2,
    oy: (canvas.height - outH * scale) / 2,
  };
  const raster = contextRaster(ctx, 1, (src) => runtime.images.get(src) ?? null);
  paintFilmFrame(
    raster,
    {
      project,
      prototypes: runtime.prototypes,
      materials: runtime.materials,
      materialErrors: runtime.materialErrors,
    },
    frame,
    { view, surfaceW: canvas.width, surfaceH: canvas.height, showSubtitles: runtime.payload.kind !== 'ppt' },
  );
}