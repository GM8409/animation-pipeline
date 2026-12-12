// B0b2 · 工程层 POST /init · POST /export（arch-5 I9 第 6 / 7 条）
//
// 这两条**不进 op / undo**：op 只承载"一整份文档"，把建目录与写产物塞进去，
// 撤销链里就会有一半文件、一半目录的东西（arch-5 I9 第 7 条结尾）。
//
// 也不走 writeDoc：那份函数会造 .bak。建骨架与导出都没有"上一版"可言——
// 第一次 init 没有旧文件，导出不该出现在撤销里。
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../contract/schema/index.ts';
import { validate } from '../contract/validate.ts';
import { SCHEMA_VERSION } from '../contract/version.ts';
import { isInside, resolveWithin } from './paths.mjs';

export class ProjectOpError extends Error {
  constructor(message, issues, status = 400) {
    super(message);
    this.name = 'ProjectOpError';
    this.code = 'EPROJOP';
    this.issues = issues;
    this.status = status;
  }
}

const writeJson = (abs, doc) => writeFile(abs, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');

/**
 * 建工程骨架：空目录能直接开工，出来的目录必须能过 `GET /scene`。
 *
 * **新建工程 = 建一份素材**（draw 里工程与素材是同一件事：一个工程一套骨、一份画布）。
 * 所以这里顺手写出第一份 `prototypes/<id>/proto.json` 并登记进 `project.json`——
 * 不登记就是"登记但不存在/存在但未登记"的报错态（arch-2 E13 第 4 条），没人想要那种空工程。
 * 素材内容只有"能开工"这一条要求：一根根骨 + 一个挂它的矩形，形状和数值都可改。
 * @param {string} targetDir 目标目录（绝对或相对 fsRoot）
 * @param {{ fsRoot?: string, title?: string, output?: { w: number, h: number } }} [options]
 */
export async function initProject(targetDir, options = {}) {
  const fsRoot = options.fsRoot ?? path.dirname(path.resolve(targetDir));
  const abs = resolveWithin(fsRoot, targetDir);

  if (existsSync(abs)) {
    const entries = await readdir(abs);
    if (entries.length > 0) {
      throw new ProjectOpError(
        '目标目录不是空的',
        [{ path: abs, message: 'init 只写空目录：已有内容的目录一律不动（覆盖别人的工程不可撤销）' }],
        409,
      );
    }
  } else {
    await mkdir(abs, { recursive: true });
  }

  const id = path.basename(abs).replace(/\s+/g, '-');
  const output = options.output ?? { w: 1920, h: 1080 };
  const protoFile = `prototypes/${id}/proto.json`;
  const project = {
    version: SCHEMA_VERSION,
    id,
    title: options.title ?? id,
    clips: [{ clip: 'intro', file: 'clips/intro.json' }],
    output,
    framing: { aspect: output.w / output.h, lock: true },
    prototypes: [protoFile],
  };
  // 第一份素材：一工程一套骨（draw 的"一个工程 = 一份素材"），所以 kind 与工程同名。
  const proto = {
    kind: id,
    engine: 'fig',
    unit: 1,
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'body',
        bone: 'root',
        box: { x: 0, y: 0, w: 320, h: 200 },
        paint: { type: 'shape', radius: 12, fill: '#e8e8ef' },
      },
    ],
  };
  const clip = {
    id: 'intro',
    duration: 3,
    entry: [],
    exit: { kind: 'cut' },
    cam: {
      keys: [{ at: 0, rect: { x: -output.w / 2, y: -output.h / 2, w: output.w, h: output.h } }],
    },
    behaviors: [],
  };

  // 骨架先过自己的 schema：init 写出一份读不回来的工程，比 init 失败更贵
  const checks = [
    [ProjectSchema, project, 'project.json'],
    [ClipSchema, clip, 'clips/intro.json'],
    [PrototypeSchema, proto, protoFile],
  ];
  for (const [schema, doc, file] of checks) {
    const checked = validate(schema, doc, file);
    if (!checked.ok) {
      throw new ProjectOpError('骨架没过 schema（这是 bug，不是用户输入问题）', checked.errors, 500);
    }
  }

  await mkdir(path.join(abs, 'clips'), { recursive: true });
  await mkdir(path.join(abs, 'prototypes', id), { recursive: true });
  await mkdir(path.join(abs, 'media'), { recursive: true });
  await writeJson(path.join(abs, 'project.json'), project);
  await writeJson(path.join(abs, 'clips', 'intro.json'), clip);
  await writeJson(path.join(abs, protoFile), proto);

  return { ok: true, root: abs, id, clips: ['intro'], prototypes: [id] };
}

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => resolve({ code: -1, stdout, stderr: String(error.message) }));
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

/**
 * 导出：mode='film' 调 tools/compile.mjs；mode='project' 是把整份工程拷到别处（"另存"）。
 * 产物**不保证**存在：compile.mjs 在 B5c 之前是占位，所以这里只认"产出物真的在"，
 * 不认退出码——一个空的 .mjs 也能 exit 0，那正是 R22 的假绿。
 * @param {string} rootDir 工程根
 * @param {{ mode?: 'film' | 'project', out?: string }} [options]
 * @param {{ fsRoot?: string }} [ctx]
 */
export async function exportFilm(rootDir, options = {}, ctx = {}) {
  const root = path.resolve(rootDir);
  const fsRoot = ctx.fsRoot ?? path.dirname(root);
  const mode = options.mode ?? 'film';
  const out = resolveWithin(fsRoot, options.out ?? path.join(root, 'dist'));

  if (mode === 'project') {
    if (out === root || isInside(out, root)) {
      throw new ProjectOpError('另存的目标不能在工程自己里面', [
        { path: out, message: '把工程拷进自己的子目录会无限递归，且产出一份读过半就炸的工程' },
      ]);
    }
    if (existsSync(out) && (await readdir(out)).length > 0) {
      throw new ProjectOpError('目标目录不是空的', [
        { path: out, message: '另存只写空目录：不覆盖已有目录' },
      ], 409);
    }
    cpSync(root, out, { recursive: true, filter: (src) => !src.endsWith('.bak') });
    return { ok: true, mode, out };
  }

  if (mode !== 'film') {
    throw new ProjectOpError(`不认识的导出模式：${mode}`, [
      { path: '(export)', message: "mode 只有 'film'（调编译）| 'project'（另存整份工程）" },
    ]);
  }

  const compile = fileURLToPath(new URL('../tools/compile.mjs', import.meta.url));
  const result = await run(process.execPath, [compile, root, '--out', out]);
  const message = (result.stderr || result.stdout || '').trim();
  if (result.code !== 0) {
    throw new ProjectOpError('编译失败', [
      { path: '(export)', message: message || `compile.mjs 退出码 ${result.code}` },
    ], 500);
  }
  if (!existsSync(path.join(out, 'index.html'))) {
    throw new ProjectOpError('编译没有产出 index.html', [
      {
        path: '(export)',
        message: 'compile.mjs 退出了 0，但没写 index.html——B5c 之前它是占位，不许当成功（R22 假绿）',
      },
    ], 500);
  }
  return { ok: true, mode, out };
}
