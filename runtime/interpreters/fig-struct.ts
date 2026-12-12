// B8d3 · 骨架的结构变换（从 `fig.ts` 切出来的：那边顶到 427 行，硬线 400）
//
// 三件事只在"改骨架"时发生：换父骨（保世界姿态 + 环检测）、按树序重排、拖末端改 ang/len。
// 与"怎么画"分开读——这里不碰 raster，只算坐标与角度。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import round4 from '../round.ts';
import { DEG, IDENTITY_FRAME, framesOf } from './fig-frames.ts';
import type { Pose } from './fig-frames.ts';
import { normalizeWeights } from './fig-skin.ts';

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
  const parts = proto.parts.map((part) => {
    if (part.bone === boneId) return rebind(proto, part, null);
    return dropBoneWeights(part, boneId);
  });
  return { ...proto, bones: proto.bones.filter((item) => item.id !== boneId), parts };
}

/** 删骨 / 解绑关系：把该骨从 `binds` 与 `wts` 同步摘掉，剩余权重重新归一。 */
function dropBoneWeights(part: Part, boneId: string): Part {
  const binds = part.binds?.filter((id) => id !== boneId);
  const hadBinds = part.binds !== undefined && binds !== undefined && binds.length !== part.binds.length;
  let wts = part.wts;
  let changed = hadBinds;
  if (wts !== undefined) {
    let any = false;
    wts = wts.map((weights) => {
      if (weights === null) return null;
      const kept = normalizeWeights(weights.filter((weight) => weight.bone !== boneId));
      if (kept.length !== weights.length) changed = true;
      if (kept.length > 0) any = true;
      return kept.length > 0 ? kept : null;
    });
    if (!any) wts = undefined;
  }
  if (!changed) return part;
  const next: Part = { ...part };
  if (binds === undefined || binds.length === 0) delete next.binds;
  else next.binds = binds;
  if (wts === undefined) delete next.wts;
  else next.wts = wts;
  return next;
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
 *
 * **一个实例只许绑一根骨**（2026-12-13 用户拍板）：已绑 `A` 再点 `B` 抛“绑定失败：暂不支持
 * 绑定多骨”，换骨须先解绑；draw 的 `bindShape` 静默 `binds.push`，我们不跟。
 */
export function bindPartOf(proto: FigProto, partId: string, boneId: string | null): { proto: FigProto; bone: string } {
  const part = proto.parts.find((item) => item.id === partId);
  if (part === undefined) throw new Error(`原型里没有部件 "${partId}"`);
  if (boneId !== null && !proto.bones.some((item) => item.id === boneId)) {
    throw new Error(`原型里没有骨 "${boneId}"`);
  }
  if ((part.bone ?? null) === boneId) return { proto, bone: boneId ?? '' };
  // 一个实例只许一根骨：已绑在别的骨上就明确失败，不做静默替换、也不追加第二根。
  const bound = part.binds ?? (part.bone === undefined ? [] : [part.bone]);
  if (boneId !== null && bound.length > 0) {
    if (bound.includes(boneId)) return { proto, bone: boneId };
    throw new Error(`绑定失败：暂不支持绑定多骨（此实例已绑在 ${bound.join(' / ')} 上，先「取消绑定」再换骨）`);
  }
  const parts = proto.parts.map((item) => {
    if (item.id !== partId) return item;
    const next = rebind(proto, item, boneId);
    // 换基准骨等于换坐标系：旧权重表按旧骨写，留着会把点按不存在的参照系变形。
    // 绑定是关系，权重是结果；新关系必须同时铺一层全刚体基线（draw 的 `rigidWeightsOf`）。
    if (next.paint.type !== 'shape' || next.paint.path !== undefined || next.paint.points === undefined) return next;
    if (boneId === null) return next;
    const binds = [boneId];
    const w = round6(1 / binds.length);
    return {
      ...next,
      binds,
      wts: next.paint.points.map(() => binds.map((bone) => ({ bone, w }))),
    };
  });
  return { proto: { ...proto, parts }, bone: boneId ?? '' };
}

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

/** 默认骨长（原型单位）：与 `fig.ts` 的 `NEW_BONE_LEN` 同一个顺手值（60）。 */
const ROOT_LEN = 60;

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
  const born = { id: nextBoneId(proto), parent: null, x, y, ang: 90, len: ROOT_LEN };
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

  const { bone: _dropped, binds: _binds, wts: _wts, rot: _rot, ...rest0 } = part;

  // 有最终点集：点集和 box 必须一起换参照系。只改 box 不改点，会立刻变成
  // "画在旧骨那里、选中框在新骨这里"；点集做过与 box 同一个仿射后，box 再从点集派生。
  if (part.paint.type === 'shape' && part.paint.points !== undefined) {
    const cos = Math.cos(delta);
    const sin = Math.sin(delta);
    const points = part.paint.points.map(([px, py]): [number, number] => [
      round6(px * cos - py * sin + tx),
      round6(px * sin + py * cos + ty),
    ]);
    const xs = points.map(([px]) => px);
    const ys = points.map(([, py]) => py);
    const box = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    };
    return {
      ...rest0,
      ...(boneId === null ? {} : { bone: boneId }),
      box,
      paint: { ...part.paint, points },
      // 点已经转过 delta，`rot` 是"点集相对新盒"的自转，保持原值；再加 delta 会转两遍。
      ...(part.rot === undefined ? {} : { rot: part.rot }),
    };
  }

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

