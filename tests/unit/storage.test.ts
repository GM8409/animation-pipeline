// localStorage 守卫助手：存储正常时读写删原样生效；访问抛错 / 不可用时静默降级成 null / false。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStorage, removeStorage, writeStorage } from '../../host/store/storage.ts';

const mapStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  } as Storage;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('storage 守卫', () => {
  it('正常存储：写入后能读、能删，返回值表示成功', () => {
    vi.stubGlobal('localStorage', mapStorage());
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(true);
    expect(readStorage('k')).toBe('v');
    expect(removeStorage('k')).toBe(true);
    expect(readStorage('k')).toBeNull();
  });

  it('存储访问抛错（隐私模式 / file://）：读回 null、写删回 false，不抛', () => {
    const boom = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(false);
    expect(removeStorage('k')).toBe(false);
  });

  it('storage 不存在（SSR / 测试环境）：同样降级不抛', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readStorage('k')).toBeNull();
    expect(writeStorage('k', 'v')).toBe(false);
    expect(removeStorage('k')).toBe(false);
  });
});