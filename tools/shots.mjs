#!/usr/bin/env node
// P2 ⑫ · 实测脚本跑手：先把服务弄对，再跑 `docs/shots/**/*.py`。
//
// 原来每次都靠人记：writer 要在 5180、vite 要在 5199、writer 指哪个工程——改完 writer 忘了重启，
// 脚本打到旧进程上还"全绿"，这是实测最贵的一种错（P1 ⑥ 搬目录时就差点被它骗）。
//
// 用法：
//   node tools/shots.mjs docs/shots/m0/m0-check.py
//   node tools/shots.mjs docs/shots/m4/m4-proto.py --project projects/_m0check --keep
//
// 行为：
//   1. writer **默认重启**（`--project` 指到哪个工程就是哪个，绝不赌旧进程）；
//   2. vite 没在听才起（`--vite-port`，默认 5199）；
//   3. 传 `SHOTS_VITE` / `SHOTS_WRITER` 给脚本（新脚本按环境变量拼 URL，老脚本写死端口也照样能跑）；
//   4. 跑完只收自己起的进程；`--keep` 留着自己看。
import { spawn } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function flag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const keep = process.argv.includes('--keep');
const snapshot = process.argv.includes('--snapshot');
const reset = process.argv.includes('--reset');
const vitePort = Number(flag('vite-port', process.env.SHOTS_VITE_PORT ?? '5199'));
const writerPort = Number(flag('writer-port', process.env.SHOTS_WRITER_PORT ?? '5180'));
const project = flag('project', 'projects/_m0check');
const all = process.argv.includes('--all');
const timeoutSec = Number(flag('timeout', '240'));
const script = process.argv.slice(2).find((arg) => arg.endsWith('.py'));
const restartWriter = !process.argv.includes('--no-restart');

