// B1c · 探针：开一次页面，收 pageerror / console.error / __perf（arch-6 J1 的 3 秒那条）
//
// 为什么不是"跑 vitest 就够了"：draw 的实测（R24）——改完 import 整页白屏，
// `npm run check` 只查语法，看不见跨文件符号缺失。探针要的正是"页面真的能跑起来"。
//
// 做法：起 writer（喂 /scene）+ vite（喂 play.html）+ 一个真浏览器（CDP 走 WebSocket）。
// **没有浏览器就显式失败**，不许静默 exit 0（R22 的教训：假绿比红灯贵）。
//
// 两个用法：
//   node tools/probe.mjs                     连播：看 frames / mounts / 有没有报错
//   node tools/probe.mjs --at 1.2            定格：同一 t 在两份独立文档里各算一次，hash 必须相同
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

const argOf = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
};

const PAGE = argOf('page', 'host/play/index.html');
const DURATION = Number(argOf('duration', 2500));
const AT = argOf('at', null);
// 定格模式只算一帧，默认要求 30 帧就是必然假红——默认值要跟着模式走。
const MIN_FRAMES = Number(argOf('min-frames', AT === null ? 30 : 1));
const VITE_PORT = Number(argOf('vite-port', 5188));
const WRITER_PORT = Number(argOf('writer-port', 5189));
const CDP_PORT = Number(argOf('cdp-port', 9333));
// app 页没有画布：它验的是"壳能开、能读 /scene"，不是"帧在跑"。
// 用页面自己判，不靠调用方记得加参数——忘了加就变成一条永远绿的假探针。
const IS_APP = PAGE.includes('/app/');
const PROJECT_ROOT = path.resolve(ROOT, argOf('project', 'projects/demo'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function browserCandidates() {
  const fromEnv = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : [];
  if (process.platform === 'win32') {
    const bases = [process.env['PROGRAMFILES(X86)'], process.env.PROGRAMFILES, process.env.LOCALAPPDATA].filter(Boolean);
    return [
      ...fromEnv,
      ...bases.flatMap((base) => [
        path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ]),
    ];
  }
  if (process.platform === 'darwin') {
    return [
      ...fromEnv,
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  }
  return [...fromEnv, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
}

const findBrowser = () => browserCandidates().find((candidate) => existsSync(candidate));

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // 还没起来，继续等
    }
    await sleep(100);
  }
  throw new Error(`${url} 在 ${timeoutMs} ms 内没有响应`);
}

/** 极简 CDP 客户端：够收事件、够求一次值。 */
function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const events = [];

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== undefined) {
        const entry = pending.get(message.id);
        if (entry === undefined) return;
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
        else entry.resolve(message.result);
        return;
      }
      events.push(message);
    });
    socket.addEventListener('error', () => reject(new Error('CDP WebSocket 出错')));
    socket.addEventListener('open', () =>
      resolve({
        events,
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((res, rej) => {
            pending.set(id, { resolve: res, reject: rej });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          socket.close();
        },
      }),
    );
  });
}

/** 三个进程（writer / vite / 浏览器）一起管：谁起不来就抛，退出时统一收。 */
function createRig() {
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'anim-probe-'));
  const children = [];

  const track = (child) => {
    children.push(child);
    return child;
  };

  const cleanup = async () => {
    for (const child of children) {
      try {
        child.kill();
      } catch {
        // 已经没了
      }
    }
    // 浏览器退出时会 flush 配置文件；不等它退就删目录，Windows 上会 EBUSY。
    await sleep(300);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        rmSync(userDataDir, { recursive: true, force: true });
        return;
      } catch {
        await sleep(200);
      }
    }
  };

  return { children, track, userDataDir, cleanup };
}

async function startServers(rig) {
  rig.track(
    spawn(
      process.execPath,
      [path.join(ROOT, 'writer', 'server.mjs'), '--project', argOf('project', 'projects/demo')],
      { cwd: ROOT, env: { ...process.env, PORT: String(WRITER_PORT) }, stdio: 'pipe' },
    ),
  );
  // 判据是"服务真的答了 HTTP"，不是"日志里出现了某个词"：
  // vite 的启动行带 ANSI 颜色，按词匹配会挂（第一版就挂在这上面）。
  await waitForHttp(`http://127.0.0.1:${WRITER_PORT}/scene`, 8000);

  rig.track(
    spawn(
      process.execPath,
      [
        path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
        '--port',
        String(VITE_PORT),
        '--strictPort',
        '--host',
        '127.0.0.1',
      ],
      { cwd: ROOT, stdio: 'pipe' },
    ),
  );
  await waitForHttp(`http://127.0.0.1:${VITE_PORT}/${PAGE}`, 20000);
}

function pageUrlOf() {
  const base = `http://127.0.0.1:${VITE_PORT}/${PAGE}?writer=${encodeURIComponent(`http://127.0.0.1:${WRITER_PORT}`)}`;
  const rooted = IS_APP ? `${base}&root=${encodeURIComponent(PROJECT_ROOT)}` : base;
  return AT === null ? rooted : `${rooted}&t=${encodeURIComponent(AT)}`;
}

/**
 * app 页的"读到了没有"只能问 DOM：壳把状态写在 `data-state` 上，
 * 读 `__perf` 只能证明"入口跑起来了"，证明不了"工程读进来了"。
 */
