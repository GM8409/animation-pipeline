// B1c · 探针：开一次页面，收 pageerror / console.error / __perf（arch-6 J1 的 3 秒那条）
//
// 为什么不是"跑 vitest 就够了"：draw 的实测（R24）——改完 import 整页白屏，而 `npm run check` 只查语法，看不见跨文件符号缺失。
//
// 做法：起 writer（喂 /scene）+ vite（喂 play.html）+ 一个真浏览器（CDP 走 WebSocket）。
// **没有浏览器就显式失败**，不许静默 exit 0（R22 的教训：假绿比红灯贵）。
//
// 两个用法：`node tools/probe.mjs` 连播（看 frames / mounts / 有没有报错）；
// `node tools/probe.mjs --at 1.2` 定格（同一 t 在两份独立文档里各算一次，hash 必须相同）。
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { driveClick, driveEdit, driveOpen, drivePick, drivePlay, driveWheel, judgeApp, readShell } from './probe-app.mjs';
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
// 摄像页：有画布，但默认**暂停**（只画挂载那一帧），所以帧数门槛不能用放映页的 30。
const IS_CAM = PAGE.includes('/cam/');
// `--no-root`：不带 `?root=` 启动，验路径面板（面板 → /fs → 打开 → /scene 那条路）。
const NO_ROOT = process.argv.includes('--no-root');
// 产物（`dist/...`）或显式绝对 URL：**不经 dev server**。
// 理由不是"vite 起不来"，而是产物验收必须在"只有浏览器"的环境里做——
// 让 dev server 参与，等于用开发那条链验产物，`file://` 双击能不能开根本没被验证。
// dev 页仍是默认路径（writer + vite + 浏览器三件套）。
const DIRECT_URL = /^(file:|https?:)/i.test(PAGE)
  ? PAGE
  : PAGE.startsWith('dist/')
    ? pathToFileURL(path.join(ROOT, PAGE)).href
    : null;
// `--edit`：允许 `driveEdit` 真写盘。**默认关**——这一条会把 `projects/demo` 的
// `dur` 改成 1.2，跑完不还原（第一次就是这么把仓库弄脏的）。要跑就配一个副本：
// `--edit --project projects/.probe-tmp`。
const ALLOW_EDIT = process.argv.includes('--edit');
// A7 的验收要"播 10 秒壳渲染 0 次"：时长可调，默认 1.2 s 是给每次改动的粗检。
const PLAY_MS = Number(argOf('play-ms', 1200));
/** `--no-play`：跳过"播一下再停"（定点截图用，否则播放头会被改掉）。 */
const NO_PLAY = process.argv.includes('--no-play');
// 画布内部像素 "x,y" 点中某实例；`--click <testId>` 点按钮；`--zoom <格>` 滚轮缩放（每格 1.1×）。
const PICK = argOf('pick', ''), CLICK = argOf('click', ''), ZOOM = argOf('zoom', '');
// `--shot <png>`：把当前画面存下来。**图是第一判据**——hash 只能证明"两次算的一样"，
// 证明不了"算对了"；见过"画面看着没问题、hash 每次不同"（播放中的 t 是连续浮点），
// 也见过反过来。所以先看图，确认 hash 与画面同进同退，再拿 hash 快跑。
const SHOT = argOf('shot', '');
/** 截图前切三态：`--mode object|edit|skeleton`（空 = 不动）。 */
const MODE = argOf('mode', '');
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
  // 产物页：不喂 /scene、不起 vite——它自己带数据、自己带渲染。
  if (DIRECT_URL !== null) return;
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
  if (DIRECT_URL !== null) {
    if (AT === null) return DIRECT_URL;
    const glued = DIRECT_URL.includes('?') ? `${DIRECT_URL}&t=` : `${DIRECT_URL}?t=`;
    return `${glued}${encodeURIComponent(AT)}`;
  }
  const base = `http://127.0.0.1:${VITE_PORT}/${PAGE}?writer=${encodeURIComponent(`http://127.0.0.1:${WRITER_PORT}`)}`;
  const rooted = (IS_APP || IS_CAM) && !NO_ROOT ? `${base}&root=${encodeURIComponent(PROJECT_ROOT)}` : base;
  return AT === null ? rooted : `${rooted}&t=${encodeURIComponent(AT)}`;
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

/** 放映页的判据（app 页的判据在 `probe-app.mjs`，两边的 DOM 契约不同，不共用一个函数）。 */
function judge({ perf, crossHash, pageErrors, consoleErrors }) {
  const failures = [];
  if (pageErrors.length > 0) failures.push(`pageerror ${pageErrors.length} 条：${pageErrors[0]}`);
  if (consoleErrors.length > 0) failures.push(`console.error ${consoleErrors.length} 条：${consoleErrors[0]}`);
  if (perf === null) return [...failures, '页面没有暴露 __perf：入口没跑起来（看 main 有没有抛）'];
  if (perf.errors.length > 0) failures.push(`运行期报错：${perf.errors[0]}`);

  if ((perf.mounts ?? 0) < 1) failures.push('画布没挂载（__perf.mounts = 0）：CanvasHost 的 paint 没被调用');
  // 摄像页默认暂停：挂载时只画一帧，用 30 当门槛是必然假红。
  const floor = IS_CAM ? 1 : MIN_FRAMES;
  if ((perf.frames ?? 0) < floor) failures.push(`只画了 ${perf.frames} 帧（要求 ≥ ${floor}）：时钟没跑或被节流`);
  if (!perf.lastHash) failures.push('没有 callHash：这一帧没算出来');
  if (AT !== null && crossHash !== perf.lastHash) {
    failures.push(`跨页面 hash 不同：${perf.lastHash} vs ${crossHash}（同 t=${AT} 两份文档）`);
  }
  return failures;
}

