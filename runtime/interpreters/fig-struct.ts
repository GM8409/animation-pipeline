// B8d3 · 骨架的结构变换（从 `fig.ts` 切出来的：那边顶到 427 行，硬线 400）
//
// 三件事只在"改骨架"时发生：换父骨（保世界姿态 + 环检测）、按树序重排、拖末端改 ang/len。
// 与"怎么画"分开读——这里不碰 raster，只算坐标与角度。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { DEG, IDENTITY_FRAME, framesOf } from './fig-frames.ts';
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
  const scope = parentId === null ? null : rest.get(parentId);
  if (parentId !== null && scope === undefined) throw new Error(`骨 "${parentId}" 没有静息帧`);
  // 新父局部偏移 = R(−新父静息世界角) · (世界位置之差)，再除回原型单位。
  // 根骨的父是世界原点，所以 scope 为空时直接取世界坐标。
  const rad = (scope?.ang ?? 0) * DEG;
  const dx = self.x - (scope?.x ?? 0);
  const dy = self.y - (scope?.y ?? 0);
  const x = (Math.cos(rad) * dx + Math.sin(rad) * dy) / unit;
  const y = (-Math.sin(rad) * dx + Math.cos(rad) * dy) / unit;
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
 *  · 子骨跟着动只在**静息空间**里认：子的 `x/y` 是相对本骨的偏移，与姿态无关；
 *    "接在旧末端"就是 `x === 旧长度 && y === 0`（draw 的 `syncConnectedChildren` 同一条判据），
 *    新末端落地就是 `x = 新长度, y = 0`。
 */
/**
 * 删骨（B8d4，draw 的 `deleteBone`）。
 *
 * 抄 draw 的两条，第三条是契约给的现成答案：
 * 1. **有子骨先拒**（原话"这根骨还有子骨，先删子骨"）——留下悬空子骨比拒绝更难查；
 * 2. **绑定依附骨头**：删骨时把挂在它上面的部件解绑（2026-12-12 起绑定只在原型上，
 *    见 `part.bone`；clip 侧只剩 `pose:<骨>` 轨道要清，那是调用方的事）；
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
  const parts = proto.parts.map((part) => (part.bone === boneId ? rebind(proto, part, null) : part));
  return { ...proto, bones: proto.bones.filter((item) => item.id !== boneId), parts };
}

/**
 * 绑 / 解绑一个部件（2026-12-12，draw 的 `shape.binds` 的对象态绑定）：`boneId` 为 null = 解绑。
 *
 * 这条是**素材**的编辑——画素材的人从画实例到出素材，不知道视频剪辑存在；绑定写在
 * `proto.json`，剪辑侧不参与（用户第 4 次强调的职责线，替换 `arch-1.6:53` 的旧口径）。
 *
 * 几何一格不动：draw 的 bind 不改变外观，我们的 box 存在骨局部坐标里，换骨等于换坐标系。
 * 反算方式与 `reparentOf` 同一条——世界位置之差按新骨的静息角转回局部，朝向差额记进
 * `part.rot`（`drawFig` 是"骨帧 → 缩放 → 绕 box 中心自转"，所以转中心也能精确保持）。
 */
export function bindPartOf(
  proto: FigProto,
  partId: string,
  boneId: string | null,
): { proto: FigProto; bone: string } {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) throw new Error(`原型里没有部件 "${partId}"`);
  if (boneId !== null && !proto.bones.some((item) => item.id === boneId)) {
    throw new Error(`原型里没有骨 "${boneId}"`);
  }
  if ((part.bone ?? null) === boneId) return { proto, bone: boneId ?? '' };
  const parts = proto.parts.map((item) => (item.id === partId ? rebind(proto, item, boneId) : item));
  return { proto: { ...proto, parts }, bone: boneId ?? '' };
}

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

/** 换一块几何的参照骨：世界位置与朝向保持，`box` 改写、朝向差额记进 `rot`。 */
function rebind(proto: FigProto, part: Part, boneId: string | null): Part {
  const unit = proto.unit ?? 1;
  const rest = framesOf(proto, undefined);
  const from = part.bone === undefined ? IDENTITY_FRAME : rest.get(part.bone);
  if (from === undefined) throw new Error(`部件 "${part.id}" 挂的骨 "${part.bone}" 不存在`);
  const to = boneId === null ? IDENTITY_FRAME : rest.get(boneId);
  if (to === undefined) throw new Error(`原型里没有骨 "${boneId}"`);

  const { x, y, w, h } = part.box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  // 新 box 中心 = R(旧角−新角)·旧中心 + R(−新角)·(旧原点−新原点)/unit
  const delta = (from.ang - to.ang) * DEG;
  const dx = (from.x - to.x) / unit;
  const dy = (from.y - to.y) / unit;
  const back = -to.ang * DEG;
  const tx = dx * Math.cos(back) - dy * Math.sin(back);
  const ty = dx * Math.sin(back) + dy * Math.cos(back);
  const nx = cx * Math.cos(delta) - cy * Math.sin(delta) + tx;
  const ny = cx * Math.sin(delta) + cy * Math.cos(delta) + ty;
  const rot = round6((part.rot ?? 0) + (from.ang - to.ang));

  const { bone: _dropped, rot: _rot, ...rest0 } = part;
  return {
    ...rest0,
    ...(boneId === null ? {} : { bone: boneId }),
    box: { x: round6(nx - w / 2), y: round6(ny - h / 2), w, h },
    ...(rot === 0 ? {} : { rot }),
  };
}

export function dragTipOf(proto: FigProto, boneId: string, worldAng: number, len: number, pose: Pose): { proto: FigProto; bone: string } {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  if (!Number.isFinite(len) || len < 0) throw new Error(`骨长必须是有限非负数，收到 ${len}`);
  if (!Number.isFinite(worldAng)) throw new Error(`骨角必须是有限数，收到 ${worldAng}`);

  const rest = framesOf(proto, undefined);
  const posed = framesOf(proto, pose);
  const rSelf = rest.get(boneId);
  const pSelf = posed.get(boneId);
  if (rSelf === undefined || pSelf === undefined) throw new Error(`骨 "${boneId}" 没有变换`);

  const restWorld = worldAng - (pSelf.ang - rSelf.ang);
  const parentRest = bone.parent === null ? 0 : (rest.get(bone.parent)?.ang ?? 0);
  const ang = restWorld - parentRest;

  const bones = proto.bones.map((item) => {
    if (item.id === boneId) return { ...item, ang, len };
    // 与改骨长同一条规矩：只有**刚好接在旧末端**的直接子骨跟着走。
    // 局部坐标下这件事与父角无关（x = 旧长度、y = 0），不会因为祖宗转过角就认错。
    if (item.parent === boneId && Math.abs(item.x - bone.len) < 1e-6 && Math.abs(item.y) < 1e-6) {
      return { ...item, x: len, y: 0 };
    }
    return item;
  });
  return { proto: { ...proto, bones }, bone: boneId };
}

