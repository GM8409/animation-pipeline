// B0a · 原型登记表的一致性（加载期，不在 schema 里）
//
// 这是两件事，必须分开写（arch-2 E13 第 4 条）：
//   1. schema 管"这份 proto.json 自身合不合法"；
//   2. 这里管"登记表与磁盘目录对不对得上"——它需要磁盘事实，所以不是 schema 的活。
// contract 是纯的（A9：只许 import zod），所以本函数不读 fs：磁盘那一侧由 writer 扫好、
// 以相对路径列表传进来。writer 扫、contract 判，谁错都指得出来。
import type { Issue } from './validate.ts';

/**
 * @param declared project.prototypes 里的相对路径（顺序即面板顺序）
 * @param found    磁盘 prototypes/ 下真实存在的 proto.json 相对路径
 * @returns 未登记（文件在、表里没有）与登记但不存在（表里有、文件不在），两者都是错误，不是警告
 */
export function checkPrototypeRegistry(
  declared: readonly string[],
  found: readonly string[],
): Issue[] {
  const declaredSet = new Set(declared);
  const foundSet = new Set(found);
  const issues: Issue[] = [];

  for (const path of declared) {
    if (!foundSet.has(path)) {
      issues.push({
        path,
        message: '登记但不存在：project.prototypes 里有它，磁盘上没有这个文件（删了原型没删登记，或路径写错）',
      });
    }
  }
  for (const path of found) {
    if (!declaredSet.has(path)) {
      issues.push({
        path,
        message: '磁盘上有这个原型，但没有登记在 project.prototypes：不做自动注册，请显式登记或删除目录',
      });
    }
  }
  return issues;
}
