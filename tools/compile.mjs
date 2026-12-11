// B5c · 读 → 校验 → 打包 → 写 dist
//
// 只做四件事（todo-6 风险 3）：读工程、过 schema、vite 打一个 IIFE、写 index.html。
// 任何"顺手在这算点东西"都会变成第二个渲染器——这里不许出现 render / frameAt / hash。
//
// 用法：node --experimental-strip-types tools/compile.mjs [项目目录] [--out dist]
//   `--experimental-strip-types` 是为了直接 import contract 的 .ts（B5 前置结论 2）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ClipSchema } from '../contract/schema/clip.ts';
import { ProjectSchema } from '../contract/schema/project.ts';
import { PrototypeSchema } from '../contract/schema/prototype.ts';
import { validate } from '../contract/validate.ts';
import { resolveProject } from './project.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(root, relative) {
  const abs = path.join(root, relative);
  if (!fs.existsSync(abs)) throw new Error(`缺文件：${relative}（${abs}）`);
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (error) {
    throw new Error(`${relative} 不是合法 JSON：${error.message}`);
  }
}

function checked(schema, raw, file) {
  const result = validate(schema, raw, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path}: ${e.message}`).join('；');
    throw new Error(`${file} 不合法：${detail}`);
  }
  return result.data;
}

/** 读工程：project + clips（按登记顺序）+ prototypes + 每个 code 原型的源码。 */
function readFilm(root) {
  const project = checked(ProjectSchema, readJson(root, 'project.json'), 'project.json');
  const clips = project.clips.map((slot) =>
    checked(ClipSchema, readJson(root, slot.file), slot.file),
  );
  const prototypes = project.prototypes.map((relative) =>
    checked(PrototypeSchema, readJson(root, relative), relative),
  );
  const codes = {};
  for (const proto of prototypes) {
    if (proto.engine !== 'code') continue;
    const abs = path.join(root, proto.file);
    if (!fs.existsSync(abs)) throw new Error(`原型 "${proto.kind}" 的 ${proto.file} 不存在`);
    codes[proto.file] = fs.readFileSync(abs, 'utf8');
  }
  return { project, clips, prototypes, codes };
}

/** 内联进 `<script>` 的 JSON：`<` 转义，免得内容里一个 `</script>` 把页面劈开。 */
function inlineJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function htmlOf(project, data) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${project.title}</title>
<style>
  html, body { margin: 0; height: 100%; background: ${project.background}; }
  body { display: grid; place-items: center; overflow: hidden; }
  canvas { max-width: 100vw; max-height: 100vh; }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<script>window.__FILM__ = ${inlineJson(data)};</script>
<script src="./film.js"></script>
<script>Film.startFilm(window.__FILM__);</script>
</body>
</html>
`;
}

async function bundle(outDir) {
  const { build } = await import('vite');
  await build({
    configFile: false,
    logLevel: 'warn',
    root: ROOT,
    build: {
      lib: {
        entry: path.join(ROOT, 'host', 'film', 'main.ts'),
        formats: ['iife'],
        name: 'Film',
        fileName: () => 'film.js',
      },
      outDir,
      emptyOutDir: true,
      target: 'es2020',
      minify: false,
      sourcemap: false,
    },
  });
}

async function main() {
  const { root, out } = resolveProject(process.argv, { fallback: path.join(ROOT, 'projects', 'demo') });
  const film = readFilm(root);
  await bundle(out);

  const data = {
    project: film.project,
    clips: film.clips,
    prototypes: film.prototypes,
    codes: film.codes,
  };
  fs.writeFileSync(path.join(out, 'index.html'), htmlOf(film.project, data), 'utf8');
  // B5 没有媒体；目录先建出来，路径规则（相对 `./media/`）从第一版就成立。
  fs.mkdirSync(path.join(out, 'media'), { recursive: true });

  const size = (relative) => `${(fs.statSync(path.join(out, relative)).size / 1024).toFixed(1)} KB`;
  const total = film.clips.reduce((sum, clip) => sum + clip.duration, 0);
  console.log(
    `[compile] ${path.basename(root)} → ${path.relative(ROOT, out) || out}：` +
      `${film.clips.length} 段 / ${total}s / ${film.prototypes.length} 原型 / ` +
      `film.js ${size('film.js')} / index.html ${size('index.html')}`,
  );
  console.log(`[compile] 打开：${pathToFileURL(path.join(out, 'index.html')).href}`);
}

main().catch((error) => {
  console.error(`[compile] 失败：${error.message}`);
  process.exit(1);
});
