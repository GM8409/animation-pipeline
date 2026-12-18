// B6d · 参数表：把 `verbs.ts` 的 schema 变成"字段清单"，坞按它生控件
//
// 为什么不给每个动作手写一套控件：那等于把 schema 抄一遍，加一个参数要改两处，
// 忘掉一处的表现是"面板上没有那个键"——比报错更难发现（见过：`depth` 加了但没人能改）。
// 这里只读一次 `z.toJSONSchema`，控件类型由 JSON Schema 的 `type / enum / prefixItems` 决定。
import { z } from 'zod';
import { IMPLEMENTED_VERBS, PoseParamsSchema } from '../../contract/schema/verbs.ts';
import type { ImplementedVerb } from '../../contract/schema/verbs.ts';

export type FieldKind = 'number' | 'text' | 'enum' | 'pair' | 'either';

export interface ParamField {
  /** 从 params 根到这一格的路径：`['to','x']`、`['opacity']`。 */
  readonly path: readonly string[];
  /** 给人看的名字：`to.x`。 */
  readonly label: string;
  readonly kind: FieldKind;
  /** 这一格当前的值；`either` 且原值是对象时为 null（界面上不改坐标形式）。 */
  readonly value: number | string | null | readonly (number | null)[];
  readonly min?: number;
  readonly max?: number;
  readonly options?: readonly string[];
  /** 这一格没填。空值不代表 0：`appear` 不给 x/y 就是"落在原点"，给 0 是"写在原点"。 */
  readonly blank: boolean;
}

type JsonSchema = Record<string, unknown>;

/** action 的 schema；`pose:<骨>` 走 `PoseParamsSchema`，表外动作返回 null（坞不给控件）。 */
function schemaOf(action: string): z.ZodType | null {
  if (action.startsWith('pose:')) return PoseParamsSchema;
  return IMPLEMENTED_VERBS[action as ImplementedVerb] ?? null;
}

const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** 按路径读一格的值（只支持两级，schema 最深就是 `to.x`）。 */
function readAt(params: unknown, path: readonly string[]): unknown {
  let cursor: unknown = params;
  for (const key of path) {
    if (cursor === null || typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[key];
  }
  return cursor;
}

/** 按路径写一格，返回新的 params（原对象不动）。 */
export function writeAt(params: unknown, path: readonly string[], value: unknown): Record<string, unknown> {
  const base = (params !== null && typeof params === 'object' ? params : {}) as Record<string, unknown>;
  if (path.length === 1) return { ...base, [path[0] as string]: value };
  const head = path[0] as string;
  const child = writeAt(base[head], path.slice(1), value);
  return { ...base, [head]: child };
}

/** 按路径删一格（清空一个可选参数 = 把它从 params 里删掉，不是写 null）。 */
export function eraseAt(params: unknown, path: readonly string[]): Record<string, unknown> {
  const base = (params !== null && typeof params === 'object' ? params : {}) as Record<string, unknown>;
  const next = { ...base };
  const head = path[0] as string;
  if (path.length === 1) {
    delete next[head];
    return next;
  }
  const child = eraseAt(next[head], path.slice(1));
  if (Object.keys(child).length === 0) delete next[head];
  else next[head] = child;
  return next;
}

function fieldOf(path: readonly string[], label: string, spec: JsonSchema, params: unknown): ParamField | null {
  const value = readAt(params, path);
  const blank = value === undefined;
  if (Array.isArray(spec.enum)) {
    return { path, label, kind: 'enum', value: typeof value === 'string' ? value : null, options: spec.enum.map(String), blank };
  }
  if (spec.type === 'number') {
    return { path, label, kind: 'number', value: num(value) ?? null, min: num(spec.minimum), max: num(spec.maximum), blank };
  }
  if (Array.isArray(spec.anyOf)) {
    // 联合（`point.target`: 字符串 | 坐标）：只给字符串那一侧；坐标形式保留原值、界面上不改。
    return { path, label, kind: 'either', value: typeof value === 'string' ? value : null, blank };
  }
  return { path, label, kind: 'text', value: typeof value === 'string' ? value : null, blank };
}

/**
 * 生成一个动作的可编辑字段清单。
 *
 * 规则的边界：对象只展开一层（`to.x`），元组按 `prefixItems` 一格一个；
 * 动作不在 `IMPLEMENTED_VERBS` 里（素材自定义能力）返回空数组——坞上写着"这个动作没有参数面板"，
 * 而不是假装能改。
 */
export function paramFields(action: string, params: unknown): ParamField[] {
  const schema = schemaOf(action);
  if (schema === null) return [];
  const json = z.toJSONSchema(schema, { io: 'input' }) as JsonSchema;
  const properties = (json.properties ?? {}) as Record<string, JsonSchema>;
  const out: ParamField[] = [];

  for (const [key, spec] of Object.entries(properties)) {
    // 存在块：渐入/渐出由 InstancePanel 的专用过渡控件编辑；旧 opacity 已迁移进 enter，不再露在面板上。
    if (action === 'appear' && (key === 'opacity' || key === 'enter' || key === 'exit')) continue;
    if (spec.type === 'object') {
      const nested = (spec.properties ?? {}) as Record<string, JsonSchema>;
      for (const [child, childSpec] of Object.entries(nested)) {
        const field = fieldOf([key, child], `${key}.${child}`, childSpec, params);
        if (field !== null) out.push(field);
      }
      continue;
    }
    if (spec.type === 'array' && Array.isArray(spec.prefixItems)) {
      // 定长数字对（`opacity: [from, to]`）：一个字段两个输入，写的时候一起写。
      // 拆成两格会让人改半对——只给 `[0]` 的数组 schema 直接拒，报错还指不到人改的那一下。
      const items = spec.prefixItems as JsonSchema[];
      const raw = readAt(params, [key]);
      const values = Array.isArray(raw) ? raw.map((cell) => num(cell) ?? null) : [];
      out.push({
        path: [key],
        label: key,
        kind: 'pair',
        value: items.map((_, i) => values[i] ?? null),
        min: num(items[0]?.minimum),
        max: num(items[0]?.maximum),
        blank: raw === undefined,
      });
      continue;
    }
    const field = fieldOf([key], key, spec, params);
    if (field !== null) out.push(field);
  }
  return out;
}
