// B1c · 确定性哈希：绘制调用序列 → 一个可跨机比较的短串（arch-1.7 D10）
//
// 口径变更（change.log #014）：D10 原文写 sha256，实测不采用——
// WebCrypto 的 `crypto.subtle.digest` 是异步的，而 `frameAt(t)` 必须是同步纯函数；
// Node 的 `crypto` 与浏览器的 `crypto.subtle` 又是两套。于是用一个纯 JS 的 FNV-1a 64。
//
// 它比 sha256 弱（无抗碰撞保证），但基线网的用途是"同一份数据两次算出来一样"，
// 不是防篡改。要更强的哈希，等有真正需要时再换，换的时候必须整批重算基线。
import type { Box, DrawCall } from '../contract/types.ts';

/**
 * 规范化序列化：对象的键排序、数字已经是 `round4` 过的。
 *
 * 为什么自己写而不是 `JSON.stringify`：后者依赖插入顺序，而 `{a,b}` 与 `{b,a}`
 * 在两份等价的数据里是完全合法的两种写法——那样 hash 会因为"写法"漂，而不会因为"内容"漂。
 */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
}

/** FNV-1a 64 位，十六进制 16 位。常数取 FNV 规范值，用 BigInt 保证 64 位不丢精度。 */
const OFFSET = 0xcbf29ce484222325n;
const PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

export function hash64(text: string): string {
  let hash = OFFSET;
  // 按 UTF-16 码元走，不走 UTF-8 字节：码元是字符串本身的结构，任何平台同一串码元。
  // （也顺手省掉 `TextEncoder`——它在 `lib: ES2022` 里没有声明，而 runtime 两层都要能跑。）
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    hash ^= BigInt(code & 0xff);
    hash = (hash * PRIME) & MASK;
    hash ^= BigInt(code >>> 8);
    hash = (hash * PRIME) & MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * 一帧的 hash：先序列化每一条调用（原型 / 入口 / 实例 / 入参），再整串哈希。
 *
 * 入参里有 `measure` 与 `draw` 两次调用，所以"盒子算错 1e-4"和"画错地方"都会变 hash；
 * 只看像素是看不出这两件事的区别的（D10 的动机）。
 */
export function callHashOf(calls: readonly DrawCall[]): string {
  return hash64(
    canonical(
      calls.map((call) => ({
        proto: call.proto,
        entry: call.entry,
        id: call.id,
        args: call.args,
      })),
    ),
  );
}

/**
 * 一帧的 hash = **取景 + 调用序列**（B4a 改口径）。
 *
 * 旧口径只哈希调用序列，于是"推镜"在 hash 上是隐形的：同一 t、同一批实例盒，
 * 取景换了 4 个数，`callHash` 一个字符都不变。todo-5 的验收第 2 条（"拖视口 → hash 不同"）
 * 因此永远不成立——它是判"输出会变"的唯一自动手段。
 *
 * 取景放最外层（而不是塞进每个 call 的 args）：一份 clip 在同一刻只有一个取景，
 * 塞进 args 等于把同一个数复制 N 份，多改一处就漂。
 */
export function frameHashOf(cam: Box, calls: readonly DrawCall[]): string {
  return hash64(
    canonical({
      cam,
      calls: calls.map((call) => ({
        proto: call.proto,
        entry: call.entry,
        id: call.id,
        args: call.args,
      })),
    }),
  );
}
