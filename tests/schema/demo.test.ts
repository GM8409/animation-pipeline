// B0a · 正例：projects/demo 是真工程，不是玩具
//
// 这一段验的是"schema 能过真实 demo"，所以文件从磁盘读，不是内存里手搓一份对得上的对象。
// 手搓的对象只能证明"我写的 schema 能过我写的字面量"，证明不了 demo 能开工。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { ZodType } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  BaselineSchema,
  ClipSchema,
  ProjectSchema,
  PrototypeSchema,
} from '../../contract/schema/index';
import { checkPrototypeRegistry } from '../../contract/registry';
import { validate } from '../../contract/validate';

const demoUrl = (relative: string): URL => new URL(`../../projects/demo/${relative}`, import.meta.url);

const readJson = (relative: string): unknown =>
  JSON.parse(readFileSync(demoUrl(relative), 'utf8')) as unknown;

function ok<T>(schema: ZodType<T>, doc: unknown, file: string): T {
  const result = validate(schema, doc, file);
  if (!result.ok) {
    const detail = result.errors.map((e) => `  ${e.path}: ${e.message}`).join('\n');
    throw new Error(`${file} 不该有错：\n${detail}`);
  }
  return result.data;
}

describe('正例 · projects/demo', () => {
  it('project.json 过 Project，字段与 E13 一致', () => {
    const project = ok(ProjectSchema, readJson('project.json'), 'project.json');
    expect(project.version).toBe(1);
    expect(project.id).toBe('demo');
    expect(project.clips).toEqual([{ clip: 'intro', file: 'clips/intro.json' }]);
    expect(project.output).toEqual({ w: 1920, h: 1080 });
    expect(project.prototypes).toHaveLength(2);
    expect(project.beats?.beats.map((beat) => beat.intent)).toEqual([
      'gap',
      'conclusion',
      'contrast',
    ]);
  });

  it('clips/intro.json 过 Clip：exit / cam 都在，bid 唯一', () => {
    const clip = ok(ClipSchema, readJson('clips/intro.json'), 'clips/intro.json');
    expect(clip.duration).toBe(3);
    expect(clip.exit).toEqual({ kind: 'fade', dur: 0.3 });
    expect(clip.cam.keys).toHaveLength(1);
    expect(clip.behaviors).toHaveLength(4);
    expect(new Set(clip.behaviors.map((behavior) => behavior.bid)).size).toBe(clip.behaviors.length);
  });

  it('每个 proto.json 过 Prototype：engine=fig，且带骨与部件', () => {
    for (const relative of ['prototypes/card/proto.json', 'prototypes/text/proto.json']) {
      const proto = ok(PrototypeSchema, readJson(relative), relative);
      expect(proto.engine).toBe('fig');
      if (proto.engine !== 'fig') throw new Error('上面一行窄化失败，夹具坏了');
      expect(proto.bones).toHaveLength(1);
      expect(proto.parts.length).toBeGreaterThan(0);
      expect('file' in proto).toBe(false);
    }
  });

  it('登记表与磁盘一一对上（不触发未登记 / 登记但不存在）', () => {
    const project = ok(ProjectSchema, readJson('project.json'), 'project.json');
    const found = readdirSync(new URL('../../projects/demo/prototypes/', import.meta.url), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `prototypes/${entry.name}/proto.json`)
      .filter((relative) => existsSync(demoUrl(relative)))
      .sort();

    expect(found).toHaveLength(2);
    expect(checkPrototypeRegistry(project.prototypes, found)).toEqual([]);
  });

  it('Baseline 也是五份之一（形状立住，基线网 B5 才跑）', () => {
    const baseline = ok(
      BaselineSchema,
      { clip: 'intro', frames: [{ t: 0, callHash: 'a'.repeat(64) }] },
      'tests/baseline/intro.json',
    );
    expect(baseline.frames).toHaveLength(1);
  });
});
