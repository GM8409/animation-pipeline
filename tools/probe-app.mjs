// B3b · 探针的"编排页"那一半：读壳、驱动播放、点选、判据
//
// 拆出来的原因不是好看：`tools/probe.mjs` 过 400 行硬线了（check-size）。
// 分界线按职责切——**这个文件只认 app 页的 DOM 契约**（`[data-testid=shell]` 的
// `data-*`、`[data-testid=play]`、`canvas-area canvas`），不知道 writer 与 vite 怎么起。
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const evalIn = async (cdp, expression) => {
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
      // selShapes / selBones 是 B8c1 加的两个计数：骨架态"点实例不选中"只能从这里读，
      // data-selected 是检查器焦点（选骨时也有值），证明不了对象态选中集是空的。
      return {
        state: el.dataset.state ?? '',
        clips: Number(el.dataset.clips ?? -1),
        shapes: Number(el.dataset.selShapes ?? -1),
        bones: Number(el.dataset.selBones ?? -1),
        text: (el.textContent ?? '').slice(0, 200),
      };
    })()`,
  );
}

/**
 * 点一次播放，读前后两个数。
 *
 * 判据来自 arch-4 A7：播放期间 `frames` 要涨（画布在动），`renders` 不许跟着涨
 * （React 不参与每帧）。点击本身会让壳渲染一次，所以允许 Δrenders ≤ 1。
 */
export async function drivePlay(cdp, ms = 1200) {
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
  await sleep(ms);
  const after = await read();
  await evalIn(cdp, `document.querySelector('[data-testid="play"]').click()`);
  return { before, after, ms };
}

/**
 * 点选：播 1 s → 暂停（此时 A 已经现形）→ 在画布上点 A 盒子里侧的一点 → 读壳上的 `data-selected`。
 *
 * 坐标来自 demo 的已知数：t≈1 时 A 在 world (−191, −100)、盒 320×200，取景 1:1，
 * 画布内盒左上 ≈ (768.8, 440)，右下 ≈ (1088.8, 640)。
 *
 * **点 (800, 470) 而不是盒中心 (928, 540)**：文字 `T:line1` 在 A 的下半部分，
 * 倒序命中会先碰到它。也不能贴左/上边界——第一版点 (769, 440)，浮点反算差 0.05 px
 * 就落到盒外，报成"点了没选中"，查了半天才发现是探针自己的坐标太脆。
 */
export async function drivePick(cdp, playFirst = true, pick = null, end = null) {
  const px = pick === null ? 800 : pick[0];
  const py = pick === null ? 470 : pick[1];
  const to = end === null ? null : { x: end[0], y: end[1] };
  return await evalIn(
    cdp,
    `(async () => {
      const play = document.querySelector('[data-testid="play"]');
      if (${playFirst}) {
        play.click();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        play.click();
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      const canvas = document.querySelector('[data-testid="canvas-area"] canvas');
      if (canvas === null) return { selected: '', reason: '画布不见了' };
      const rect = canvas.getBoundingClientRect();
      const sx = rect.width / canvas.width;
      const sy = rect.height / canvas.height;
      const clientX = rect.left + ${px} * sx;
      const clientY = rect.top + ${py} * sy;
      const at = document.elementFromPoint(clientX, clientY);
      const geometry = {
        rect: [rect.left, rect.top, rect.width, rect.height],
        inner: [canvas.width, canvas.height],
        dpr: window.devicePixelRatio,
        client: [Math.round(clientX), Math.round(clientY)],
        landed: at === null ? 'null' : at.tagName.toLowerCase() + (at.dataset?.testid === undefined ? '' : '[' + at.dataset.testid + ']'),
        clock: document.querySelector('[data-testid="clock"]')?.textContent ?? '',
        lastT: window.__perf?.lastT,
        frames: window.__perf?.frames,
        mounts: window.__perf?.mounts,
        canvases: document.querySelectorAll('[data-testid="canvas-area"] canvas').length,
        // "画布空不空、内容在哪"只能数像素：截图全黑时，是没画还是画到了画布外，靠这数分开。
        ink: (() => {
          const ctx = canvas.getContext('2d');
          if (ctx === null) return -1;
          const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data, w = canvas.width;
          let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i] + d[i + 1] + d[i + 2] <= 100) continue;
            const p = i / 4, x = p % w, y = (p / w) | 0;
            n += 1;
            if (x < x0) x0 = x; else if (x > x1) x1 = x;
            if (y < y0) y0 = y; else if (y > y1) y1 = y;
          }
          return n === 0 ? 0 : [n, x0, y0, x1, y1];
        })(),
      };
      const docksRect = document.querySelector('[data-testid="docks"]')?.getBoundingClientRect();
      geometry.docks = docksRect === undefined ? 'none' : [Math.round(docksRect.top), Math.round(docksRect.height)];
      canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX, clientY, bubbles: true }));
      // 100 ms 在骨架态不够：切态后要等一次 React 渲染 + 重画，hitAll 才按新可见面算。
      await new Promise((resolve) => setTimeout(resolve, 260));
      // 拖一段：down 之后连续 move 再 up。指针必须派发到同一张画布上——
      // 真实指针有 capture，合成事件没有，所以 move/up 也直接打在 canvas 上。
      const to = ${JSON.stringify(to)};
      if (to !== null) {
        for (let i = 1; i <= 4; i += 1) {
          const mx = rect.left + ((${px} + (to.x - ${px}) * i / 4) * sx);
          const my = rect.top + ((${py} + (to.y - ${py}) * i / 4) * sy);
          canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: mx, clientY: my, bubbles: true }));
        }
      }
      const ex = rect.left + (to === null ? ${px} : to.x) * sx;
      const ey = rect.top + (to === null ? ${py} : to.y) * sy;
      // 单击也必须配一次 pointerup：只在拖的时候发 up，pose / end 这些槽就一直挂着，
      // 下一步的 up 会被上一步的分支抢走——B8d3 手测里"先点骨、再拖末端"就是这么丢的。
      canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: ex, clientY: ey, bubbles: true }));
      // 写盘是一次 fetch：等它回来再读壳（800 ms 是本地 writer 的两倍余量）；纯点击 300 ms 够。
      await new Promise((resolve) => setTimeout(resolve, to === null ? 300 : 800));
      return { selected: document.querySelector('[data-testid="shell"]').dataset.selected ?? '', status: (document.querySelector('[data-testid="props-status"]')?.textContent ?? '').trim(), reason: '', geometry };
    })()`,
  );
}

/**
 * 在坞里改一个数：`PropsDock` 应该只有选中实例的块，改 `dur` 应该真写盘。
 *
 * 判据是 `props-status` 上的那句话（`useEditClip` 把 ms 和文件名写进它），
 * 不是"输入框里的数字变了"——后者在没有写盘的情况下也会变。
 *
 * 只能在 `--project` 的**副本**上跑：这条会真改文件。
 */
export async function driveEdit(cdp) {
  return await evalIn(
    cdp,
    `(async () => {
      const dock = document.querySelector('[data-testid="props-dock"]');
      const timeline = document.querySelector('[data-testid="timeline-dock"]');
      const ticks = document.querySelectorAll('[data-testid="timeline-dock"] [data-testid="scale"] .scale-tick').length;
      const input = document.querySelector('[data-testid="dur-b2"]');
      if (dock === null) return { ok: false, reason: '选中之后没有 props-dock', timeline: timeline !== null, ticks };
      if (input === null) return { ok: false, reason: '没有 dur-b2 输入框（A 的 b2 没进坞）', timeline: timeline !== null, ticks };
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, '1.2');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 500));
      return {
        ok: true,
        instance: dock.dataset.instance ?? '',
        count: Number(dock.dataset.count ?? -1),
        status: document.querySelector('[data-testid="props-status"]')?.textContent ?? '',
        shown: document.querySelector('[data-testid="dur-b2"]')?.value ?? '',
        timeline: timeline !== null,
        ticks,
      };
    })()`,
  );
}

/**
 * 滚轮缩放：在画布中心滚 `notches` 格（每格 1.1×，与 `CanvasArea` 的 wheel 同一系数）。
 *
 * 用真实 `WheelEvent` 而不是直接改 view：要验的正是"事件 → 视图 → 重画"这条链，
 * 直接改效果等于绕过它。
 */
export async function driveWheel(cdp, notches = 1, settle = 250) {
  return await evalIn(
    cdp,
    `(async () => {
      const canvas = document.querySelector('[data-testid="canvas-area"] canvas');
      if (canvas === null) return { ok: false, reason: '画布不见了' };
      const rect = canvas.getBoundingClientRect();
      for (let i = 0; i < ${Number.isFinite(notches) ? Math.round(notches) : 1}; i += 1) {
        canvas.dispatchEvent(new WheelEvent('wheel', {
          deltaY: -100, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
          bubbles: true, cancelable: true,
        }));
      }
      await new Promise((resolve) => setTimeout(resolve, ${settle}));
      return { ok: true };
    })()`,
  );
}

/**
 * 点一个 `[data-testid=...]` 按钮（或给 `<select>` 设值），然后等写盘回环（命令 → 文件 → 重读 → 重画）。
 *
 * 用 DOM `click()` 而不是合成 PointerEvent：React 的 onClick 挂在 click 上，
 * 而合成 pointerdown/pointerup **不会**派生出 click（浏览器只对真实输入这么做）。
 * `value !== undefined` 时按 `<select>` 处理：先写 value 再派发 change（React 的 onChange 挂 change）。
 */
export async function driveClick(cdp, testId, settle = 900, value = undefined) {
  const assign =
    value === undefined
      ? `button.click();`
      : `button.value = ${JSON.stringify(value)};
      button.dispatchEvent(new Event('change', { bubbles: true }));`;
  return await evalIn(
    cdp,
    `(async () => {
      const button = document.querySelector('[data-testid="${testId}"]');
      if (button === null) return { ok: false, reason: '页面上没有 [data-testid="${testId}"]' };
      ${assign}
      await new Promise((resolve) => setTimeout(resolve, ${settle}));
      const shell = document.querySelector('[data-testid="shell"]');
      const status = document.querySelector('[data-testid="instance-status"]');
      return { ok: true, selected: shell?.dataset.selected ?? '', status: (status?.textContent ?? '').trim() };
    })()`,
  );
}

/**
 * 没有 `?root=` 启动时的第一段：面板应该自己出来，点一个带 ▣ 的目录就能进去。
 *
 * 这一步验的是"远程 Linux 上唯一的入口"（验收 5 的前半）：页面不靠 URL 参数也能开工程。
 * 面板为空、或者点了没反应，都在这里报——不要等到后面 `state !== 'ready'` 才发现。
 */
export async function driveOpen(cdp, timeout = 6000) {
  const deadline = Date.now() + timeout;
  let appeared = false;
  while (Date.now() < deadline) {
    appeared = await evalIn(cdp, `document.querySelector('[data-testid="project-modal"]') !== null`);
    if (appeared) break;
    await sleep(100);
  }
  if (!appeared) return { ok: false, reason: '没有 ?root= 启动时，页面上没有 project-modal' };

  const picked = await evalIn(
    cdp,
    `(() => {
      const button = document.querySelector('[data-testid="project-modal"] [data-project="1"]');
      if (button === null) return { ok: false, reason: '面板里没有一个带 ▣ 的工程目录（/fs 没喂进来，或 fsRoot 选错了）' };
      const name = button.textContent ?? '';
      button.click();
      return { ok: true, name };
    })()`,
  );
  if (picked.ok !== true) return picked;

  while (Date.now() < deadline) {
    const state = await evalIn(cdp, `document.querySelector('[data-testid="shell"]')?.dataset.state ?? ''`);
    if (state === 'ready') return { ok: true, name: picked.name };
    if (state === 'error') {
      const text = await evalIn(cdp, `document.querySelector('[data-testid="shell"]')?.textContent ?? ''`);
      return { ok: false, reason: `打开之后壳报错：${text.slice(0, 160)}` };
    }
    await sleep(100);
  }
  return { ok: false, reason: `点了"${picked.name ?? ''}"之后 ${timeout} ms 内没到 ready` };
}

/** app 页的判据。每条都说"怎么修"，不是只说"错了"（arch-6 J1 第 3 条）。 */
export function judgeApp({ perf, pageErrors, consoleErrors, shell, play, picked, edited, opened }) {
  const failures = [];
  if (pageErrors.length > 0) failures.push(`pageerror ${pageErrors.length} 条：${pageErrors[0]}`);
  if (consoleErrors.length > 0) failures.push(`console.error ${consoleErrors.length} 条：${consoleErrors.join(' ⏎ ')}`);
  if (perf === null) return [...failures, '页面没有暴露 __perf：入口没跑起来（看 main 有没有抛）'];
  if (perf.errors.length > 0) failures.push(`运行期报错：${perf.errors[0]}`);

  if (opened !== null && opened !== undefined && opened.ok !== true) failures.push(`打开工程失败：${opened.reason}`);
  if (shell === null) return [...failures, '页面上没有 [data-testid="shell"]：壳没挂上'];
  if (shell.state !== 'ready') return [...failures, `壳的状态是 "${shell.state}"，不是 ready：${shell.text}`];
  if (shell.clips < 1) failures.push(`壳读到的 clips=${shell.clips}（要求 ≥ 1）：/scene 没喂进来`);
  if (play === null) return failures;

  const frames = play.after.frames - play.before.frames;
  const renders = play.after.renders - play.before.renders;
  if (play.after.playing !== '1') failures.push('点了播放，壳上 data-playing 不是 1：命令没走通');
  if (play.after.errors.length > play.before.errors.length) failures.push(`播放期报错：${play.after.errors.at(-1)}`);
  if (frames < 10) failures.push(`播 ${(play.ms ?? 1200) / 1000} s 只画了 ${frames} 帧（要求 ≥ 10）：时钟没跑或被节流`);
  // A7：播放期间 React 不参与。点击本身算一次，所以只允许 1。
  if (renders > 1) failures.push(`播 ${(play.ms ?? 1200) / 1000} s 里壳渲染了 ${renders} 次（要求 ≤ 1）：有东西在随帧更新 store`);
  if (picked !== null && picked.selected !== 'A') {
    failures.push(
      `点画布没选中 A（读到 "${picked.selected}"）${picked.reason === '' ? '' : `：${picked.reason}`}` +
        (picked.geometry === undefined
          ? ''
          : `（canvas rect=${picked.geometry.rect.join(',')} inner=${picked.geometry.inner.join('×')} 点=${picked.geometry.client?.join(',')} 落点=${picked.geometry.landed} 时钟=${picked.geometry.clock} lastT=${picked.geometry.lastT} frames=${picked.geometry.frames} mounts=${picked.geometry.mounts} canvases=${picked.geometry.canvases} ink=${JSON.stringify(picked.geometry.ink)} docks=${JSON.stringify(picked.geometry.docks)}）`),
    );
  }
  if (edited !== null && edited !== undefined) {
    if (!edited.ok) failures.push(`坞里改不了数：${edited.reason}`);
    else {
      if (edited.instance !== 'A') failures.push(`属性坞显示的是 "${edited.instance}"，不是 A：点选没接到坞上`);
      if (edited.count !== 2) failures.push(`A 在 intro 里有 2 个块，坞里显示 ${edited.count} 个`);
      if (!edited.status.includes('已写入')) failures.push(`改完 dur 没有落盘：props-status="${edited.status}"`);
      if (edited.shown !== '1.2') failures.push(`写回之后输入框是 "${edited.shown}"，不是 1.2：内存没跟上写盘`);
      if (!edited.timeline) failures.push('没有 timeline-dock：时间轴坞没挂上');
    }
  }
  return failures;
}

