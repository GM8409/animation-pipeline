// B1a2 · 程序化原型：工程里的 `code.js` → 素材（arch-1.6 H5）
//
// 三件事只做在这里：
//   1. **导出形状**：`{ spec?, draw, measure?, actions? }`，多一个键都不收；
//   2. **能力表全量校验**：重名 / 未知属性组 / 参数不是纯数据 → **加载期就拒**（B11）；
//   3. **源码门禁**：`Date.now` / `Math.random` / `document` / `import` 一处都不许有。
//
// 为什么不读文件：runtime 层不许碰 Node 内置模块（tools/check-layers.mjs）。
// 文件怎么来由外部给一个 `CodeLoader`——dev 是动态 `import()`，产物期内联（H5），
// 两条路喂进同一个校验函数，所以不会出现"dev 版实现"和"产物版实现"两份。
//
// `draw` **不收 `t`**（口径变更，见 change.log #012）：给了 t，素材就能自己随时间变形，
// 而那条通道不对应任何属性组——`writes` 判不到、`measure` 也对不上。
// 随时间变的东西一律走行为（`pose:<骨>` 写 structure、`move` 写 position）。
import type { Box, Material, Raster } from '../../contract/types.ts';
import { ATTR_GROUPS, GENERAL_VERBS } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { recordOf } from '../../contract/schema/params.ts';
import round4 from '../round.ts';
import { DEG } from '../angle.ts';

/** 一份 `code.js` 的默认导出。`spec` 是参数**默认值**，实例覆盖是浅合并（D8）。 */
export interface CodeExport {
  readonly spec?: Readonly<Record<string, unknown>>;
  readonly draw: (raster: Raster, box: Box, spec: Record<string, unknown>) => void;
  readonly measure?: (box: Box, spec: Record<string, unknown>) => Box;
  readonly actions?: readonly CodeAction[];
}

export interface CodeAction {
  readonly name: string;
  readonly writes: readonly string[];
  readonly params?: Readonly<Record<string, unknown>>;
}

/** 外部交给校验函数的一份代码：源码文本（给门禁扫）+ 已求值的模块（给形状校验）。 */
export interface CodeFile {
  readonly source: string;
  readonly module: unknown;
}

/** 按工程相对路径取一份代码。dev 用动态 import；产物期内联后由编译器提供。 */
export type CodeLoader = (file: string, kind: string) => Promise<CodeFile>;

const EXPORT_KEYS = new Set(['spec', 'draw', 'measure', 'actions']);
const ACTION_KEYS = new Set(['name', 'writes', 'params']);

/** 纯数据：只许 null / 布尔 / 有限数 / 字符串 / 数组 / 朴素对象。函数与类实例都不算。 */
function assertPlainData(value: unknown, where: string, seen: Set<object> = new Set()): void {
  if (value === null) return;
  switch (typeof value) {
    case 'boolean':
    case 'string':
      return;
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`${where} 是 ${String(value)}：参数只能是有限数`);
      return;
    case 'object':
      break;
    default:
      throw new Error(`${where} 是 ${typeof value}：参数只能是纯数据（不许函数、symbol、bigint、undefined）`);
  }

  const object = value as object;
  if (seen.has(object)) throw new Error(`${where} 是循环引用：参数只能是树，不许自指`);
  seen.add(object);

  if (Array.isArray(value)) {
    value.forEach((item, index) => assertPlainData(item, `${where}[${index}]`, seen));
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new Error(`${where} 是 ${proto?.constructor?.name ?? '未知'} 实例：参数只能是朴素对象`);
    }
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      assertPlainData(item, `${where}.${key}`, seen);
    }
  }
  seen.delete(object);
}

/**
 * 导出形状 + 能力表校验（H5 / B11）。
 *
 * 三条都不许留到渲染期：一个坏 `actions` 会让整份工程的账本变脏，
 * 而报错点会飘到"某一帧画到一半"。
 */