/** vite 默认只听 `::1`、writer 只听 `127.0.0.1`：两个都要探，不然会把"已在听"判成"没起"。 */
function liveOn(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.setTimeout(600);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function live(port) {
  if (await liveOn(port, '127.0.0.1')) return true;
  return liveOn(port, '::1');
}

async function waitLive(port, seconds) {
  for (let i = 0; i < seconds * 4; i += 1) {
    if (await live(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function stopPort(port) {
  if (!(await live(port))) return;
  const out = await new Promise((resolve) => {
    const child = spawn('powershell', ['-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess | Select-Object -Unique`], { windowsHide: true });
    let text = '';
    child.stdout.on('data', (chunk) => (text += chunk));
    child.on('close', () => resolve(text));
  });
  for (const pid of out.split(/\s+/).filter((token) => /^\d+$/.test(token))) {
    try {
      process.kill(Number(pid));
    } catch {
      // 已经退了就算了
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
}

function pythonOf() {
  const explicit = flag('py', process.env.SHOTS_PY);
  if (explicit !== undefined) return explicit;
  const conda = 'E:/miniconda3/python.exe';
  return existsSync(conda) ? conda : 'python';
}

const started = [];

/**
 * 夹具快照 / 复位（2026-12-15 加；口径见 `docs/reviews/2026-12-15-fixture-spec.md`）。
 *
 * 29 条脚本共用 `projects/_m0check` 这一份可变夹具，而它**不入库**（`.gitignore` 的 `/projects/*`）：
 * 前一条把部件画上去、把面删掉、把图层锁上，后一条就在另一个世界里跑；谁在一台机器上把夹具弄脏了，
 * 别人的"红"就再也解释不清。所以定成：
 *   - **基线入库**：`fixtures/m0check/`（`.bak` 不入），可 review、谁拉下来都一样；
 *   - `--reset`：跑前从基线恢复，让每条脚本面对同一个世界；
 *   - `--snapshot`：用工作副本**覆盖**基线——这是显式动作，做完要跟一次全量复跑。
 * 为什么必须字节冻结、不按语义重建：画布是 `fitOf(内容包围盒)` 居中等比（`paint-geom.ts:21`），
 * 夹具里多一条残留笔迹都会改掉所有点击的落点（实测见 spec 文档 §4）。
 * 脚本里的路径是写死的（`E:/.../projects/_m0check`），所以复位只能在这里做，不是换 --project。
 */
const FIXTURE = path.join(ROOT, 'fixtures', 'm0check');
const LEGACY_BACKUP = path.join(ROOT, 'projects', '.m0check-base');
const KNOWN_RED = path.join(ROOT, 'fixtures', 'known-red.json');

function copyDir(from, to) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, filter: (src) => !src.endsWith('.bak') });
}

function handleSnapshot() {
  const live = path.resolve(ROOT, project);
  const base = existsSync(FIXTURE) ? FIXTURE : LEGACY_BACKUP;
  if (snapshot) {
    copyDir(live, FIXTURE);
    console.log(`[shots] 夹具基线更新：${project} → fixtures/m0check（记得全量复跑一遍再提交）`);
  }
  if (reset) {
    if (!existsSync(base)) {
      throw new Error('没有基线可复位：先把夹具弄成想要的样子，跑一次 `--snapshot`（会写 fixtures/m0check）');
    }
    copyDir(base, live);
    console.log(`[shots] 夹具复位：${path.relative(ROOT, base)} → ${project}`);
  }
}

async function ensureServices() {
  if (restartWriter) {
    await stopPort(writerPort);
    const writer = spawn(process.execPath, ['writer/server.mjs', '--project', path.resolve(ROOT, project)], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(writerPort) },
      stdio: 'ignore',
      windowsHide: true,
    });
    started.push(writer);
    if (!(await waitLive(writerPort, 20))) throw new Error(`writer 没起来（${project}，端口 ${writerPort}）`);
    console.log(`[shots] writer 重启：${project} @ ${writerPort}`);
  }

  if (!(await live(vitePort))) {
    const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(vitePort), '--strictPort'], {
      cwd: ROOT,
      stdio: 'ignore',
      windowsHide: true,
    });
    started.push(vite);
    if (!(await waitLive(vitePort, 40))) throw new Error(`vite 没起来（端口 ${vitePort}）`);
    console.log(`[shots] vite 起了：${vitePort}`);
  } else {
    console.log(`[shots] vite 已在 ${vitePort}`);
  }
}

async function runScript(target = script) {
  const py = pythonOf();
  console.log(`[shots] ${path.relative(ROOT, target)} ← ${py}`);
  const code = await new Promise((resolve) => {
    const child = spawn(py, [target], {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        SHOTS_VITE: `http://localhost:${vitePort}`,
        SHOTS_WRITER: `http://127.0.0.1:${writerPort}`,
        SHOTS_VITE_PORT: String(vitePort),
        SHOTS_WRITER_PORT: String(writerPort),
        SHOTS_PROJECT: project,
      },
      windowsHide: true,
    });
    child.on('close', resolve);
  });
  return code ?? 1;
}

/** 带单条超时的跑法：`--all` 用，避免一条挂住把整批拖死。 */
async function runScriptWithTimeout(target, seconds) {
  const py = pythonOf();
  const child = spawn(py, [target], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      SHOTS_VITE: `http://localhost:${vitePort}`,
      SHOTS_WRITER: `http://127.0.0.1:${writerPort}`,
      SHOTS_VITE_PORT: String(vitePort),
      SHOTS_WRITER_PORT: String(writerPort),
      SHOTS_PROJECT: project,
    },
    windowsHide: true,
  });
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // 已经退了就算了
      }
      resolve('timeout');
    }, seconds * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? 'green' : 'red');
    });
  });
}

function scriptList() {
  const found = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.py') && !entry.name.startsWith('_')) found.push(full);
    }
  };
  walk(path.join(ROOT, 'docs', 'shots'));
  // 转正后的假门禁：tools/paint-checks（docs/shots 是产物目录，会被 clean/restore 干掉）
  walk(path.join(ROOT, 'tools', 'paint-checks'));
  return found.sort();
}

