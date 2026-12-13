// P0 ③ · 失败原因只有一份口径：`SceneError.issues` 全带上，不取第一条。
//
// 收敛前两处各写一套：一处全 join（建素材）、一处只报 `issues[0]`（素材三动作）——
// 同一个 schema 报 3 个字段，两个按钮说的话不一样。
import { describe, expect, it } from 'vitest';
import { reasonOf } from '../../host/paint/ops/paint-command.ts';
import { SceneError } from '../../host/store/dispatch.ts';

describe('reasonOf', () => {
  it('没有 issues 就只说路由和状态码', () => {
    expect(reasonOf(new SceneError('POST /proto 500', []))).toBe('POST /proto 500');
  });

  it('多个字段全带上，用「；」隔开（不再只报第一条）', () => {
    const error = new SceneError('POST /proto 400', [
      { path: 'kind', message: '要用目录名' },
      { path: 'bones[1].len', message: '要是正数' },
    ]);
    expect(reasonOf(error)).toBe('POST /proto 400：kind 要用目录名；bones[1].len 要是正数');
  });

  it('普通 Error 与字符串都给得出人话', () => {
    expect(reasonOf(new Error('fetch failed'))).toBe('fetch failed');
    expect(reasonOf('砰')).toBe('砰');
  });
});
