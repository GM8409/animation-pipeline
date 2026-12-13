// 场景往返基线：`loadScene` 的耗时不进全量测试，单独跑
//
// 为什么从 `tests/integration/dispatch.test.ts` 里拆出来：
// 墙钟在这台机器上不可复现——全量跑时同机还有 tsc、vite、另一个 vitest，
// `/scene` 中位数会在 60–240 ms 之间跳，绝对值阈值（28.5 / 100 / 200 / 250 都试过）
// 只会按机器负载开奖，单跑绿、全量红、重跑又绿。
//
// 这里改成同一时刻的相对基线：先量 `/fs`（只列一个目录、不读工程、不校验）的中位数，
// 当作"这台机器此刻一次往返的成本"，再要求 `/scene` 热中位不超过它的 15 倍。
// 机器一忙两边一起胀，比值反而收敛；真退化（重复读盘 / 重复校验）只胀 `/scene`，比值翻倍就越线。
//
// 用法：`npm run bench`（或 `node tools/bench-scene.mjs --runs 15`）。
// 退出码 1 = 越线，用于手动/定时验收；**不挂在 `npm run check` 上**。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWriterServer } from '../writer/server.mjs';
import { loadScene } from '../host/store/dispatch.ts';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const argOf = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : Number(process.argv[index + 1]);
};

const RUNS = argOf('runs', 7);
const MAX_RATIO = argOf('max-ratio', 15);

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const roundTrip = async (url) => {
  const t0 = performance.now();
  const res = await fetch(url);
  await res.arrayBuffer();
  return performance.now() - t0;
};

const target = { base: '', root: path.join(ROOT, 'projects', 'demo') };
const { url, close } = await startWriterServer({ root: target.root, fsRoot: target.root });
target.base = url;
const listUrl = `${url}/fs?path=${encodeURIComponent(target.root)}`;

try {
  // 冷路径：建连 + 四个 schema 首次编译，只报数，不判（它天然随负载漂）。
  const cold = (await loadScene(target)).ms;

  // 丢掉首次：冷模块 + 首次目录枚举。
  await roundTrip(listUrl);

  const scenes = [];
  const baseline = [];
  for (let i = 0; i < RUNS; i += 1) {
    baseline.push(await roundTrip(listUrl));
    scenes.push((await loadScene(target)).ms);
  }

  const sceneMedian = median(scenes);
  const baseMedian = median(baseline);
  const ratio = sceneMedian / baseMedian;

  console.log(`冷路径 loadScene ${cold.toFixed(1)} ms（只报数）`);
  console.log(`/fs   中位数 ${baseMedian.toFixed(1)} ms（基线）`);
  console.log(`/scene 中位数 ${sceneMedian.toFixed(1)} ms`);
  console.log(
    `/scene 样本：${scenes.map((n) => n.toFixed(1)).join(' / ')} ms`,
  );
  console.log(`比值 ${ratio.toFixed(1)}（上限 ${MAX_RATIO}）`);

  if (ratio >= MAX_RATIO) {
    console.error(`越线：/scene 相对基线 ${ratio.toFixed(1)} 倍 ≥ ${MAX_RATIO}`);
    process.exitCode = 1;
  }
} finally {
  await close();
}
