// M4-04 · draw 骨架的导入兼容：镜像骨 / 镜像挂点展开、角度限制取反。
//
// draw 的写法是"只写左边，右边自动生成"：
//   - `lib/rig.js` 的 `expandBones`：骨 `mirror:'R'` 且 id 以 `L` 结尾 → 复制一份 `…R`，
//     父骨同样 L→R，`y` 取反、`ang` 取反（`keepAng` 时角度不动）、`limit` 换成 `[-hi, -lo]`，
//     再把 `mirror` 摘掉；
//   - 同文件的 `expandSockets`：挂点 `mirror:'R'`、名字以 `L` 结尾、所挂骨也以 `L` 结尾 →
//     生成 `…R`，`at` 的 y 取反、`rot` 取反。
//
// 我们的 schema 是**展开后的形状**（`bones` 里没有 `mirror` / `keepAng`，`sockets` 是数组、
// 用 `id` 而不是对象键），`strict()` 会把多出来的键当错。所以在导入这一步把 draw 的形状
// 折成我们的形状，一次做完、不把 `mirror` 背进运行时。
//
// 只做骨架这一层：部件（draw 的 shape → 我们的 `parts` + `box`）是迁移的活，不在这条里。
import { PrototypeSchema } from '../contract/schema/prototype.ts';
import { validate } from '../contract/validate.ts';

const negLimit = (limit) => (Array.isArray(limit) && limit.length === 2 ? [-limit[1], -limit[0]] : limit);

/** 摘掉 draw 独有的键；保留 schema 认得的（顺手把 `undefined` 也清掉）。 */
const cleanBone = (bone) => {
  const out = {};
  for (const [key, value] of Object.entries(bone)) {
    if (key === 'mirror' || key === 'keepAng') continue;
    if (value !== undefined) out[key] = value;
  }
  return out;
};

/**
 * draw 的 `expandBones`：L→R 复制、y/ang 取反、limit 取反，顺序保持（根在前）。
 * @param {any[]} bones draw 的骨表（可带 `mirror` / `keepAng` / `limit`）
 * @returns {any[]} 展开后的骨表（已是我们的字段形状）
 */
export function expandDrawBones(bones) {
  const out = [];
  for (const bone of bones) {
    out.push(cleanBone(bone));
    if (bone.mirror !== 'R' || !/L$/.test(bone.id)) continue;
    const copy = cleanBone(bone);
    copy.id = bone.id.replace(/L$/, 'R');
    copy.parent = typeof bone.parent === 'string' ? bone.parent.replace(/L$/, 'R') : bone.parent;
    copy.y = -bone.y;
    copy.ang = bone.keepAng === true ? bone.ang : -bone.ang;
    if (bone.limit !== undefined) copy.limit = negLimit(bone.limit);
    out.push(copy);
  }
  return out;
}

/**
 * draw 的 `expandSockets` + 形状折算：对象键 → `id` 字段。
 * 已经是数组的（我们自己的旧文件）原样过一遍，只负责摘 `mirror`。
 * @param {Record<string, any> | any[] | undefined} sockets
 * @returns {any[]}
 */
export function expandDrawSockets(sockets) {
  const pairs = Array.isArray(sockets)
    ? sockets.map((socket) => [socket.id, socket])
    : Object.entries(sockets ?? {});
  const out = [];
  for (const [id, socket] of pairs) {
    const { mirror, ...rest } = socket;
    out.push({ ...rest, id });
    if (mirror !== 'R' || !/L$/.test(id) || typeof socket.bone !== 'string' || !/L$/.test(socket.bone)) continue;
    const copy = { ...rest, id: id.replace(/L$/, 'R'), bone: socket.bone.replace(/L$/, 'R') };
    if (Array.isArray(socket.at)) copy.at = [socket.at[0], -socket.at[1]];
    if (typeof socket.rot === 'number') copy.rot = -socket.rot;
    out.push(copy);
  }
  return out;
}

/** 一个 draw 骨架（可能只有 bones/sockets）→ 我们的 `bones` / `sockets`。`@param {any} rig` */
export function rigFromDraw(rig) {
  const bones = expandDrawBones(rig.bones ?? []);
  const sockets = expandDrawSockets(rig.sockets ?? []);
  return sockets.length > 0 ? { bones, sockets } : { bones };
}

/**
 * 整份 draw 原型 → 我们的原型：只搬骨架，`parts` 留空（部件是迁移的活）。
 * 返回 `{ ok, proto } | { ok: false, errors }`，错误形状与 `validate` 一致。
 * @param {any} draw
 */
export function protoFromDrawRig(draw) {
  const rig = rigFromDraw(draw);
  const proto = {
    kind: draw.kind,
    engine: 'fig',
    coords: 'world',
    unit: draw.unit ?? 1,
    bones: rig.bones,
    parts: [],
    layers: [{ id: 'layer1', name: '图层 1' }],
    ...(rig.sockets === undefined ? {} : { sockets: rig.sockets }),
  };
  return validate(PrototypeSchema, proto, `${draw.kind}/proto.json`);
}
