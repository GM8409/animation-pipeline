// 放映的唯一渲染入口：play 页与剪辑页就地放映共用这一条，不许再抄第二份。
//
// 一条链，没有第二份实现：
//   GET /scene（writer 从磁盘读一次，不缓存）
//     → 三份文档过 schema
//     → buildStage（原型 → 素材；code.js 走动态 import，dev 与产物同一个文件）
//     → createClock（真实秒）
//     → render(t) 画像素、frameAt(t) 给 hash
//
// 页面只负责"挂到哪、出错说给谁"；取数、建舞台、时钟、画帧都在这里。
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Clip, Project, Prototype } from '../../contract/schema/index.ts';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import type { Raster } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { buildStage, render } from '../../runtime/render.ts';
import type { MaterialDeps } from '../../runtime/interpreters/registry.ts';
import { CanvasHost } from '../components/canvas/CanvasHost.tsx';
import { createClock } from '../components/clock/clock.ts';

interface Scene {
  readonly project: Project;
  readonly clips: Clip[];
  readonly prototypes: Prototype[];
}

export interface PlaybackHooks {
  /** CanvasHost 第一次交出 raster（探针的 mounts 判据）。 */
  readonly onMount?: () => void;
  /** 每画一帧：当前 t 与 callHash。 */
  readonly onFrame?: (t: number, hash: string) => void;
  /** 画帧 / 加载里冒出来的错（不抛断放映）。 */
  readonly onError?: (message: string) => void;
}

export interface PlaybackHandle {
  /** 停钟、卸画布。退出放映态必调，否则时钟还在跑。 */
  readonly stop: () => void;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly running: () => boolean;
}

export interface PlaybackOptions {
  /** writer 基址（GET /scene 走它）。 */
  readonly writer: string;
  /** CanvasHost 挂进哪个元素。 */
  readonly mount: HTMLElement;
  /** code.js 加载器（dev 经 /@fs/ 取源码 + blob import；调用方按自己的根造）。 */
  readonly loadCode: NonNullable<MaterialDeps['loadCode']>;
  /** `?t=` 定格模式：不跑时钟，只算这一帧（跨页面同 t 同 hash 验收用）。 */
  readonly fixedT?: number;
  readonly hooks?: PlaybackHooks;
}

function checked<T>(schema: Parameters<typeof validate>[0], raw: unknown, file: string): T {
  const result = validate(schema, raw, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path}: ${e.message}`).join('；');
    throw new Error(`${file} 不合法：${detail}`);
  }
  return result.data as T;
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
    prototypes: raw.prototypes.map((entry) => checked<Prototype>(PrototypeSchema, entry.proto, entry.path)),
  };
}

/** `?t=` 定格模式：不跑时钟，只算这一帧。等挂载：一次 rAF 不够，重试到有为止。 */
function renderFixed(stage: Stage, getRaster: () => Raster | null, t: number, hooks?: PlaybackHooks): void {
  const onceFixed = (): void => {
    const raster = getRaster();
    if (raster === null) {
      requestAnimationFrame(onceFixed);
      return;
    }
    const frame = render(stage, raster, t);
    hooks?.onFrame?.(t, frame.callHash);
  };
  requestAnimationFrame(onceFixed);
}

/**
 * 起放映：读工程 → 建舞台 → 挂画布 → 时钟连播（或定格一帧）。
 *
 * 返回的 handle 是唯一出口：退出时 `stop()` 停钟卸画布；暂停 / 恢复给页面快捷键用。
 */
export async function startPlayback(options: PlaybackOptions): Promise<PlaybackHandle> {
  const { writer, mount, loadCode, fixedT, hooks } = options;
  const scene = await loadScene(writer);
  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });

  // `Raster` 由 React 的挂载 effect 交出来，而时钟在 effect 之前就建好了——
  // 中间必须有一个"还没好"的表达（null），不许用非空断言赌它已经好了。
  const holder: { raster: Raster | null } = { raster: null };
  const root: Root = createRoot(mount);
  root.render(
    createElement(CanvasHost, {
      width: scene.project.output.w,
      height: scene.project.output.h,
      paint: (raster) => {
        holder.raster = raster;
        hooks?.onMount?.();
      },
      paintToken: 0,
    }),
  );

  if (fixedT !== undefined) {
    renderFixed(stage, () => holder.raster, fixedT, hooks);
    return { stop: () => root.unmount(), pause: () => undefined, resume: () => undefined, running: () => false };
  }

  const total = scene.clips.reduce((sum, clip) => sum + clip.duration, 0);
  const clock = createClock({
    duration: total,
    onFrame: (t) => {
      const raster = holder.raster;
      if (raster === null) return;
      try {
        const frame = render(stage, raster, t);
        hooks?.onFrame?.(t, frame.callHash);
      } catch (error) {
        hooks?.onError?.(`${(error as Error).message}`);
      }
    },
  });

  requestAnimationFrame(() => clock.start());
  return {
    stop: () => {
      clock.stop();
      root.unmount();
    },
    pause: () => clock.pause(),
    resume: () => clock.resume(),
    running: () => clock.running,
  };
}