async function readShell(cdp) {
  const result = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.querySelector('[data-testid="shell"]');
      if (el === null) return null;
      return { state: el.dataset.state ?? '', clips: Number(el.dataset.clips ?? -1), text: (el.textContent ?? '').slice(0, 200) };
    })()`,
    returnByValue: true,
  });
  return result?.result?.value ?? null;
}

async function launchBrowser(rig, browser, pageUrl) {
  rig.track(
    spawn(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--mute-audio',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${rig.userDataDir}`,
        '--window-size=1920,1080',
        pageUrl,
      ],
      { stdio: 'ignore' },
    ),
  );
  await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 10000);
  const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  if (page === undefined) throw new Error('浏览器里没有 page target：探针连不上页面');
  return page.webSocketDebuggerUrl;
}

const readPerf = async (cdp) => {
  const evaluated = await cdp.send('Runtime.evaluate', {
    expression: 'JSON.stringify(globalThis.__perf ?? null)',
    returnByValue: true,
  });
  return evaluated.result?.value ? JSON.parse(evaluated.result.value) : null;
};

/** 定格模式等"hash 出现"，不是等固定时长：加载时间随机器变，固定时长会偶发假红。 */
async function waitForHash(cdp, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let perf = null;
  while (Date.now() < deadline) {
    perf = await readPerf(cdp);
    if (perf?.lastHash) return perf;
    await sleep(100);
  }
  return perf;
}

const errorOf = (events) => ({
  pageErrors: events
    .filter((event) => event.method === 'Runtime.exceptionThrown')
    .map((event) => event.params.exceptionDetails?.exception?.description ?? event.params.exceptionDetails?.text),
  consoleErrors: events
    .filter(
      (event) =>
        (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') ||
        (event.method === 'Log.entryAdded' && event.params.entry?.level === 'error'),
    )
    .map((event) =>
      event.method === 'Log.entryAdded'
        ? `${event.params.entry.text}${event.params.entry.url ? ` @ ${event.params.entry.url}` : ''}`
        : (event.params.args ?? []).map((arg) => arg.value ?? arg.description).join(' '),
    ),
});

/** 断言集中在这里：每条都给"怎么修"，不是只说"错了"（arch-6 J1 第 3 条）。 */
function judge({ perf, crossHash, pageErrors, consoleErrors, shell }) {
  const failures = [];
  if (pageErrors.length > 0) failures.push(`pageerror ${pageErrors.length} 条：${pageErrors[0]}`);
  if (consoleErrors.length > 0) failures.push(`console.error ${consoleErrors.length} 条：${consoleErrors[0]}`);
  if (perf === null) return [...failures, '页面没有暴露 __perf：入口没跑起来（看 main 有没有抛）'];
  if (perf.errors.length > 0) failures.push(`运行期报错：${perf.errors[0]}`);

  if (IS_APP) {
    if (shell === null) return [...failures, '页面上没有 [data-testid="shell"]：壳没挂上'];
    if (shell.state !== 'ready') {
      return [...failures, `壳的状态是 "${shell.state}"，不是 ready：${shell.text}`];
    }
    if (shell.clips < 1) failures.push(`壳读到的 clips=${shell.clips}（要求 ≥ 1）：/scene 没喂进来`);
    return failures;
  }

  if ((perf.mounts ?? 0) < 1) failures.push('画布没挂载（__perf.mounts = 0）：CanvasHost 的 paint 没被调用');
  if ((perf.frames ?? 0) < MIN_FRAMES) failures.push(`只画了 ${perf.frames} 帧（要求 ≥ ${MIN_FRAMES}）：时钟没跑或被节流`);
  if (!perf.lastHash) failures.push('没有 callHash：这一帧没算出来');
  if (AT !== null && crossHash !== perf.lastHash) {
    failures.push(`跨页面 hash 不同：${perf.lastHash} vs ${crossHash}（同 t=${AT} 两份文档）`);
  }
  return failures;
}

async function main() {
  const started = Date.now();
  const browser = findBrowser();
  if (browser === undefined) {
    throw new Error(
      '没找到 Chrome / Edge / Chromium：探针必须在真浏览器里跑，不能拿 happy-dom 冒充。' +
        '装一个浏览器，或设 CHROME_PATH 指到可执行文件。',
    );
  }

  const rig = createRig();
  try {
    await startServers(rig);
    const pageUrl = pageUrlOf();
    const wsUrl = await launchBrowser(rig, browser, pageUrl);

    const cdp = await connectCdp(wsUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(DURATION);
    const perf = AT === null ? await readPerf(cdp) : await waitForHash(cdp, 4000);
    const shell = IS_APP ? await readShell(cdp) : null;

    // 跨页面：同一个 t 在**两份独立的文档**里各算一次，hash 必须相同。
    // 同一进程内连调三次证明不了它——那证明的是"函数没读全局状态"。
    let crossHash = null;
    if (AT !== null) {
      await cdp.send('Page.navigate', { url: `${pageUrl}&again=1` });
      crossHash = (await waitForHash(cdp, 4000))?.lastHash ?? null;
    }
    const { pageErrors, consoleErrors } = errorOf(cdp.events);
    cdp.close();

    const failures = judge({ perf, crossHash, pageErrors, consoleErrors, shell });
    if (failures.length > 0) {
      console.error(`[probe] 失败 ${failures.length} 条：`);
      for (const failure of failures) console.error(`  · ${failure}`);
      process.exitCode = 1;
      return;
    }

    console.log(
      IS_APP
        ? `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
            `壳 state=${shell.state} clips=${shell.clips} renders=${perf.renders} · 无 pageerror`
        : `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
            `frames=${perf.frames} mounts=${perf.mounts} ` +
            `t=${Number(perf.lastT).toFixed(3)} callHash=${perf.lastHash}` +
            (AT === null ? '' : ' · 跨页面同 t 同 hash ✓'),
    );
  } finally {
    await rig.cleanup();
  }
}

main().catch((error) => {
  console.error(`[probe] 失败：${error.message}`);
  process.exitCode = 1;
});
