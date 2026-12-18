// 剪辑区「添加」面板 / 框选摆放的纯几何：从片段已导入素材抽原型、按目标框算 appear 的 x/y/scale。
//
// 两种添加共用同一套算法：给一个目标世界矩形 target，保持素材比例（contain）
// 缩放到 bbox 完整放进目标框、bbox 中心对齐目标框中心；区别只是 target 从哪来：
// 普通添加 = 当前摄像机画幅（留一点边距），框选添加 = 画布上拖出的虚线框。
import type { Box } from '../../../contract/types.ts';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { protoBox } from '../../app/proto-box.ts';

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

export interface ClipPlacement {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
}

/** 片段里已导入的素材原型名：扫 appear 块的 proto，去重并保持首次出现顺序。 */
export function clipProtoKinds(clip: Clip | null): string[] {
  if (clip === null) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const behavior of clip.behaviors) {
    if (behavior.action !== 'appear') continue;
    const proto = (behavior.params as { readonly proto?: unknown }).proto;
    if (typeof proto !== 'string' || proto.length === 0 || seen.has(proto)) continue;
    seen.add(proto);
    out.push(proto);
  }
  return out;
}

/**
 * 让原型的静息 bbox 按比例居中放进 target（contain），返回 appear 需要的实例原点与缩放。
 *
 * `marginRatio` 是每边相对目标框宽/高的留白比例：默认画幅四周留一点边，框选拖动时按框本身贴边。
 * code 引擎量不出 bbox：不缩放，原点放到目标中心。
 */
export function placementFor(proto: Prototype, target: Box, marginRatio = 0): ClipPlacement {
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  const box = protoBox(proto);
  if (box === null || box.w <= 0 || box.h <= 0) {
    return { x: round4(cx), y: round4(cy) };
  }
  const usableW = Math.max(1, target.w * Math.max(0.01, 1 - marginRatio * 2));
  const usableH = Math.max(1, target.h * Math.max(0.01, 1 - marginRatio * 2));
  const scale = Math.max(0.0001, Math.min(usableW / box.w, usableH / box.h));
  const bcx = box.x + box.w / 2;
  const bcy = box.y + box.h / 2;
  return {
    x: round4(cx - bcx * scale),
    y: round4(cy - bcy * scale),
    scale: round4(scale),
  };
}