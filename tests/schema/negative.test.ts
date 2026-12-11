// B0a · 负例：七条必须都在，每条都要指到字段路径
//
// 判据不是"报错了"，而是"报到了哪一份的哪个字段"（todo-1 验收第 2 条）。
// 第 5 / 6 条是加载期的：它们校验的是"登记表 ↔ 磁盘"，不归任何一份文档的 schema，
// 所以这里用 checkPrototypeRegistry 直接喂两份路径表，不碰 fs——两件事分开写（arch-2 E13 第 4 条）。
import { readFileSync } from 'node:fs';
import type { ZodType } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  ClipSchema,
  ProjectSchema,
  PrototypeSchema,
} from '../../contract/schema/index';
import { checkPrototypeRegistry } from '../../contract/registry';
import type { Issue } from '../../contract/validate';
import { validate } from '../../contract/validate';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../fixtures/bad/${name}`, import.meta.url), 'utf8')) as unknown;

const demoClip = (): unknown =>
  JSON.parse(
    readFileSync(new URL('../../projects/demo/clips/intro.json', import.meta.url), 'utf8'),
  ) as unknown;

function errorsOf<T>(schema: ZodType<T>, doc: unknown, file?: string): Issue[] {
  const result = validate(schema, doc, file);
  if (result.ok) throw new Error(`${file ?? '(内存对象)'} 本该失败，却过了校验`);
  return result.errors;
}

describe('负例 · 七条', () => {
  it('1 · 缺 output', () => {
    const errors = errorsOf(ProjectSchema, fixture('project-missing-output.json'), 'project.json');
    expect(errors.map((e) => e.path)).toEqual(['project.json → output']);
  });

  it('2 · clip.behaviors[].bid 重复', () => {
    const errors = errorsOf(ClipSchema, fixture('clip-dup-bid.json'), 'clips/intro.json');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.path).toBe('clips/intro.json → behaviors[1].bid');
    expect(errors[0]?.message).toContain('b1');
  });

  it('3 · exit.kind 不在 cut | fade', () => {
    const errors = errorsOf(ClipSchema, fixture('clip-bad-seam.json'), 'clips/intro.json');
    expect(errors.map((e) => e.path)).toEqual(['clips/intro.json → exit.kind']);
  });

  it('4 · 有空格的 id', () => {
    const errors = errorsOf(ClipSchema, fixture('clip-spaced-id.json'), 'clips/intro.json');
    expect(errors.map((e) => e.path)).toEqual(['clips/intro.json → id']);
  });

  it('5 · prototypes 登记了但文件不存在', () => {
    const issues = checkPrototypeRegistry(
      ['prototypes/card/proto.json', 'prototypes/text/proto.json'],
      ['prototypes/card/proto.json'],
    );
    expect(issues.map((e) => e.path)).toEqual(['prototypes/text/proto.json']);
    expect(issues[0]?.message).toContain('不存在');
  });

  it('6 · 文件存在但没登记', () => {
    const issues = checkPrototypeRegistry(
      ['prototypes/card/proto.json'],
      ['prototypes/card/proto.json', 'prototypes/text/proto.json'],
    );
    expect(issues.map((e) => e.path)).toEqual(['prototypes/text/proto.json']);
    expect(issues[0]?.message).toContain('没有登记');
  });

  it('7 · 多余键（Project / Clip / Prototype 三处都拒，params 里不锁）', () => {
    // B2 之前这条用的是 `slots`——后来落点表合法了（现名 `marks`），换成 `instances`：
    // 那才是真正不许出现的键（arch-2 E13：没有实例表）。
    const projectErrors = errorsOf(ProjectSchema, fixture('project-extra-key.json'), 'project.json');
    expect(projectErrors.map((e) => e.path)).toEqual(['project.json → instances']);

    const clipErrors = errorsOf(ClipSchema, fixture('clip-extra-key.json'), 'clips/intro.json');
    expect(clipErrors.map((e) => e.path)).toEqual(['clips/intro.json → transition']);

    const protoErrors = errorsOf(
      PrototypeSchema,
      fixture('proto-extra-key.json'),
      'prototypes/card/proto.json',
    );
    expect(protoErrors.map((e) => e.path)).toEqual(['prototypes/card/proto.json → id']);
  });
});

describe('负例 · 相邻约束（第七条的同型）', () => {
  it('fade 缺 dur 报到 exit.dur', () => {
    const clip = demoClip() as Record<string, unknown>;
    const errors = errorsOf(
      ClipSchema,
      { ...clip, exit: { kind: 'fade' } },
      'clips/intro.json',
    );
    expect(errors.map((e) => e.path)).toEqual(['clips/intro.json → exit.dur']);
  });

  it('engine=code 缺 file 报到 file', () => {
    const errors = errorsOf(
      PrototypeSchema,
      fixture('proto-code-without-file.json'),
      'prototypes/card/proto.json',
    );
    expect(errors.map((e) => e.path)).toEqual(['prototypes/card/proto.json → file']);
  });

  it('骨 id 含 ":" 就拒（能力名是 pose:<骨 id>，冒号会让边界歧义）', () => {
    const proto = JSON.parse(
      readFileSync(new URL('../../projects/demo/prototypes/card/proto.json', import.meta.url), 'utf8'),
    ) as { bones: { id: string }[] };
    const first = proto.bones[0];
    if (first === undefined) throw new Error('card 没有骨，夹具坏了');
    const errors = errorsOf(
      PrototypeSchema,
      { ...proto, bones: [{ ...first, id: 'root:x' }, ...proto.bones.slice(1)] },
      'prototypes/card/proto.json',
    );
    // 改 root 的名字会连带让 parts 指向不存在的骨，所以只钉第一条（骨自己的那条）。
    expect(errors[0]?.path).toBe('prototypes/card/proto.json → bones[0].id');
    expect(errors[0]?.message).toMatch(/不许含/);
  });
});

describe('对照 · 不该被挡的', () => {
  it('params 里的动词自有键一律放行', () => {
    const clip = demoClip() as { behaviors: Record<string, unknown>[] };
    const first = clip.behaviors[0];
    if (first === undefined) throw new Error('demo clip 没有行为，夹具坏了');
    const mutated = {
      ...clip,
      behaviors: [{ ...first, params: { opacity: [0, 1], easing: 'easeOut', 任意键: true } }],
    };
    const result = validate(ClipSchema, mutated, 'clips/intro.json');
    expect(result.ok, result.ok ? '' : JSON.stringify(result.errors)).toBe(true);
  });

  it('每条错误都是 { path, message }，且 path 指到字段而不是根', () => {
    const errors = errorsOf(ProjectSchema, fixture('project-missing-output.json'), 'project.json');
    for (const issue of errors) {
      expect(typeof issue.path).toBe('string');
      expect(issue.path.length).toBeGreaterThan(0);
      expect(issue.path.endsWith('(root)')).toBe(false);
      expect(issue.message.length).toBeGreaterThan(0);
    }
  });
});
