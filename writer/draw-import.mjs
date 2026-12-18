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

/* M5 · 整份 draw 角色工程 → proto.json（带 layers / skeleton / parts） */

const num = (value, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

/** 骨架字段折平：去 role 等旧键，父在子前（draw 的角色工程骨表不保证父骨先出现）。 */
function bonesFromDrawProject(draw) {
  const raw = draw.skeleton?.bones ?? draw.bones ?? [];
  const cleaned = expandDrawBones(raw).map((bone) => {
    const out = {
      id: bone.id,
      parent: bone.parent ?? null,
      x: num(bone.x),
      y: num(bone.y),
      ang: num(bone.ang),
      len: Math.max(0, num(bone.len)),
    };
    if (typeof bone.name === 'string' && bone.name !== '') out.name = bone.name.slice(0, 24);
    if (Array.isArray(bone.limit) && bone.limit.length === 2) out.limit = [num(bone.limit[0]), num(bone.limit[1])];
    if (num(bone.wtR) > 0) out.wtR = num(bone.wtR);
    return out;
  });
  const byId = new Map(cleaned.map((bone) => [bone.id, bone]));
  const placed = new Set();
  const ordered = [];
  const place = (bone) => {
    if (placed.has(bone.id)) return;
    if (bone.parent !== null && byId.has(bone.parent) && !placed.has(bone.parent)) place(byId.get(bone.parent));
    placed.add(bone.id);
    ordered.push(bone);
  };
  for (const bone of cleaned) if (bone.parent === null) place(bone);
  for (const bone of cleaned) place(bone);
  return ordered;
}

function strokeFromDraw(stroke) {
  const out = {
    color: typeof stroke.color === 'string' && stroke.color !== '' ? stroke.color : '#9fb3c8',
    width: num(stroke.width, 0.012) > 0 ? num(stroke.width, 0.012) : 0.012,
    points: (stroke.points ?? []).map((point) => [num(point[0]), num(point[1])]),
  };
  if (stroke.alpha !== undefined) out.alpha = Math.min(1, Math.max(0, num(stroke.alpha, 1)));
  if (stroke.erase === true) out.erase = true;
  return out;
}

/** 新 `type:'paint'` 的笔迹存盒局部坐标：先按笔迹量盒（含半线宽，与 runtime strokeBoxOf 同口径），再减盒原点。 */
function strokeBoxOf(strokes) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const stroke of strokes) {
    const pad = stroke.width / 2;
    for (const [x, y] of stroke.points) {
      x0 = Math.min(x0, x - pad);
      y0 = Math.min(y0, y - pad);
      x1 = Math.max(x1, x + pad);
      y1 = Math.max(y1, y + pad);
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0, y: y0, w: Math.max(x1 - x0, 0.0001), h: Math.max(y1 - y0, 0.0001) };
}

function bindFieldsOf(shape) {
  const binds = Array.isArray(shape.binds)
    ? shape.binds.filter((bone) => typeof bone === 'string' && bone !== '')
    : typeof shape.bind?.bone === 'string' && shape.bind.bone !== ''
      ? [shape.bind.bone]
      : [];
  if (binds.length === 0) return {};
  return { bone: binds[0], binds };
}

function weightsFromDraw(shape) {
  if (!Array.isArray(shape.wts)) return {};
  return {
    wts: shape.wts.map((entry) =>
      Array.isArray(entry) && entry.length > 0
        ? entry.map((weight) => ({ bone: weight.bone, w: num(weight.w) }))
        : null,
    ),
  };
}

function geoPartFromDraw(shape, layerId, unit) {
  const points = (shape.points ?? []).map((point) => [num(point[0]), num(point[1])]);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const box = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
  const paint = { type: 'shape', points };
  if (Array.isArray(shape.faces) && shape.faces.length > 0) {
    paint.faces = shape.faces.map((face) => ({
      loop: [...(face.loop ?? [])],
      ...(Array.isArray(face.holes) && face.holes.length > 0 ? { holes: face.holes.map((hole) => [...hole]) } : {}),
    }));
  }
  if (Array.isArray(shape.wires) && shape.wires.length > 0) paint.wires = shape.wires.map((wire) => [...wire]);
  if (num(shape.tension) > 0) paint.tension = Math.min(1.6, num(shape.tension));
  if (typeof shape.fill === 'string' && shape.fill !== '') paint.fill = shape.fill;
  if (typeof shape.line === 'string' && shape.line !== '') {
    paint.stroke = shape.line;
    // 旧 lw 是归一化线宽（× unit 即像素）；新 lineWidth 是屏幕 CSS px。
    paint.lineWidth = Math.max(1, Math.round(num(shape.lw, 0.005) * unit));
  }
  if (Array.isArray(shape.strokes) && shape.strokes.length > 0) {
    paint.strokes = shape.strokes.map(strokeFromDraw);
  }
  return {
    id: shape.id,
    layer: layerId,
    ...(typeof shape.name === 'string' && shape.name !== '' ? { name: shape.name.slice(0, 24) } : {}),
    ...(shape.visible === false ? { visible: false } : {}),
    ...(shape.alpha !== undefined && shape.alpha !== 1 ? { alpha: Math.min(1, Math.max(0, num(shape.alpha, 1))) } : {}),
    ...(shape.rot !== undefined && num(shape.rot) !== 0 ? { rot: num(shape.rot) } : {}),
    ...(Array.isArray(shape.pivot) && shape.pivot.length === 2 ? { pivot: [num(shape.pivot[0]), num(shape.pivot[1])] } : {}),
    ...bindFieldsOf(shape),
    ...weightsFromDraw(shape),
    box,
    paint,
  };
}

