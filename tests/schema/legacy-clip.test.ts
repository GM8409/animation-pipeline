// 旧契约（`clip.cam`）的提示：别让人对着一串 zod 错猜"是不是文件坏了"。
// 钉住三件事：旧形状给可执行命令、当代形状一句不说话、非对象不炸。
import { describe, expect, it } from 'vitest';
import { LEGACY_CLIP_HINT, legacyClipHint } from '../../contract/legacy.ts';

describe('旧契约片子的提示', () => {
  it('根上有 cam：给出迁移脚本那一句', () => {
    const legacy = { id: 'intro', duration: 3, cam: [{ at: 0, rect: { x: 0, y: 0, w: 16, h: 9 } }], behaviors: [] };
    expect(legacyClipHint(legacy)).toBe(LEGACY_CLIP_HINT);
    expect(LEGACY_CLIP_HINT).toContain('tools/migrate/cam-to-channels.mjs');
  });

  it('当代形状（channels）一句不说', () => {
    const current = {
      id: 'intro',
      duration: 3,
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'b1', at: 0, rect: { x: 0, y: 0, w: 16, h: 9 } }] }],
      behaviors: [],
    };
    expect(legacyClipHint(current)).toBeNull();
  });

  it('缺 channels 但没有 cam：不冒充旧契约（让 schema 自己去报"至少一条"）', () => {
    expect(legacyClipHint({ id: 'x', duration: 1, behaviors: [] })).toBeNull();
  });

  it('非对象不炸', () => {
    expect(legacyClipHint(null)).toBeNull();
    expect(legacyClipHint('cam')).toBeNull();
    expect(legacyClipHint(3)).toBeNull();
  });
});
