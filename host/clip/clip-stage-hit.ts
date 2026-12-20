// 剪辑画布空白/实例点选命中（纯函数）：字幕 HUD 永远最上层先测，其余按 z 序从最前层往回找。
import type { ClipInstance } from '../../contract/schema/clip-core.ts';
import type { CoreInstanceState } from '../../runtime/core-eval.ts';
import { isSubtitleInstance, isSubtitleText } from '../../runtime/subtitle.ts';
import { subtitleScreenRectOf } from './clip-draw.ts';
import { unprojectPoint } from './clip-scale.ts';
import type { ScreenPoint, View, WorldBox } from './clip-scale.ts';

export interface StageHitGeometry {
  readonly box: WorldBox;
  readonly center: ScreenPoint;
}

export interface StageHitInput {
  readonly point: ScreenPoint;
  readonly states: readonly CoreInstanceState[];
  readonly instanceById: ReadonlyMap<string, ClipInstance>;
  readonly view: View;
  readonly outputView: View;
  readonly outW: number;
  readonly outH: number;
  readonly geometryOf: (instance: ClipInstance) => StageHitGeometry | null;
}

export function hitStageAt(input: StageHitInput): string | null {
  const { point, states, instanceById, view, outputView, outW, outH, geometryOf } = input;
  for (let i = states.length - 1; i >= 0; i -= 1) {
    const state = states[i];
    if (state === undefined) continue;
    const instance = instanceById.get(state.id);
    if (instance === undefined || !isSubtitleText(instance.text)) continue;
    const rect = subtitleScreenRectOf(instance.text!, outputView, outW, outH);
    if (point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h) {
      return state.id;
    }
  }
  for (let i = states.length - 1; i >= 0; i -= 1) {
    const state = states[i];
    if (state === undefined) continue;
    const instance = instanceById.get(state.id);
    if (instance === undefined || isSubtitleInstance(instance)) continue;
    const geo = geometryOf(instance);
    if (geo === null) continue;
    const local = unprojectPoint(point, state.base, geo.center, view);
    if (local.x >= geo.box.x && local.x <= geo.box.x + geo.box.w && local.y >= geo.box.y && local.y <= geo.box.y + geo.box.h) {
      return state.id;
    }
  }
  return null;
}