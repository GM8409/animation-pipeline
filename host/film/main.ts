// B5c · 产物入口：`dist/film.js` 的唯一模块（classic IIFE，零 fetch）
//
// 与 `host/play/main.ts`（dev）的差别只有两处，且都不碰渲染：
//   1. 工程数据不是 `GET /scene`，而是 `index.html` 内联的 `window.__FILM__`；
//   2. `code.js` 不是 `/@fs/` + fetch，而是编译时内联进 `codes` 的源码。
// 除此之外同一条链：schema → buildStage → render(t)（arch-2 E14）。
import type { Clip, Project, Prototype } from '../../contract/schema/index.ts';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import type { Raster } from '../../contract/types.ts';
import { validate } from '../../contract/validate.ts';
import type { MaterialDeps } from '../../runtime/interpreters/registry.ts';
import type { Stage } from '../../runtime/render.ts';
import { buildStage, render } from '../../runtime/render.ts';
import { contextRaster } from '../components/canvas/raster2d.ts';
import { createClock } from '../components/clock/clock.ts';

/** `index.html` 里那份 `window.__FILM__` 的形状（编译期由 `tools/compile.mjs` 写死）。 */
export interface FilmData {
  readonly project: unknown;
  readonly clips: readonly unknown[];
  readonly prototypes: readonly unknown[];
  /** `proto.file` → 源码。产物里没有文件系统，也没有网络。 */
  readonly codes: Readonly<Record<string, string>>;
}

export interface Perf {
  frames: number;
  mounts: number;
  lastT: number;
  lastHash: string;
  errors: string[];
}

function checked<T>(schema: Parameters<typeof validate>[0], raw: unknown, file: string): T {
  const result = validate(schema, raw, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path}: ${e.message}`).join('；');
    throw new Error(`${file} 不合法：${detail}`);
  }
  return result.data as T;
}

/** 内联源码 → 素材：blob 走浏览器自己的模块系统，与 dev 的 blob 路径一致。 */
function loaderOf(codes: Readonly<Record<string, string>>): NonNullable<MaterialDeps['loadCode']> {
  return async (file) => {
    const source = codes[file];
    if (source === undefined) throw new Error(`产物里没有 ${file}：编译时漏了 code.js`);
    const blob = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try {
      const module = (await import(/* @vite-ignore */ blob)) as { default: unknown };
      return { source, module: module.default };
    } finally {
      URL.revokeObjectURL(blob);
    }
  };
}

/** 产物只有一张画布：`index.html` 里那张；没有就建一张，尺寸用工程输出。 */
function mountCanvas(project: Project): Raster {
  let canvas = document.querySelector('canvas');
  if (canvas === null) {
    canvas = document.createElement('canvas');
    document.body.append(canvas);
  }
  if (canvas.width !== project.output.w) canvas.width = project.output.w;
  if (canvas.height !== project.output.h) canvas.height = project.output.h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('拿不到 2d context：画布尺寸或环境不对');
  return contextRaster(ctx);
}

export async function startFilm(data: FilmData): Promise<void> {
  const perf: Perf = { frames: 0, mounts: 0, lastT: 0, lastHash: '', errors: [] };
  (globalThis as { __perf?: Perf }).__perf = perf;

  try {
    const project = checked<Project>(ProjectSchema, data.project, 'project.json');
    const clips = data.clips.map((clip, i) => checked<Clip>(ClipSchema, clip, `clips[${i}]`));
    const prototypes = data.prototypes.map((proto, i) =>
      checked<Prototype>(PrototypeSchema, proto, `prototypes[${i}]`),
    );
    const stage: Stage = await buildStage(project, clips, prototypes, {
      loadCode: loaderOf(data.codes),
    });
    const raster = mountCanvas(project);
    perf.mounts = 1;

    const fixed = new URLSearchParams(location.search).get('t');
    if (fixed !== null) {
      const t = Number(fixed);
      if (!Number.isFinite(t)) throw new Error(`?t=${fixed} 不是数`);
      perf.lastHash = render(stage, raster, t).callHash;
      perf.frames = 1;
      perf.lastT = t;
      return;
    }

    const total = clips.reduce((sum, clip) => sum + clip.duration, 0);
    const clock = createClock({
      duration: total,
      onFrame: (t) => {
        try {
          perf.lastHash = render(stage, raster, t).callHash;
          perf.frames += 1;
          perf.lastT = t;
        } catch (error) {
          perf.errors.push((error as Error).message);
        }
      },
    });
    requestAnimationFrame(() => clock.start());
    addEventListener('keydown', (event) => {
      if (event.code !== 'Space') return;
      event.preventDefault();
      if (clock.running) clock.pause();
      else clock.resume();
    });
  } catch (error) {
    perf.errors.push((error as Error).message);
    document.body.textContent = `放映失败：${(error as Error).message}`;
  }
}
