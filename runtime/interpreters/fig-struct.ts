// B8d3 · 骨架的结构变换（从 `fig.ts` 切出来的：那边顶到 427 行，硬线 400）
//
// 三件事只在"改骨架"时发生：换父骨（保世界姿态 + 环检测）、按树序重排、拖末端改 ang/len。
// 与"怎么画"分开读——这里不碰 raster，只算坐标与角度。
import type { Bone, FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';

/**
 * 换父骨（B8d1）：改 `parent`，**保住世界姿态**——骨自己与它的末端在世界里一格都不动。
 *
 * 抄 draw 的 `_reparent`：换父不是"把骨挪过去"，是"换一个参照系记账"。
 * 代价是重写这根骨的 `x/y/ang`（其余骨一个数都不动），再按树序重排数组——
 * schema 要求"父在子前"，挂到更晚出现的骨上时必须重排，否则整份 proto 过不了 `assertFig`。
 */
export function reparentOf(proto: FigProto, boneId: string, parentId: string | null): { proto: FigProto; bone: string } {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  if (parentId !== null && !proto.bones.some((item) => item.id === parentId)) {
    throw new Error(`原型里没有骨 "${parentId}"`);
  }
  // 环检测：从新父往上走，撞到自己就是"把自己的祖先挂到自己下面"（draw 的 `test_reparent_rejects_cycles`）。
  for (let cur = parentId; cur !== null; cur = proto.bones.find((item) => item.id === cur)?.parent ?? null) {
    if (cur === boneId) throw new Error(`不能把 "${boneId}" 挂到自己的后代 "${parentId}" 下：会成环`);
  }

  const unit = proto.unit ?? 1;
  const rest = framesOf(proto, undefined);
  const self = rest.get(boneId);
  if (self === undefined) throw new Error(`骨 "${boneId}" 没有静息帧`);
  const scope = parentId === null ? null : (rest.get(parentId) ?? null);
  // 静息帧的 x/y 已乘 unit，rx/ry 是原型单位：逆旋转摊回新父的局部坐标，单位再除回去。
  const rad = (scope?.ang ?? 0) * DEG;
  const dx = self.x - (scope?.x ?? 0);
  const dy = self.y - (scope?.y ?? 0);
  const x = (scope?.rx ?? 0) + (Math.cos(rad) * dx + Math.sin(rad) * dy) / unit;
  const y = (scope?.ry ?? 0) + (-Math.sin(rad) * dx + Math.cos(rad) * dy) / unit;
  // 角度是相对父的：世界角减去新父的静息世界角，仍是"这根骨相对父歪多少"。
  const ang = self.ang - (scope?.ang ?? 0);

  const moved = proto.bones.map((item) => (item.id === boneId ? { ...item, parent: parentId, x, y, ang } : item));
  return { proto: { ...proto, bones: inTreeOrder(moved) }, bone: boneId };
}

/**
 * 按树序重排（根按原数组顺序、子就近跟父）。
 *
 * 环在 `reparentOf` 里已经拦掉；这里假设输入是一棵树，只负责把"父先于子"这条
 * `assertFig` 的硬要求重新摆正，不改任何数值。
 */
export function inTreeOrder(bones: FigProto['bones']): FigProto['bones'] {
  const children = new Map<string, FigProto['bones'][number][]>();
  const roots: FigProto['bones'][number][] = [];
  for (const bone of bones) {
    if (bone.parent === null) {
      roots.push(bone);
      continue;
    }
    const list = children.get(bone.parent) ?? [];
    list.push(bone);
    children.set(bone.parent, list);
  }
  const out: FigProto['bones'][number][] = [];
  const walk = (bone: FigProto['bones'][number]): void => {
    out.push(bone);
    for (const child of children.get(bone.id) ?? []) walk(child);
  };
  for (const root of roots) walk(root);
  return out;
}

/**
 * 拖末端（B8d3）：一次拖动同时改 `ang` 与 `len`，**接在旧末端上的子骨跟到新末端**。
 *
 * 两个换算很容易写错，所以写在这里说清：
 *  · 指针给的是"画布上看到的世界角"，而结构存的是**静息**相对角 → 先减掉这条骨链上的姿态增量
 *    （`framesOf(pose).ang - framesOf(undefined).ang` 正是它），再减父的静息世界角。
 *  · 子骨跟着动只在**静息空间**里算：子的 `x/y` 是绝对静息坐标，与姿态无关。
 */
/**
 * 删骨（B8d4，draw 的 `deleteBone`）。
 *
 * 抄 draw 的两条，第三条是契约给的现成答案：
 * 1. **有子骨先拒**（原话"这根骨还有子骨，先删子骨"）——留下悬空子骨比拒绝更难查；
 * 2. **绑定依附骨头**：删骨时把指着它的绑定摘掉（我们这份绑定在 clip 的 `binds` 上，
 *    见 `patch-bind.dropBoneRefs`；这里只管原型里的部件）；
 * 3. **部件解绑成无骨**，几何精确保持：`part.bone` 本来就允许为空（"空 = 按实例局部坐标画"，
 *    `frameOfPart` 返回 `IDENTITY_FRAME`），所以把 `box` 从骨静息局部换算到实例局部、
 *    朝向存进 `part.rot` 即可——解绑后**不再跟任何骨动**，与 draw 的 `unbind` 同义。
 *    （B8d4 第一版写的是"改挂父骨"，那是错的：父骨一转部件还会跟着转，等于没解绑。）
 */
export function deleteBoneOf(proto: FigProto, boneId: string): FigProto {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  const kids = proto.bones.filter((item) => item.parent === boneId);
  if (kids.length > 0) throw new Error(`骨 "${boneId}" 还有子骨（${kids.map((k) => k.id).join('、')}），先删子骨`);
  const parts = proto.parts.map((part) => (part.bone === boneId ? unbone(proto, bone, part) : part));
  return { ...proto, bones: proto.bones.filter((item) => item.id !== boneId), parts };
}

/** 把 `part` 从 `bone` 静息局部搬到**实例局部**（无骨），中心与朝向都不动、尺寸不变。 */
function unbone(proto: FigProto, bone: Bone, part: Part): Part {
  const unit = proto.unit ?? 1;
  const frame = framesOf(proto, undefined).get(bone.id);
  if (frame === undefined) throw new Error(`骨 "${bone.id}" 没有静息帧`);
  const cx = part.box.x + part.box.w / 2;
  const cy = part.box.y + part.box.h / 2;
  // 骨局部 → 实例局部：绕骨原点转、加骨原点，再除 unit（frame 是世界尺度，box 是原型单位）
  const rad = frame.ang * DEG;
  const x = (frame.x + (cx * Math.cos(rad) - cy * Math.sin(rad)) * unit) / unit;
  const y = (frame.y + (cx * Math.sin(rad) + cy * Math.cos(rad)) * unit) / unit;
  const rot = Math.round(((part.rot ?? 0) + frame.ang) * 1e6) / 1e6;
  const { bone: _dropped, ...rest } = part;
  return {
    ...rest,
    box: { ...part.box, x: x - part.box.w / 2, y: y - part.box.h / 2 },
    ...(rot === 0 ? {} : { rot }),
  };
}

export function dragTipOf(proto: FigProto, boneId: string, worldAng: number, len: number, pose: Pose): { proto: FigProto; bone: string } {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  if (!Number.isFinite(len) || len < 0) throw new Error(`骨长必须是有限非负数，收到 ${len}`);
  if (!Number.isFinite(worldAng)) throw new Error(`骨角必须是有限数，收到 ${worldAng}`);

  const unit = proto.unit ?? 1;
  const rest = framesOf(proto, undefined);
  const posed = framesOf(proto, pose);
  const rSelf = rest.get(boneId);
  const pSelf = posed.get(boneId);
  if (rSelf === undefined || pSelf === undefined) throw new Error(`骨 "${boneId}" 没有变换`);

  const restWorld = worldAng - (pSelf.ang - rSelf.ang);
  const parentRest = bone.parent === null ? 0 : (rest.get(bone.parent)?.ang ?? 0);
  const ang = restWorld - parentRest;

  // 子骨判据与落点都在**世界**里算：`bone.x/y` 是绝对静息坐标，但父的角一变，
  // 同样一串数字指向的世界位置就变了——"接在末端"这件事只能按世界位置认（B8d3 第一版就红在这）。
  const cos = Math.cos(restWorld * DEG);
  const sin = Math.sin(restWorld * DEG);
  const tipWorld = (length: number, degrees: number): [number, number] => [
    rSelf.rx + length * Math.cos(degrees * DEG),
    rSelf.ry + length * Math.sin(degrees * DEG),
  ];
  const worldOf = (lx: number, ly: number): [number, number] => {
    const dx = lx - rSelf.rx;
    const dy = ly - rSelf.ry;
    const a = rSelf.ang * DEG;
    return [rSelf.rx + dx * Math.cos(a) - dy * Math.sin(a), rSelf.ry + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const [oldX, oldY] = tipWorld(bone.len, rSelf.ang);
  const [newX, newY] = tipWorld(len, restWorld);
  /** 新末端的世界位置 → 新父角下的绝对坐标（`worldOf` 的逆变换）。 */
  const local = (wx: number, wy: number): [number, number] => {
    const dx = wx - rSelf.rx;
    const dy = wy - rSelf.ry;
    return [rSelf.rx + dx * cos + dy * sin, rSelf.ry + -dx * sin + dy * cos];
  };
  const [localX, localY] = local(newX, newY);

  const bones = proto.bones.map((item) => {
    if (item.id === boneId) return { ...item, ang, len };
    // 与改骨长同一条规矩：只有**刚好接在旧末端**的直接子骨跟着走。
    if (item.parent === boneId) {
      const [wx, wy] = worldOf(item.x, item.y);
      if (Math.abs(wx - oldX) < 1e-6 && Math.abs(wy - oldY) < 1e-6) {
        return { ...item, x: localX, y: localY };
      }
    }
    return item;
  });
  return { proto: { ...proto, bones }, bone: boneId };
}