function loadKnownRed() {
  if (!existsSync(KNOWN_RED)) return new Map();
  const parsed = JSON.parse(readFileSync(KNOWN_RED, 'utf8'));
  return new Map((parsed.reds ?? []).map((item) => [item.script, item.reason]));
}

/**
 * `--all`：整批跑，逐条跟前一条的结论对账。
 *
 * 只"能跑"不算门禁，能**判**才算：`fixtures/m0check/known-red.json` 记着"这份基线上本来就红、
 * 且已定性为脚本侧硬编码"的那几条；跑完分三档——绿 / 已知红 / 意外红。
 * 意外红（或已知红悄悄变绿）才需要人看，其余不必逐条读输出。
 */
async function runAll() {
  const py = pythonOf();
  await ensureServices();
  const known = loadKnownRed();
  const results = [];
  for (const target of scriptList()) {
    const rel = path.relative(ROOT, target).replaceAll('\\', '/');
    if (reset) handleSnapshot();
    process.stdout.write(`\n[shots] ${rel} … `);
    const began = Date.now();
    const verdict = await runScriptWithTimeout(target, timeoutSec);
    const seconds = Math.round((Date.now() - began) / 1000);
    const isKnown = known.has(rel);
    const state = verdict === 'green' ? (isKnown ? 'now-green' : 'green') : isKnown ? 'known-red' : 'unexpected';
    process.stdout.write(`${state}（${seconds}s）\n`);
    results.push({ script: rel, state, seconds, known: isKnown ? known.get(rel) : null });
  }
  const count = (state) => results.filter((item) => item.state === state).length;
  const summary = {
    ranAt: new Date().toISOString(),
    python: py,
    total: results.length,
    green: count('green'),
    knownRed: count('known-red'),
    unexpected: count('unexpected'),
    nowGreen: count('now-green'),
    results,
  };
  const out = path.join(process.env.TEMP ?? ROOT, 'shots-last-run.json');
  writeFileSync(out, JSON.stringify(summary, null, 2), 'utf8');
  console.log(
    `\n[shots] ${summary.total} 条：绿 ${summary.green} / 已知红 ${summary.knownRed} / 意外 ${summary.unexpected} / 已知红转绿 ${summary.nowGreen}`,
  );
  console.log(`[shots] 明细：${out}`);
  for (const item of results.filter((entry) => entry.state === 'unexpected')) console.log(`[shots] 意外红：${item.script}`);
  for (const item of results.filter((entry) => entry.state === 'now-green')) console.log(`[shots] 已知红转绿（该从 known-red.json 删掉）：${item.script}`);
  if (summary.unexpected > 0) process.exitCode = 1;
}

async function main() {
  if (all) {
    const code = await runAll();
    if (!keep) for (const child of started) child.kill();
    console.log('[shots] 跑完记得 `git checkout -- docs/shots` 并清掉脚本副产物 png');
    process.exitCode = process.exitCode ?? code ?? 0;
    return;
  }
  if (script === undefined && !snapshot && !reset) throw new Error('缺脚本路径：node tools/shots.mjs docs/shots/m0/m0-check.py');
  if (snapshot || reset) handleSnapshot();
  if (script === undefined) {
    console.log('[shots] 只动夹具，没跑脚本（--snapshot 存基线 / --reset 复位）');
    return;
  }
  await ensureServices();
  const code = await runScript();
  if (keep) console.log('[shots] --keep：服务留着');
  else for (const child of started) child.kill();
  // 截图会被脚本重写：这类产物不入库，跑完提醒一句（不自动 checkout，免得盖掉想留的图）
  console.log('[shots] 跑完记得 `git checkout -- docs/shots`（脚本会重写截图字节）');
  process.exitCode = code;
}

main().catch((error) => {
  console.error(`[shots] 失败：${error.message}`);
  for (const child of started) child.kill();
  process.exitCode = 1;
});
