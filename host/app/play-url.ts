// "放映"入口：把当前工程在本机 play 页打开（新标签，剪辑状态不丢）。
//
// 为什么需要它：play 页的 writer 默认端口与剪辑页不同（5174 vs 5180），手拼 URL 是错的；
// 而"剪完看一眼成片"是剪辑流程 unavoidable 的最后一步——没有入口的话人得自己去猜地址。
import { sceneStore } from '../scene-store.ts';
import { targetOf } from '../open-project.ts';

/** 放映页的完整地址；没打开工程时返回 null（按钮该禁用）。 */
export function playUrl(): string | null {
  const { root } = sceneStore.get();
  if (root === null || root === '') return null;
  const params = new URLSearchParams({ root });
  // writer 与剪辑页同一个：play 页只读 `/scene`，但读不到就是白屏（默认端口不一定活着）。
  const target = targetOf(root);
  if (target !== null) params.set('writer', target.base);
  return `../play/index.html?${params.toString()}`;
}