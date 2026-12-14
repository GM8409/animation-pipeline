// 2026-12-14 的破坏性契约变更（`Clip.cam` → `clip.channels`）没升 `SCHEMA_VERSION`，
// 于是"仓库外的旧工程"打不开时，人会看到一串 zod 错（根对象有多余键 `cam`、缺少 `channels`），
// 而不是"这是旧契约，跑一次迁移脚本"。
//
// 这里补的就是那一句人话。判据只有一条、且很便宜：**根上有 `cam`**（旧契约的必填专用轨）。
// 只看 `cam`、不看"缺 channels"：缺 channels 也可能是新人手删的当代片子，那种情况 schema 的
// "channels 至少要有一条取景 channel" 本身就是对的，不该被这句提示盖掉。
// 命中就给出**可执行的**命令，而不是解释。
//
// 为什么不做成"自动迁移"：读路径应该只读（A8：后端不缓存、不顺手改盘）。要改就让人显式跑脚本。
//
// 为什么还不升版本号：正式 +1 要同时交 `tools/migrate/v1-to-v2.mjs` 与 golden 用例，
// 是一段独立的活；在这之前先让报错能读懂。欠账记在 debt.json 的 `schema-v1-unbumped`。
export const LEGACY_CLIP_HINT =
  '这是 2026-12-14 之前的旧契约（`clip.cam` 专用轨）：先跑 `node tools/migrate/cam-to-channels.mjs <工程目录>` 迁成 `clip.channels`，再打开';

/** 这份片子像不像旧契约；像就返回一句可执行提示，不像返回 null。 */
export function legacyClipHint(doc: unknown): string | null {
  if (doc === null || typeof doc !== 'object') return null;
  return 'cam' in (doc as Record<string, unknown>) ? LEGACY_CLIP_HINT : null;
}