export function assertCodeExport(module: unknown, kind: string): CodeExport {
  const where = `原型 "${kind}" 的 code.js`;

  if (typeof module !== 'object' || module === null || Array.isArray(module)) {
    throw new Error(`${where} 的默认导出必须是对象 { spec?, draw, measure?, actions? }`);
  }

  const exported = module as Record<string, unknown>;
  const extra = Object.keys(exported).filter((key) => !EXPORT_KEYS.has(key));
  if (extra.length > 0) {
    throw new Error(
      `${where} 多出 ${extra.join(' / ')}：导出只许 spec · draw · measure · actions（H5）。` +
        '多一个键就说明有一份我们不知道的契约，宁可现在报错',
    );
  }

  if (typeof exported.draw !== 'function') {
    throw new Error(`${where} 没有 draw(ctx, box, spec)：这是唯一必须的入口`);
  }
  if (exported.measure !== undefined && typeof exported.measure !== 'function') {
    throw new Error(`${where} 的 measure 不是函数：要么不给（缺省就是给定的盒子），要么给一个函数`);
  }

  if (exported.spec !== undefined) {
    assertPlainData(exported.spec, `${where} 的 spec`);
    if (
      typeof exported.spec !== 'object' ||
      exported.spec === null ||
      Array.isArray(exported.spec)
    ) {
      throw new Error(`${where} 的 spec 必须是朴素对象（参数默认值表）`);
    }
  }

  if (exported.actions !== undefined) {
    if (!Array.isArray(exported.actions)) {
      throw new Error(`${where} 的 actions 必须是数组（能力表）`);
    }
    const names = new Set<string>();
    exported.actions.forEach((action: unknown, index: number) => {
      const at = `${where} 的 actions[${index}]`;
      if (typeof action !== 'object' || action === null || Array.isArray(action)) {
        throw new Error(`${at} 必须是 { name, writes, params? }`);
      }
      const entry = action as Record<string, unknown>;
      const extraKeys = Object.keys(entry).filter((key) => !ACTION_KEYS.has(key));
      if (extraKeys.length > 0) {
        throw new Error(`${at} 多出 ${extraKeys.join(' / ')}：能力表一项只许 name · writes · params`);
      }
      if (typeof entry.name !== 'string' || entry.name.trim() === '') {
        throw new Error(`${at} 缺 name：能力表按名字分派`);
      }
      if ((GENERAL_VERBS as readonly string[]).includes(entry.name)) {
        throw new Error(
          `${at} 叫 "${entry.name}"：这个名字属于通用动词（arch-1.7 D7），由账本分派。` +
            '素材再声明一次，就变成两条路写同一个属性组',
        );
      }
      if (names.has(entry.name)) throw new Error(`${at} 与前面的能力重名："${entry.name}"`);
      names.add(entry.name);

      if (!Array.isArray(entry.writes) || entry.writes.length === 0) {
        throw new Error(`${at} 的 writes 必须是非空数组：能力表就是"我能改哪几组"的声明`);
      }
      for (const group of entry.writes as unknown[]) {
        if (!(ATTR_GROUPS as readonly unknown[]).includes(group)) {
          throw new Error(
            `${at} 的 writes 里有 ${String(group)}：属性组只有 ${ATTR_GROUPS.join(' / ')}（arch-1.7 D7）`,
          );
        }
      }
      if (entry.params !== undefined) assertPlainData(entry.params, `${at} 的 params`);
    });
  }

  return exported as unknown as CodeExport;
}

/**
 * 源码门禁（H5：与 arch-6 ④ 同一张规则表）。
 *
 * 扫的是**去注释后**的源码：注释里写"不用 Math.random"是解释，不是违规。
 * 去注释是启发式的（字符串里出现 `//` 会误伤），够用：这是门禁不是解析器，
 * 误报的代价是让人把代码写清楚，漏报的代价是 `callHash` 在某些 t 上漂。
 */
