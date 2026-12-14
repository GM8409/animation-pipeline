// 写盘成功之后，把后端校验过的那份 clip 换进 store（三个编辑入口共用）。
//
// 为什么单独一处：`useEditClip` 里三个回调（改 / 加 / 复位姿态）的尾段一模一样，
// 抄三遍的结果是"某一天只改了其中一份的 hash 写法"——而 hash 写错就是下一次编辑必然 409。
// 只认 `written.clip` 与 `written.hash`：别拿本地 patch 的结果来顶（后端可能归一过）。
import type { Clip } from '../../../contract/schema/clip.ts';
import { sceneStore } from '../../scene-store.ts';

export function landClip(file: string, clip: Clip, hash: string): void {
  sceneStore.set((prev) => {
    if (prev.scene === null) return prev;
    const clips = prev.scene.clips.map((item) => (item.id === clip.id ? clip : item));
    return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: hash } };
  });
}
