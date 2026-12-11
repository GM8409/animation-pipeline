// B5c · 基线网：逐帧比 `callHash`，红了要能指出是哪个时刻、哪一串调用
//
// 基线表存 hash 不存像素（arch-1.7 D10）。这里不做"服务器侧渲染"：
// runtime 在无 DOM 的进程里能跑全（todo-6 结论 1），所以基线就是"同一份 runtime 再算一遍"。
//
// **edit 恒为 false**：draw 编辑时按"入场已完成"画（R6 / D11），用编辑态出基线，
// 基线永远是全构图，片子播出来缺入场而门禁是绿的。
//
// 用法：
//   node --experimental-strip-types tools/check-baseline.mjs            # 比对（红则 exit 1）
//   node --experimental-strip-types tools/check-baseline.mjs --write    # 生成/重写 tests/baseline/*.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BaselineSchema } from '../contract/schema/baseline.ts';
import { ClipSchema } from '../contract/schema/clip.ts';
import { ProjectSchema } from '../contract/schema/project.ts';
import { PrototypeSchema } from '../contract/schema/prototype.ts';
import { validate } from '../contract/validate.ts';
import { buildStage, frameAt } from '../runtime/render.ts';
import { resolveProject } from './project.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = process.argv.includes('--write');

function readJson(root, relative) {
  const abs = path.join(root, relative);
  if (!fs.existsSync(abs)) throw new Error(`缺文件：${relative}`);
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

function checked(schema, raw, file) {
  const result = validate(schema, raw, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path}: ${e.message}`).join('；');
    throw new Error(`${file} 不合法：${detail}`);
  }
  return result.data;
}

function loadFilm(root) {
  const project = checked(ProjectSchema, readJson(root, 'project.json'), 'project.json');
  const clips = project.clips.map((slot) => ({
    file: slot.file,
    clip: checked(ClipSchema, readJson(root, slot.file), slot.file),
  }));
  const prototypes = project.prototypes.map((relative) =>
    checked(PrototypeSchema, readJson(root, relative), relative),
  );
  const codes = {};
  for (const proto of prototypes) {
    if (proto.engine !== 'code') continue;
    codes[proto.file] = path.join(root, proto.file);
  }
  return { project, clips, prototypes, codes };
}

/**
 * 取帧点（todo-6 待确定点）：首帧、末帧、每个 `appear` 完成时刻、4 个固定伪随机点。
 * 随机点用黄金比例展开，不读时钟也不抽签——同一份 clip 永远取同一批 t。
 */
function framesOf(clip) {
  const ts = new Set([0, clip.duration]);
  for (const behavior of clip.behaviors) {
    if (behavior.action !== 'appear') continue;
    ts.add(Math.min(clip.duration, Number((behavior.at + behavior.dur).toFixed(4))));
  }
  for (let i = 0; i < 4; i += 1) {
    const fraction = ((i + 1) * 0.618) % 1;
    ts.add(Number((fraction * clip.duration).toFixed(3)));
  }
  return [...ts].sort((a, b) => a - b);
}

async function hashRows(project, clip, prototypes, codes) {
  // 单段 stage：基线按段存（BaselineSchema 的 `clip` 是段名），不依赖连放的累计 t。
  const loadCode = async (file) => {
    const url = pathToFileURL(codes[file]).href;
    const module = await import(url);
    return { source: fs.readFileSync(codes[file], 'utf8'), module: module.default };
  };
  const stage = await buildStage(project, [clip], prototypes, { loadCode });
  return framesOf(clip).map((t) => {
    const frame = frameAt(stage, t);
    return { t, callHash: frame.callHash, calls: frame.calls };
  });
}

function diffRows(name, expected, actual) {
  const failures = [];
  for (const row of actual) {
    const want = expected.get(row.t);
    if (want === undefined) {
      failures.push(`${name} t=${row.t}：表里没有这一帧（表与取帧点对不上）`);
      continue;
    }
    if (want !== row.callHash) {
      const calls = row.calls.slice(0, 6).map((call) => `${call.id}:${call.entry}`).join(' ');
      failures.push(`${name} t=${row.t}：表 ${want} / 算 ${row.callHash}；当前调用 ${calls}`);
    }
  }
  return failures;
}

async function main() {
  const { root } = resolveProject(process.argv, { fallback: path.join(ROOT, 'projects', 'demo') });
  const film = loadFilm(root);
  const failures = [];
  const lines = [];

  for (const { file, clip } of film.clips) {
    const rows = await hashRows(film.project, clip, film.prototypes, film.codes);
    const baselineFile = path.join('tests', 'baseline', `${clip.id}.json`);

    if (WRITE) {
      const abs = path.join(ROOT, baselineFile);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const doc = { clip: clip.id, frames: rows.map(({ t, callHash }) => ({ t, callHash })) };
      checked(BaselineSchema, doc, baselineFile);
      fs.writeFileSync(abs, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
      lines.push(`${clip.id}: 写入 ${rows.length} 帧 → ${baselineFile}`);
      continue;
    }

    const abs = path.join(ROOT, baselineFile);
    if (!fs.existsSync(abs)) {
      failures.push(`缺基线表 ${baselineFile}：先跑 --write 生成（${file}）`);
      continue;
    }
    const baseline = checked(BaselineSchema, JSON.parse(fs.readFileSync(abs, 'utf8')), baselineFile);
    if (baseline.clip !== clip.id) {
      failures.push(`${baselineFile} 的 clip 是 "${baseline.clip}"，工程里这一段叫 "${clip.id}"`);
      continue;
    }
    const expected = new Map(baseline.frames.map((frame) => [frame.t, frame.callHash]));
    const got = diffRows(clip.id, expected, rows);
    failures.push(...got);
    if (got.length === 0) lines.push(`${clip.id}: ${rows.length} 帧一致`);
  }

  for (const line of lines) console.log(`[baseline] ${line}`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`[baseline] 红：${failure}`);
    console.error(`[baseline] ${failures.length} 处不一致`);
    process.exit(1);
  }
  console.log(`[baseline] ok：${film.clips.length} 段全绿（edit:false）`);
}

main().catch((error) => {
  console.error(`[baseline] 失败：${error.message}`);
  process.exit(1);
});
