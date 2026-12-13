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
import { world } from '../../contract/types';
import { createMaterial } from '../../runtime/interpreters/registry';
import { validate } from '../../contract/validate';
import { camBlocksOf } from '../../runtime/channels';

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
    expect(project.clips).toEqual([
      { clip: 'intro', file: 'clips/intro.json' },
      { clip: 'body', file: 'clips/body.json' },
      { clip: 'outro', file: 'clips/outro.json' },
    ]);
    expect(project.output).toEqual({ w: 1920, h: 1080 });
    expect(project.prototypes).toHaveLength(4);
    expect(project.beats?.beats.map((beat) => beat.intent)).toEqual([
      'gap',
      'conclusion',
      'contrast',
    ]);
  });

  it('clips/intro.json 过 Clip：exit / cam channel 都在，bid 唯一', () => {
    const clip = ok(ClipSchema, readJson('clips/intro.json'), 'clips/intro.json');
    expect(clip.duration).toBe(3);
    expect(clip.exit).toEqual({ kind: 'fade', dur: 0.3 });
    expect(camBlocksOf(clip)).toHaveLength(1);
    expect(clip.behaviors).toHaveLength(5);
    expect(new Set(clip.behaviors.map((behavior) => behavior.bid)).size).toBe(clip.behaviors.length);
  });

  it('badge 是 demo 里唯一的双骨原型：flag 挂 leaf，root 不挂', () => {
    const badge = ok(PrototypeSchema, readJson('prototypes/badge/proto.json'), 'badge/proto.json');
    if (badge.engine !== 'fig') throw new Error('badge 必须是 fig，否则 draw 不会分派');
    expect(badge.bones.map((bone) => bone.id)).toEqual(['root', 'flag']);
    expect(badge.bones[1]?.parent).toBe('root');
    expect(badge.parts.map((part) => `${part.id}:${part.bone}`)).toEqual(['body:root', 'leaf:flag']);
  });

  it('每个 proto.json 过 Prototype：fig 带骨与部件，code 只是指向脚本', () => {
    for (const relative of ['prototypes/card/proto.json', 'prototypes/text/proto.json']) {
      const proto = ok(PrototypeSchema, readJson(relative), relative);
      expect(proto.engine).toBe('fig');
      if (proto.engine !== 'fig') throw new Error('上面一行窄化失败，夹具坏了');
      expect(proto.bones).toHaveLength(1);
      expect(proto.parts.length).toBeGreaterThan(0);
      expect('file' in proto).toBe(false);
    }

    const spark = ok(PrototypeSchema, readJson('prototypes/spark/proto.json'), 'spark/proto.json');
    expect(spark.engine).toBe('code');
    if (spark.engine !== 'code') throw new Error('上面一行窄化失败，夹具坏了');
    expect(spark.file).toBe('prototypes/spark/code.js');
    // 默认值只有一处：code.js 里那份。proto.json 再写一份，谁赢就说不清了。
    expect(spark.spec).toEqual({});
  });

  it('spark 的 code.js 真能被加载成素材（dev 那条 import 路径）', async () => {
    const proto = ok(PrototypeSchema, readJson('prototypes/spark/proto.json'), 'spark/proto.json');
    if (proto.engine !== 'code') throw new Error('夹具不是 code');
    const file = new URL(`../../projects/demo/${proto.file}`, import.meta.url);
    const source = readFileSync(file, 'utf8');
    const material = await createMaterial(proto, {
      loadCode: async () => ({ source, module: (await import(/* @vite-ignore */ file.href)).default }),
    });
    expect(material.kind).toBe('spark');
    expect(material.actions.map((action) => action.name)).toEqual(['flare']);
    // 尖刺画在盒内（B5b 改）：measure 恒等，morph 改 size 时画面才会真的变
    expect(material.measure?.({ id: 'A', proto: 'spark', at: world(0, 0), structure: {}, box: { x: 0, y: 0, w: 100, h: 40 }, alpha: 1, focus: 1, depth: 1, content: {}, z: 0, spec: {} })).toEqual(
      { x: 0, y: 0, w: 100, h: 40 },
    );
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

    expect(found).toHaveLength(4);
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
