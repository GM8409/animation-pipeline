// 骨架侧的按下路由：关节优先、骨段其次、空白平移；姿态态起手拖姿 / 结构态起手拖骨。
//
// 从 `paint-canvas-down.ts` 拆出来只为压 400 行硬线：那边管"先判断落到谁身上"（归点 →
// 绑定 → 非骨架 → 骨架），这里只回答"落到骨架上之后怎么办"。
import type { CanvasDownOptions } from './paint-canvas-down.ts';
import { angleAt, hitBone } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';

export function downBones(options: CanvasDownOptions): void {
  const { event, point, cam, proto, poseMode, boneEdit, sticks, panRef, dragRef, poseDragRef, ikRef, ikOnRef, poseRef } = options;
  const joint = hitBoneJoint(sticks, point, 10 / cam.scale);
  if (event.button === 1) {
    panRef.current = { x: event.clientX, y: event.clientY };
    options.capture();
    return;
  }
  if (joint === null) {
    const seg = hitBone(sticks, point, 7 / cam.scale);
    if (seg !== null) {
      options.onPick(seg, event.shiftKey);
      return;
    }
    panRef.current = { x: event.clientX, y: event.clientY };
    options.capture();
    return;
  }
  if (event.shiftKey) {
    options.onPick(joint.id, true);
    return;
  }
  options.onPick(joint.id);
  if (poseMode) {
    let target = joint.id;
    if (joint.which === 'origin') {
      const owner = proto.bones.find((item) => item.id === joint.id);
      if (owner?.parent === null || owner?.parent === undefined) return;
      target = owner.parent;
    }
    const stick = sticks.find((item) => item.id === target);
    if (stick === undefined) return;
    const origin = { x: stick.x1, y: stick.y1 };
    const chain = ikRef.current;
    const tail = chain === null ? undefined : chain[chain.length - 1];
    const ikDrag = joint.which === 'end' && ikOnRef.current && tail === target;
    // 姿态拖拽按下：先把当前表记成一步撤销（一次拖拽只压一次，M0-02）
    options.onPoseBegin?.();
    poseDragRef.current = { bone: target, joint: origin, a0: angleAt(origin, point), p0: poseRef.current[target] ?? 0, ik: ikDrag };
    options.capture();
    return;
  }
  if (!boneEdit) return;
  const stick = sticks.find((item) => item.id === joint.id);
  if (stick === undefined) return;
  dragRef.current = { bone: joint.id, joint: { x: stick.x1, y: stick.y1 }, which: joint.which };
  options.capture();
}
