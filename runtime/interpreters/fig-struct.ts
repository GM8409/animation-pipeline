// B8d3 · 骨架的结构变换（从 `fig.ts` 切出来的：那边顶到 427 行，硬线 400）
//
// 三件事只在"改骨架"时发生：换父骨（保世界姿态 + 环检测）、按树序重排、拖末端改 ang/len。
// 与"怎么画"分开读——这里不碰 raster，只算坐标与角度。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import round4 from '../round.ts';
import { DEG, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';
import { appendBindsOf, boundBoneIdsOf, withoutBonesOf } from './fig-chain.ts';
import { CONNECTED_EPS, defaultRootLenOf } from './fig-child.ts';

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
function inTreeOrder(bones: FigProto['bones']): FigProto['bones'] {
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
 * 2. **绑定依附骨头**：删骨时把挂在它上面的部件关系摘掉（2026-12-12 起绑定只在原型上，
 *    见 `part.bone`；clip 侧只剩 `pose:<骨>` 轨道要清，那是调用方的事）；
 * 3. **几何一个数都不动**：2026-12-18 脱钩后几何始终存静息原型空间，删骨 / 解绑只摘
 *    `bone / binds / wts`；多骨部件删掉其中一根时保留其余关系。
 */
export function deleteBoneOf(proto: FigProto, boneId: string): FigProto {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  const kids = proto.bones.filter((item) => item.parent === boneId);
  if (kids.length > 0) throw new Error(`骨 "${boneId}" 还有子骨（${kids.map((k) => k.id).join('、')}），先删子骨`);
  const drop = new Set([boneId]);
  const parts = proto.parts.map((part) => (boundBoneIdsOf(part).includes(boneId) ? withoutBonesOf(part, drop) : part));
  return { ...proto, bones: proto.bones.filter((item) => item.id !== boneId), parts };
}

/**
 * 绑 / 解绑一个部件（draw 的 `shape.binds` 的对象态绑定）：`boneId` 为 null = 整件解绑。
 *
 * 这条是**素材**的编辑——绑定写在 `proto.json`，剪辑侧不参与。
 * 2026-12-18 脱钩后绑定**只写关系**：几何 / `rot` / `pivot` 一个数都不动，姿态变形全在渲染期算。
 *
 * **多骨绑定（2026-12-13 口径，2026-12-17 修正单骨实现）**：
 *   · 未绑过 → 首次绑定：只写 `bone`，显式点集补 `binds:[骨]` 与全刚体权重基线；
 *   · 已绑过 → **追加关系**：同一条骨链（互为祖先/后代）就把新骨加进 `binds`，
 *     主骨 `part.bone` 不换、几何不动、已有 `wts` 一个数都不动；
 *   · 分属两支的兄弟子骨 → `appendBindsOf` 直接抛「不在同一条骨链上」，原 proto 不动。
 * `boneId` 为 null 才整件清掉 `bone / binds / wts`（几何留在原地）。
 */
export function bindPartOf(proto: FigProto, partId: string, boneId: string | null): { proto: FigProto; bone: string } {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) throw new Error(`原型里没有部件 "${partId}"`);
  if (boneId !== null && !proto.bones.some((item) => item.id === boneId)) {
    throw new Error(`原型里没有骨 "${boneId}"`);
  }
  const existing = boundBoneIdsOf(part);
  if (boneId === null) {
    if (existing.length === 0) return { proto, bone: '' };
    const cleared = withoutBonesOf(part, new Set(existing));
    return { proto: { ...proto, parts: proto.parts.map((item) => (item.id === partId ? cleared : item)) }, bone: '' };
  }
  if (existing.includes(boneId)) return { proto, bone: boneId };
  if (existing.length > 0) {
    // 已绑过：追加同链骨，保留主骨与几何；跨分支由 `appendBindsOf` 整批拒绝。
    return { proto: appendBindsOf(proto, partId, [boneId]), bone: boneId };
  }
  // 首次绑定：只写关系，几何留在静息原型空间；显式点集补全刚体基线。
  let bound: Part = { ...part, bone: boneId };
  if (part.paint.type === 'shape' && part.paint.path === undefined && part.paint.points !== undefined) {
    bound = {
      ...bound,
      binds: [boneId],
      wts: part.paint.points.map(() => [{ bone: boneId, w: 1 }]),
    };
  }
  return { proto: { ...proto, parts: proto.parts.map((item) => (item.id === partId ? bound : item)) }, bone: boneId };
}

/** 新骨 id：`bone<N>`，跳过已占用的（不复用已删 id：旧姿态块会跟错骨，与 `fig.ts` 同一条）。 */
function nextBoneId(proto: FigProto): string {
  const taken = new Set(proto.bones.map((item) => item.id));
  for (let n = proto.bones.length + 1; ; n += 1) {
    const id = `bone${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * 加一根**根骨**（F6，draw 的 `#skAddRoot` / `addRootBone`）。
 *
 * 为什么要它：`bones: []` 是 B8a 特意放开的合法态（`test_empty_rig_stays_empty_until_explicit_root_creation`），
 * 但那条 draw 测试的语义是"空骨架保持空，**直到显式创建根骨**"——只放开不补入口，
 * 删光骨之后这份素材就永远没有骨（只能手改 JSON）。
 *
 * 数值抄 draw：`ang` 默认 90（画出来是竖直的一根）、长度取默认值；多根根骨错开一点，
 * 免得叠在同一个点上分不清谁是谁（draw 是 `n%4` 网格错位，这里给的是固定间距）。
 */
export function addRootOf(proto: FigProto, at?: { readonly x: number; readonly y: number }): { proto: FigProto; bone: string } {
  const n = proto.bones.length;
  const x = at?.x ?? (n % 4) * 24;
  const y = at?.y ?? Math.floor(n / 4) * 24;
  const born = { id: nextBoneId(proto), parent: null, x, y, ang: 90, len: defaultRootLenOf(proto) };
  return { proto: { ...proto, bones: inTreeOrder([...proto.bones, born]) }, bone: born.id };
}

/**
 * 一次建一整条骨链（draw `rig/bone.js:291-317` 的 `createBoneChain`）。
 *
 * 为什么不是 UI 连续调 `add`：`add` 只会在父骨末端长一节、角度为 0，折点方向与
 * 逐段长度都无处可放；而且一次链要作为**一个原子编辑**落盘，不能写一半。
 * 规则照 draw：点数 <2 或任一段 <0.02 直接拒绝；首段成为根骨（起点 x/y + 世界角），
 * 后续每段是父骨的子骨（`x = 父长, y = 0`，`ang` 存相对父骨的世界角差）。
 */
export function addChainOf(
  proto: FigProto,
  points: readonly (readonly [number, number])[],
): { proto: FigProto; bone: string } {
  if (points.length < 2) throw new Error('骨链至少要有两个点');
  const bones = [...proto.bones];
  let parent: string | null = null;
  let first = '';
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = round4(Math.hypot(b[0] - a[0], b[1] - a[1]));
    if (!(len >= 0.02)) throw new Error('骨链相邻两点距离太近（< 0.02）');
    const worldAng = round4((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
    const id = nextBoneId({ ...proto, bones });
    const born: FigProto['bones'][number] =
      parent === null
        ? { id, parent: null, x: round4(a[0]), y: round4(a[1]), ang: worldAng, len }
        : {
            id,
            parent,
            x: bones.find((bone) => bone.id === parent)!.len,
            y: 0,
            ang: round4(normDeg(worldAng - framesOf({ ...proto, bones }, undefined).get(parent)!.ang)),
            len,
          };
    bones.push(born);
    if (parent === null) first = id;
    parent = id;
  }
  return { proto: { ...proto, bones: inTreeOrder(bones) }, bone: first };
}

/** 相对角归一到 [-180, 180)；只为了不让 180 与 -180 因加法顺序变成两个数。 */
function normDeg(deg: number): number {
  const out = (((deg + 180) % 360) + 360) % 360 - 180;
  return out === -180 ? 180 : out;
}

/**
 * 改骨的静息角 / 名字（F7，draw 的 `#skAng` 与 `boneNameInp`）。
 *
 * `ang` 是**静息角**（相对父骨），不是姿态增量——坞里的 `deg` 读的是 `pose:<骨>`，两个概念。
 * 改静息角会带着整条子链一起转（子骨存的是相对偏移），这是想要的结构编辑；
 * 名字只写 `name`，`id` 永不变（`pose:<骨>` / `part.bone` 都按 id 引用）。
 */
export function setAttrsOf(
  proto: FigProto,
  boneId: string,
  attrs: { readonly ang?: number; readonly name?: string | null; readonly wtR?: number },
): { proto: FigProto; bone: string } {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  if (attrs.ang !== undefined && !Number.isFinite(attrs.ang)) {
    throw new Error(`骨角必须是有限数，收到 ${String(attrs.ang)}`);
  }
  if (attrs.wtR !== undefined && (!Number.isFinite(attrs.wtR) || attrs.wtR < 0)) {
    throw new Error(`范围归点半径必须是有限非负数，收到 ${String(attrs.wtR)}`);
  }
  const next: typeof bone = {
    ...bone,
    ...(attrs.ang === undefined ? {} : { ang: attrs.ang }),
    ...(attrs.wtR === undefined ? {} : { wtR: attrs.wtR }),
  };
  if (attrs.name !== undefined) {
    const trimmed = (attrs.name ?? '').trim().slice(0, 24);
    if (trimmed === '') delete next.name;
    else next.name = trimmed;
  }
  const bones = proto.bones.map((item) => (item.id === boneId ? next : item));
  return { proto: { ...proto, bones }, bone: boneId };
}

/**
 * 一批骨挂到同一根父骨下（F7，draw 的 `reparentChildren`）：逐根走 `reparentOf`，
 * 每根都保自己（和它的子链）的世界姿态；任何一根被拒（成环 / 不存在）整批不落，
 * 不留"改了一半"。
 */
export function reparentAllOf(
  proto: FigProto,
  ids: readonly string[],
  parentId: string | null,
): { proto: FigProto; bone: string } {
  if (ids.length === 0) throw new Error('没有选中的骨：批量换父至少要一根');
  if (parentId !== null && ids.includes(parentId)) throw new Error(`父骨 "${parentId}" 也在选中的骨里：会成环`);
  let out = proto;
  for (const id of ids) out = reparentOf(out, id, parentId).proto;
  return { proto: out, bone: ids[0] ?? '' };
}

/** 拖骨末端的纯骨结构结果：改本骨 ang/len，并把刚好接在旧末端的直接子骨挪到新末端。 */
function tipBonesOf(
  proto: FigProto,
  boneId: string,
  worldAng: number,
  len: number,
  pose: Pose,
): FigProto['bones'] {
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

  return proto.bones.map((item) => {
    if (item.id === boneId) return { ...item, ang, len };
    // 与改骨长同一条规矩（draw `syncConnectedChildren`：容差 5e-4、回写 round4）：
    // 只有**刚好接在旧末端**的直接子骨跟着走。局部坐标下这件事与父角无关
    // （x ≈ 旧长度、y ≈ 0），不会因为祖宗转过角就认错。
    if (item.parent === boneId && Math.abs(item.x - bone.len) < CONNECTED_EPS && Math.abs(item.y) < CONNECTED_EPS) {
      return { ...item, x: round4(len), y: 0 };
    }
    return item;
  });
}

export function dragTipOf(proto: FigProto, boneId: string, worldAng: number, len: number, pose: Pose): { proto: FigProto; bone: string } {
  const bones = tipBonesOf(proto, boneId, worldAng, len, pose);
  // 几何存静息世界：装配态改静息骨只动骨架，绑定件不再需要换算局部坐标。
  return { proto: { ...proto, bones }, bone: boneId };
}

/**
 * 拖骨起点（draw 的 `dragBoneOrigin`，编辑·骨）：
 * - 根骨：直接改根骨静息位置；
 * - 子骨：把**父骨末端**拖到指针处（改父骨 ang/len），本骨起点贴回父骨新末端（`x = p.len, y = 0`）。
 * 同样只动骨架，已绑定实例世界几何不动。
 */
export function dragOriginOf(
  proto: FigProto,
  boneId: string,
  worldX: number,
  worldY: number,
): { proto: FigProto; bone: string } {
  const bone = proto.bones.find((item) => item.id === boneId);
  if (bone === undefined) throw new Error(`原型里没有骨 "${boneId}"`);
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    throw new Error(`骨起点坐标必须是有限数，收到 (${String(worldX)}, ${String(worldY)})`);
  }
  const unit = proto.unit ?? 1;
  if (bone.parent === null) {
    const bones = proto.bones.map((item) =>
      item.id === boneId ? { ...item, x: round4(worldX / unit), y: round4(worldY / unit) } : item,
    );
    return { proto: { ...proto, bones }, bone: boneId };
  }
  const parent = proto.bones.find((item) => item.id === bone.parent);
  if (parent === undefined) throw new Error(`骨 "${boneId}" 的父 "${bone.parent}" 不存在`);
  const rest = framesOf(proto, undefined);
  const pf = rest.get(parent.id);
  if (pf === undefined) throw new Error(`父骨 "${parent.id}" 没有静息帧`);
  const dx = worldX - pf.x;
  const dy = worldY - pf.y;
  const worldAng = (Math.atan2(dy, dx) * 180) / Math.PI;
  const len = Math.max(0.02, Math.hypot(dx, dy) / unit);
  const parentBones = tipBonesOf(proto, parent.id, worldAng, len, undefined);
  const parentNow = parentBones.find((item) => item.id === parent.id);
  if (parentNow === undefined) throw new Error(`父骨 "${parent.id}" 没有变换`);
  const bones = parentBones.map((item) =>
    item.id === boneId ? { ...item, x: round4(parentNow.len), y: 0 } : item,
  );
  return { proto: { ...proto, bones }, bone: boneId };
}