export function assertCodeSource(source: string, kind: string): void {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const forbidden: [RegExp, string][] = [
    [/\bMath\s*\.\s*random\b/, 'Math.random'],
    [/\bDate\s*\.\s*now\b/, 'Date.now'],
    [/\bnew\s+Date\b/, 'new Date'],
    [/\bperformance\s*\.\s*now\b/, 'performance.now'],
    [/\bdocument\b/, 'document'],
    [/\bwindow\b/, 'window'],
    [/^\s*import\b/m, 'import（code.js 是纯 ESM，不许 import 任何东西）'],
    [/\bimport\s*\(/, '动态 import'],
    [/\brequire\s*\(/, 'require'],
  ];
  for (const [pattern, name] of forbidden) {
    if (pattern.test(stripped)) {
      throw new Error(
        `原型 "${kind}" 的 code.js 用了 ${name}：` +
          '素材只能读入参（box / spec），读时钟与随机就破 D10 的"同 t 同 hash"',
      );
    }
  }
}

/** measure 的输出也要过一遍：`NaN` 宽高会让选中框整块消失，而且不报错。 */
function assertBox(box: unknown, kind: string): Box {
  if (typeof box !== 'object' || box === null) {
    throw new Error(`原型 "${kind}" 的 measure 没返回盒子`);
  }
  const candidate = box as Record<string, unknown>;
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  if (!finite(candidate.x) || !finite(candidate.y) || !finite(candidate.w) || !finite(candidate.h)) {
    throw new Error(`原型 "${kind}" 的 measure 返回了非有限数：${JSON.stringify(candidate)}`);
  }
  const { x, y, w, h } = candidate as { x: number; y: number; w: number; h: number };
  if (w < 0 || h < 0) {
    throw new Error(`原型 "${kind}" 的 measure 返回了负宽高：${w}×${h}（盒子是 w ≥ 0、h ≥ 0）`);
  }
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) };
}

/** 实例参数 = 默认值 ← 实例覆盖（浅合并，D8）。不是深合并：嵌套表要么整表换，要么别放。 */
function mergeSpec(
  defaults: Readonly<Record<string, unknown>>,
  override: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return { ...defaults, ...override };
}

/**
 * 把一份校验过的代码变成素材。
 *
 * `measure` 的入参与返回都是**局部**盒子（原点即实例原点）：和 fig 一样，
 * `at` 由渲染器加。这条不统一过一次，`box` 就会有两个来源——上一轮刚拆掉的那个坑。
 */
export function createCode(proto: Extract<Prototype, { engine: 'code' }>, module: unknown): Material {
  const exported = assertCodeExport(module, proto.kind);
  const defaults = (exported.spec ?? {}) as Readonly<Record<string, unknown>>;

  const actions = (exported.actions ?? []).map((action) => ({
    name: action.name,
    writes: action.writes as Material['actions'][number]['writes'],
    params: recordOf(Object.keys(action.params ?? {})),
  }));

  return {
    kind: proto.kind,
    spec: recordOf(Object.keys(defaults)),
    actions,
    measure(view) {
      const scale = view.scale ?? 1;
      const local = { x: 0, y: 0, w: view.box.w * scale, h: view.box.h * scale };
      const spec = mergeSpec(defaults, view.spec);
      // 缺省就是"给定的盒子"（H5）：`measure(box, spec) { return box }` 不必写。
      const measured = exported.measure === undefined ? local : exported.measure(local, spec);
      return assertBox(measured, proto.kind);
    },
    draw(raster, view) {
      const local = { x: 0, y: 0, w: view.localBox?.w ?? view.box.w, h: view.localBox?.h ?? view.box.h };
      const spec = mergeSpec(defaults, view.spec);
      const rot = view.rot ?? 0;
      raster.save();
      raster.translate(view.at.x, view.at.y);
      if (rot !== 0) raster.rotate(rot * DEG);
      exported.draw(raster, local, spec);
      raster.restore();
    },
  };
}

/**
 * 加载期：取源码 → 扫源码 → 校验导出形状 → 变成素材。
 * 任何一步失败都停在这里（D1）：没有"先跑起来再说"，也不做占位框。
 */
export async function loadCode(
  proto: Extract<Prototype, { engine: 'code' }>,
  load: CodeLoader,
): Promise<Material> {
  let file: CodeFile;
  try {
    file = await load(proto.file, proto.kind);
  } catch (cause) {
    throw new Error(
      `原型 "${proto.kind}" 的 code.js（${proto.file}）加载失败：${(cause as Error).message}`,
    );
  }
  assertCodeSource(file.source, proto.kind);
  return createCode(proto, file.module);
}
