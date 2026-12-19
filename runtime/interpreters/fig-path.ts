// SVG path 的平移工具：仅平移绝对坐标；相对指令不受平移影响。
// 从 `fig-migrate.ts` 拆出，供 shape part-kind 的 bake 处理项复用，避免循环依赖。
import { round6 } from '../round.ts';

export function translatePathD(d: string, dx: number, dy: number): string {
  if ((dx === 0 && dy === 0) || d === '') return d;
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (tokens === null) return d;
  const counts: Record<string, number> = { M: 2, L: 2, T: 2, C: 6, S: 4, Q: 4, A: 7, H: 1, V: 1, Z: 0 };
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  const fmt = (value: number): string => String(round6(value));
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/^[a-zA-Z]$/.test(token)) {
      cmd = token;
      out.push(token);
      i += 1;
      if (cmd === 'Z' || cmd === 'z') continue;
    }
    const upper = cmd.toUpperCase();
    const n = counts[upper];
    if (n === undefined) return d;
    if (n === 0) continue;
    if (i + n > tokens.length) return d;
    const raw = tokens.slice(i, i + n);
    i += n;
    if (cmd !== upper) {
      out.push(...raw);
      continue;
    }
    const nums = raw.map(Number);
    if (nums.some((value) => !Number.isFinite(value))) return d;
    if (upper === 'A') {
      out.push(fmt(nums[0]!), fmt(nums[1]!), fmt(nums[2]!), fmt(nums[3]!), fmt(nums[4]!), fmt(nums[5]! + dx), fmt(nums[6]! + dy));
    } else if (upper === 'H') {
      out.push(fmt(nums[0]! + dx));
    } else if (upper === 'V') {
      out.push(fmt(nums[0]! + dy));
    } else {
      for (let k = 0; k < n; k += 2) out.push(fmt(nums[k]! + dx), fmt(nums[k + 1]! + dy));
    }
  }
  return out.join(' ');
}