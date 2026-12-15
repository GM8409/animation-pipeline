// B1c · 放映页：play.html 是"新开页面同 t 同 hash"这条验收的唯一载体（arch-2 E14）
//
// 渲染链（取数 / 建舞台 / 时钟 / 画帧）抽在 `playback.ts`，与剪辑页就地放映共用；
// 本页只剩三件事：挂 `__perf` 给探针、读 `?writer=` / `?t=`、空格暂停/继续。
import { createCodeLoader } from '../store/codeLoader.ts';
import { startPlayback, type PlaybackHandle } from './playback.ts';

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

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const writer = params.get('writer') ?? 'http://127.0.0.1:5174';
  const fixed = params.get('t');
  const handle: PlaybackHandle = await startPlayback({
    writer,
    mount: document.body,
    // dev 走动态 import（H5），源码与产物是同一份文件；根用构建期注入的 __PROJECT_ROOT__。
    loadCode: createCodeLoader(__PROJECT_ROOT__),
    fixedT: fixed === null ? undefined : Number(fixed),
    hooks: {
      onMount: () => {
        perf.mounts = 1;
      },
      onFrame: (t, hash) => {
        perf.frames += 1;
        perf.lastT = t;
        perf.lastHash = hash;
      },
      onError: (message) => perf.errors.push(message),
    },
  });

  addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return;
    event.preventDefault();
    if (handle.running()) handle.pause();
    else handle.resume();
  });
}

main().catch((error: unknown) => {
  perf.errors.push((error as Error).message);
  document.body.textContent = `放映失败：${(error as Error).message}`;
});
