// B1c · 放映入口：play.html 是"新开页面同 t 同 hash"这条验收的唯一载体（arch-2 E14）
//
// 一条链，没有第二份实现：
//   GET /scene（writer 从磁盘读一次，不缓存）
//     → 三份文档过 schema
//     → buildStage（原型 → 素材；code.js 走动态 import，dev 与产物同一个文件）
//     → createClock（真实秒）
//     → render(t) 画像素、frameAt(t) 给 hash
//
// 页面只暴露一个只读的 `__perf`：探针靠它判"真的在跑"。除此之外不写全局。
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Clip, Project, Prototype } from '../../contract/schema/index.ts';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import type { Raster } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { buildStage, render } from '../../runtime/render.ts';
import type { MaterialDeps } from '../../runtime/interpreters/registry.ts';
import { CanvasHost } from '../components/canvas/CanvasHost.tsx';
import { createClock } from '../components/clock/clock.ts';

declare const __PROJECT_ROOT__: string;

interface Perf {
  frames: number;
  mounts: number;
  lastT: number;
  lastHash: string;
  errors: string[];
}

const perf: Perf = { frames: 0, mounts: 0, lastT: 0, lastHash: '', errors: [] };
(globalThis as { __perf?: Perf }).__perf = perf;

/** 工程里的 `code.js`：dev 走动态 import（H5），源码与产物是同一份文件。 */
const codeLoader: NonNullable<MaterialDeps['loadCode']> = async (file) => {
  const root = __PROJECT_ROOT__.replace(/\\/g, '/');
  const url = `/@fs/${encodeURI(root)}/${file}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`取不到 ${file}（${response.status}）：${url}`);
  const source = await response.text();
  // blob 里 import 走浏览器自己的模块系统，不经 vite：`code.js` 不许 import 任何东西，
  // 这条由加载期的源码门禁保证，所以这里不会缺依赖。
  const blob = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const module = (await import(/* @vite-ignore */ blob)) as { default: unknown };
    return { source, module: module.default };
  } finally {
    URL.revokeObjectURL(blob);
  }
};

function checked<T>(schema: Parameters<typeof validate>[0], raw: unknown, file: string): T {
  const result = validate(schema, raw, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path}: ${e.message}`).join('；');
    throw new Error(`${file} 不合法：${detail}`);
  }
  return result.data as T;
}

interface Scene {
  readonly project: Project;
  readonly clips: Clip[];
  readonly prototypes: Prototype[];
}

async function loadScene(writer: string): Promise<Scene> {
  const response = await fetch(`${writer}/scene`);
  if (!response.ok) throw new Error(`GET ${writer}/scene 失败：${response.status}`);
  const raw = (await response.json()) as {
    project: unknown;
    clips: unknown[];
    prototypes: { path: string; proto: unknown }[];
  };
  return {
    project: checked<Project>(ProjectSchema, raw.project, 'project.json'),
    clips: raw.clips.map((clip, i) => checked<Clip>(ClipSchema, clip, `clips[${i}]`)),
    prototypes: raw.prototypes.map((entry) =>
      checked<Prototype>(PrototypeSchema, entry.proto, entry.path),
    ),
  };
}

/**
 * 挂画布，返回"取当前 raster"的闭包。
 *
 * 为什么是闭包而不是变量：`Raster` 由 React 的挂载 effect 交出来，
 * 而时钟在 effect 之前就建好了——中间必须有一个"还没好"的表达（`null`），
 * 不许用非空断言赌它已经好了。
 */
function mountCanvas(project: Project): () => Raster | null {
  const holder: { raster: Raster | null } = { raster: null };
  const root = createRoot(document.body);
  root.render(
    createElement(CanvasHost, {
      width: project.output.w,
      height: project.output.h,
      paint: (raster) => {
        holder.raster = raster;
        perf.mounts = 1;
      },
      paintToken: 0,
    }),
  );
  return () => holder.raster;
}

/** `?t=` 定格模式：不跑时钟，只算这一帧。跨页面同 t 同 hash 靠它验。 */
function renderFixed(stage: Stage, getRaster: () => Raster | null, t: number): void {
  const onceFixed = (): void => {
    const raster = getRaster();
    if (raster === null) {
      // 等挂载：一次 rAF 不够（并发渲染下 effect 的时机没有硬保证），重试到有为止。
      requestAnimationFrame(onceFixed);
      return;
    }
    const frame = render(stage, raster, t);
    perf.frames = 1;
    perf.lastT = t;
    perf.lastHash = frame.callHash;
  };
  requestAnimationFrame(onceFixed);
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const writer = params.get('writer') ?? 'http://127.0.0.1:5174';
  const scene = await loadScene(writer);

  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, {
    loadCode: codeLoader,
  });
  const getRaster = mountCanvas(scene.project);

  const fixed = params.get('t');
  if (fixed !== null) {
    const t = Number(fixed);
    if (!Number.isFinite(t)) throw new Error(`?t=${fixed} 不是数`);
    renderFixed(stage, getRaster, t);
    return;
  }

  const total = scene.clips.reduce((sum, clip) => sum + clip.duration, 0);
  const clock = createClock({
    duration: total,
    onFrame: (t) => {
      const raster = getRaster();
      if (raster === null) return;
      try {
        const frame = render(stage, raster, t);
        perf.frames += 1;
        perf.lastT = t;
        perf.lastHash = frame.callHash;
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
}

main().catch((error: unknown) => {
  perf.errors.push((error as Error).message);
  document.body.textContent = `放映失败：${(error as Error).message}`;
});