/** 存一张 PNG。路径相对仓库根；目录不存在就建。 */
async function shoot(cdp, file) {
  const target = path.resolve(ROOT, file);
  mkdirSync(path.dirname(target), { recursive: true });
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(target, Buffer.from(shot.data ?? shot, 'base64'));
  return target;
}

/** 截图前切三态（`--mode`）：同一帧看三种可见面，否则只能靠代码推断。 */
async function switchMode(cdp) {
  if (MODE === '') return;
  await cdp.send('Runtime.evaluate', {
    expression: `document.querySelector('[data-testid="mode-${MODE}"]')?.click()`,
  });
  await sleep(400);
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
    const opened = IS_APP && NO_ROOT ? await driveOpen(cdp) : null;
    const shell = IS_APP ? await readShell(cdp) : null;
    // 缩放放在点选之前：验的是"放大之后还点得中"（视图与命中走同一条逆变换）。
    const zoomed = IS_APP && ZOOM !== '' && shell !== null && shell.state === 'ready' ? await driveWheel(cdp, Number(ZOOM)) : null;
    // 切三态必须在点选之前：骨架态点实例是"选它的骨"，切晚了就只是普通选中。
    await switchMode(cdp);
    // `--no-play`：截图前不想被"播一下再停"改掉播放头（`?t=` 定了格就要保住这个 t）。
    const play = IS_APP && !NO_PLAY && shell !== null && shell.state === 'ready' ? await drivePlay(cdp, PLAY_MS) : null;
    const [pickA, pickB] = PICK.split('>'), point = PICK === '' ? null : pickA.split(',').map(Number);
    const picked = IS_APP && shell !== null && shell.state === 'ready' ? await drivePick(cdp, !NO_PLAY, point, pickB === undefined ? null : pickB.split(',').map(Number)) : null;    // 点按钮放点选之后：检查器的"点一块"以"已经选中实例"为前提。
    const clicked = IS_APP && CLICK !== '' && shell !== null && shell.state === 'ready' ? await driveClick(cdp, CLICK) : null;
    // 点选之后的壳要**重读**：`shell` 是点之前那次快照，拿它报"选中 N 个"永远是旧值。
    const after = IS_APP && picked !== null ? await readShell(cdp) : shell;
    // 只有选中了 A 才有坞可改；`--edit` 没给就跳过（它会写盘）
    const edited = ALLOW_EDIT && picked !== null && picked.selected === 'A' ? await driveEdit(cdp) : null;
    // 图在第一判据：hash 只能说明"两次算的一样"，说明不了"算对了"
    const shotPath = SHOT === '' ? null : await shoot(cdp, SHOT);

    // 跨页面：同一个 t 在**两份独立的文档**里各算一次，hash 必须相同。
    // 同一进程内连调三次证明不了它——那证明的是"函数没读全局状态"。
    let crossHash = null;
    if (AT !== null) {
      await cdp.send('Page.navigate', { url: `${pageUrl}&again=1` });
      crossHash = (await waitForHash(cdp, 4000))?.lastHash ?? null;
    }
    const { pageErrors, consoleErrors } = errorOf(cdp.events);
    cdp.close();

    const failures = IS_APP
      ? judgeApp({ perf, pageErrors, consoleErrors, shell, play, picked, edited, opened })
      : judge({ perf, crossHash, pageErrors, consoleErrors });    if (failures.length > 0) {
      console.error(`[probe] 失败 ${failures.length} 条：`);
      for (const failure of failures) console.error(`  · ${failure}`);
      process.exitCode = 1;
      return;
    }

    const played = play === null ? '' : ` · 播 ${(play.ms ?? 1200) / 1000} s 帧 ${play.after.frames - play.before.frames} / 壳渲染 ${play.after.renders - play.before.renders}`;
    const editedLine = edited === null ? '' : ` · 坞改 dur→1.2 ${edited.status || '（无状态）'}`;
    const openedLine = opened === null ? '' : ` · 面板打开 ${opened.ok === true ? '✓' : `✗ ${opened.reason}`}`;
    const clickLine = clicked === null ? '' : ` · 点 ${CLICK} ${clicked.ok === true ? `✓ 状态栏「${clicked.status}」` : `✗ ${clicked.reason}`}`;
    const shotLine = shotPath === null ? '' : ` · 图 ${path.relative(ROOT, shotPath)}`;
    console.log(
      IS_APP
        ? `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
            `壳 state=${shell.state} clips=${shell.clips}${played}${picked === null ? '' : ` · 点选 ${picked.selected || '（没中）'} · 选中 ${after?.shapes ?? -1} 个 / 骨 ${after?.bones ?? -1} 根`}${editedLine}${clickLine}${openedLine}${shotLine} · 无 pageerror`
        : `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
            `frames=${perf.frames} mounts=${perf.mounts} ` +
            `t=${Number(perf.lastT).toFixed(3)} callHash=${perf.lastHash}` +
            (AT === null ? '' : ' · 跨页面同 t 同 hash ✓') + shotLine,
    );
    if (zoomed !== null) console.log(`[probe] 滚 ${ZOOM} 格（≈${(1.1 ** Number(ZOOM)).toFixed(2)}×）`);
  } finally {
    await rig.cleanup();
  }
}

main().catch((error) => {
  console.error(`[probe] 失败：${error.message}`);
  process.exitCode = 1;
});
