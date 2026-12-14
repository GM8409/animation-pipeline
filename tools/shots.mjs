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
import { cpSync, existsSync, rmSync } from 'node:fs';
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

async function runScript() {
  const py = pythonOf();
  console.log(`[shots] ${path.relative(ROOT, script)} ← ${py}`);
  const code = await new Promise((resolve) => {
    const child = spawn(py, [script], {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        SHOTS_VITE: `http://localhost:${vitePort}`,
        SHOTS_WRITER: `http://127.0.0.1:${writerPort}`,
        SHOTS_PROJECT: project,
      },
      windowsHide: true,
    });
    child.on('close', resolve);
  });
  return code ?? 1;
}

async function main() {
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
