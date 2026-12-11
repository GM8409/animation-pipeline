// B0b2 · node tools/init.mjs <dir>：写工程骨架（空目录能直接开工）
//
// 与 POST /init 同一条实现（writer/projectops.mjs），这里只负责 argv → 根，
// 并且在失败时把字段路径打出来、退出码置 1——占位期的"静默 exit 0"是 R22 那类假绿的源头。
import { initProject } from '../writer/projectops.mjs';
import { resolveProject } from './project.mjs';

const { root, fsRoot } = resolveProject(process.argv);

try {
  const result = await initProject(root, { fsRoot });
  console.log(`init ok: ${result.root}  id=${result.id}  clips=${result.clips.join(',')}`);
} catch (error) {
  const issues = Array.isArray(error.issues) ? error.issues : [{ path: root, message: String(error.message ?? error) }];
  for (const issue of issues) console.error(`${issue.path}: ${issue.message}`);
  process.exitCode = 1;
}