function paintPartFromDraw(shape, layerId) {
  const raw = (shape.strokes ?? []).map(strokeFromDraw);
  const box = strokeBoxOf(raw);
  const local = raw.map((stroke) => ({
    ...stroke,
    points: stroke.points.map(([x, y]) => [x - box.x, y - box.y]),
  }));
  const bone = typeof shape.bind?.bone === 'string' ? shape.bind.bone : Array.isArray(shape.binds) ? shape.binds[0] : undefined;
  return {
    id: shape.id,
    layer: layerId,
    ...(typeof shape.name === 'string' && shape.name !== '' ? { name: shape.name.slice(0, 24) } : {}),
    ...(shape.visible === false ? { visible: false } : {}),
    ...(shape.alpha !== undefined && shape.alpha !== 1 ? { alpha: Math.min(1, Math.max(0, num(shape.alpha, 1))) } : {}),
    ...(shape.rot !== undefined && num(shape.rot) !== 0 ? { rot: num(shape.rot) } : {}),
    ...(Array.isArray(shape.pivot) && shape.pivot.length === 2 ? { pivot: [num(shape.pivot[0]), num(shape.pivot[1])] } : {}),
    ...(typeof bone === 'string' && bone !== '' ? { bone } : {}),
    box,
    paint: { type: 'paint', strokes: local },
  };
}

function layersFromDraw(draw) {
  const layers = (draw.layers ?? []).map((layer) => {
    const out = { id: layer.id };
    if (typeof layer.name === 'string' && layer.name !== '') out.name = layer.name.slice(0, 24);
    if (typeof layer.visible === 'boolean') out.visible = layer.visible;
    if (typeof layer.locked === 'boolean') out.locked = layer.locked;
    if (typeof layer.opacity === 'number' && layer.opacity !== 1) out.opacity = layer.opacity;
    const groups = (layer.groups ?? [])
      .filter((group) => typeof group.id === 'string' && Array.isArray(group.shapeIds) && group.shapeIds.length >= 2)
      .map((group) => ({
        id: group.id,
        name: typeof group.name === 'string' && group.name !== '' ? group.name.slice(0, 24) : '组合',
        shapeIds: [...group.shapeIds],
      }));
    if (groups.length > 0) out.groups = groups;
    return out;
  });
  return layers.length > 0 ? layers : [{ id: 'layer1', name: '图层 1' }];
}

function partsFromDraw(draw, unit) {
  const layers = Array.isArray(draw.layers) && draw.layers.length > 0 ? draw.layers : [{ id: 'layer1', shapes: [] }];
  const parts = [];
  for (const layer of layers) {
    for (const shape of layer.shapes ?? []) {
      const part = shape.kind === 'paint' ? paintPartFromDraw(shape, layer.id) : geoPartFromDraw(shape, layer.id, unit);
      parts.push(part);
    }
  }
  return parts;
}

/** 整份 draw 角色工程（layers / skeleton / palette / ik）→ 我们的 fig 原型。 */
export function protoFromDrawProject(draw) {
  const unit = num(draw.unit, 1) > 0 ? num(draw.unit, 1) : 1;
  const bones = bonesFromDrawProject(draw);
  const sockets = expandDrawSockets(draw.skeleton?.sockets ?? draw.sockets ?? {});
  const layers = layersFromDraw(draw);
  const parts = partsFromDraw(draw, unit);
  const palette = draw.palette && typeof draw.palette === 'object' ? draw.palette : undefined;
  const ik = draw.skeleton?.ik;
  const ikOut =
    Array.isArray(ik?.chain) && ik.chain.length >= 2
      ? {
          chain: [...ik.chain],
          ...(typeof ik.bend === 'number' ? { bend: ik.bend } : {}),
          ...(typeof ik.enabled === 'boolean' ? { enabled: ik.enabled } : {}),
        }
      : undefined;
  const proto = {
    kind: draw.kind,
    engine: 'fig',
    coords: 'world',
    unit,
    bones,
    parts,
    layers,
    ...(palette !== undefined && Object.keys(palette).length > 0 ? { palette } : {}),
    ...(ikOut === undefined ? {} : { ik: ikOut }),
    ...(sockets.length === 0 ? {} : { sockets }),
  };
  return validate(PrototypeSchema, proto, `${draw.kind}/proto.json`);
}
