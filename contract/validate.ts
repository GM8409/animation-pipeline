// B0a · zod 错误 → [{ path, message }] 的唯一入口
//
// 全仓只在这里碰 zod 的错误结构（arch-0 A9：一份 schema 出三样，错误形状也只能有一份）。
// 报错要指到字段：'clips/intro.json → behaviors[3].bid'，不是"校验失败"。
import type { ZodType } from 'zod';

export interface Issue {
  /** 带文件前缀的字段路径；没有文件名时就只是字段路径，根节点是 '(root)'。 */
  readonly path: string;
  readonly message: string;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errors: Issue[] };

const ROOT = '(root)';

/** 字符串数组 → 'behaviors[3].bid'；数字段写成 [n]，根节点写成 '(root)'。 */
export function formatPath(segments: readonly PropertyKey[]): string {
  let out = '';
  for (const segment of segments) {
    if (typeof segment === 'number') {
      out += `[${segment}]`;
      continue;
    }
    const key = String(segment);
    out = out === '' ? key : `${out}.${key}`;
  }
  return out === '' ? ROOT : out;
}

/**
 * 校验一份文档。file 只是报错前缀（'clips/intro.json'），不参与解析。
 *
 * 唯一的"整形"是把 zod 的 unrecognized_keys 拆开：zod 把多余键挂在对象本身上、
 * 键名放在 issue.keys 里，那样报错只会说"根对象有多余键"，指不到字段。这里拆成每个键一条。
 */
export function validate<T>(schema: ZodType<T>, doc: unknown, file?: string): ValidationResult<T> {
  const parsed = schema.safeParse(doc);
  if (parsed.success) return { ok: true, data: parsed.data };

  const errors: Issue[] = [];
  const push = (segments: readonly PropertyKey[], message: string): void => {
    const field = formatPath(segments);
    errors.push({ path: file === undefined ? field : `${file} → ${field}`, message });
  };

  for (const issue of parsed.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        push([...issue.path, key], `多余的键 "${key}"：这份文档不接受未声明的键（arch-0 A14.1）`);
      }
      continue;
    }
    push(issue.path, issue.message);
  }
  return { ok: false, errors };
}
