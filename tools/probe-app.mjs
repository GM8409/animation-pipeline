// B3b · 探针的"编排页"那一半：读壳、驱动播放、点选、判据
//
// 拆出来的原因不是好看：`tools/probe.mjs` 过 400 行硬线了（check-size）。
// 分界线按职责切——**这个文件只认 app 页的 DOM 契约**（`[data-testid=shell]` 的
// `data-*`、`[data-testid=play]`、`canvas-area canvas`），不知道 writer 与 vite 怎么起。
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const evalIn = async (cdp, expression) => {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result?.exceptionDetails !== undefined) {
    throw new Error(`页面里求值失败：${result.exceptionDetails.text ?? JSON.stringify(result.exceptionDetails)}`);
  }
  return result?.result?.value ?? null;
};

/**
 * app 页的"读到了没有"只能问 DOM：壳把状态写在 `data-state` 上，
 * 读 `__perf` 只能证明"入口跑起来了"，证明不了"工程读进来了"。
 */
export async function readShell(cdp) {
  return await evalIn(
    cdp,
    `(() => {
      const el = document.querySelector('[data-testid="shell"]');
      if (el === null) return null;
      return { state: el.dataset.state ?? '', clips: Number(el.dataset.clips ?? -1), text: (el.textContent ?? '').slice(0, 200) };
    })()`,
  );
}

/**
 * 点一次播放，读前后两个数。
 *
 * 判据来自 arch-4 A7：播放期间 `frames` 要涨（画布在动），`renders` 不许跟着涨
 * （React 不参与每帧）。点击本身会让壳渲染一次，所以允许 Δrenders ≤ 1。
 */
export async function drivePlay(cdp) {
  const read = async () =>
    await evalIn(
      cdp,
      `(() => {
        const shell = document.querySelector('[data-testid="shell"]');
        return { frames: __perf.frames, renders: __perf.renders, hash: __perf.lastHash,
                 errors: __perf.errors.slice(0, 3),
                 playing: shell?.dataset.playing ?? '', selected: shell?.dataset.selected ?? '' };
      })()`,
    );
  const before = await read();
  await evalIn(cdp, `document.querySelector('[data-testid="play"]').click()`);
  await sleep(1200);
  const after = await read();
  await evalIn(cdp, `document.querySelector('[data-testid="play"]').click()`);
  return { before, after };
}

/**
 * 点选：播 1 s → 暂停（此时 A 已经现形）→ 在画布上点 A 的盒子中心 → 读壳上的 `data-selected`。
 *
 * 坐标来自 demo 的已知数：t≈1 时 A 在 world x≈-191、y=-100，盒 320×200，取景 1:1，
 * 画布内坐标 ≈ (769, 440)。画布按 CSS 缩放显示，所以要先除回 `rect / canvas.width`。
 * 这条依赖 demo 的数值——故意的：探针本来就是"这台机器上的这一份片子能不能跑"。
 */
export async function drivePick(cdp) {
  return await evalIn(
    cdp,
    `(async () => {
      const play = document.querySelector('[data-testid="play"]');
      play.click();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      play.click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const canvas = document.querySelector('[data-testid="canvas-area"] canvas');
      if (canvas === null) return { selected: '', reason: '画布不见了' };
      const rect = canvas.getBoundingClientRect();
      const sx = rect.width / canvas.width;
      const sy = rect.height / canvas.height;
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: rect.left + 769 * sx,
        clientY: rect.top + 440 * sy,
        bubbles: true,
      }));
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { selected: document.querySelector('[data-testid="shell"]').dataset.selected ?? '', reason: '' };
    })()`,
  );
}

/** app 页的判据。每条都说"怎么修"，不是只说"错了"（arch-6 J1 第 3 条）。 */
export function judgeApp({ perf, pageErrors, consoleErrors, shell, play, picked }) {
  const failures = [];
  if (pageErrors.length > 0) failures.push(`pageerror ${pageErrors.length} 条：${pageErrors[0]}`);
  if (consoleErrors.length > 0) failures.push(`console.error ${consoleErrors.length} 条：${consoleErrors[0]}`);
  if (perf === null) return [...failures, '页面没有暴露 __perf：入口没跑起来（看 main 有没有抛）'];
  if (perf.errors.length > 0) failures.push(`运行期报错：${perf.errors[0]}`);

  if (shell === null) return [...failures, '页面上没有 [data-testid="shell"]：壳没挂上'];
  if (shell.state !== 'ready') return [...failures, `壳的状态是 "${shell.state}"，不是 ready：${shell.text}`];
  if (shell.clips < 1) failures.push(`壳读到的 clips=${shell.clips}（要求 ≥ 1）：/scene 没喂进来`);
  if (play === null) return failures;

  const frames = play.after.frames - play.before.frames;
  const renders = play.after.renders - play.before.renders;
  if (play.after.playing !== '1') failures.push('点了播放，壳上 data-playing 不是 1：命令没走通');
  if (play.after.errors.length > play.before.errors.length) failures.push(`播放期报错：${play.after.errors.at(-1)}`);
  if (frames < 10) failures.push(`播 1.2 s 只画了 ${frames} 帧（要求 ≥ 10）：时钟没跑或被节流`);
  // A7：播放期间 React 不参与。点击本身算一次，所以只允许 1。
  if (renders > 1) failures.push(`播 1.2 s 里壳渲染了 ${renders} 次（要求 ≤ 1）：有东西在随帧更新 store`);
  if (picked !== null && picked.selected !== 'A') {
    failures.push(`点画布没选中 A（读到 "${picked.selected}"）${picked.reason === '' ? '' : `：${picked.reason}`}`);
  }
  return failures;
}
