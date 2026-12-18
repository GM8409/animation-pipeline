// 测试夹具全部代码化：每个用例在临时目录现场生成工程/原型，不读 projects/ 或磁盘 JSON。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { FigProto, Prototype } from '../../contract/schema/index.ts';
import { ClipCoreSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { SCHEMA_VERSION } from '../../contract/version.ts';
import { validate } from '../../contract/validate.ts';

export interface TempProject {
  readonly root: string;
  readonly base: string;
  readonly dispose: () => void;
}

export interface ProjectFixtureOptions {
  readonly id?: string;
  readonly title?: string;
  /** 临时工程目录名；默认等于 id。 */
  readonly dirName?: string;
  /** kind → 原型（写到 prototypes/<kind>/proto.json，顺序进 project.prototypes）。 */
  readonly prototypes?: Readonly<Record<string, Prototype>>;
  /** 额外脚本/文件：相对工程根的路径 → 文本内容（如 prototypes/spark/code.js）。 */
  readonly files?: Readonly<Record<string, string>>;
  /** 是否带一份最小核心 clip；默认不带。 */
  readonly clip?: ClipCore | null;
}

export function emptyClip(id = 'intro', duration = 3): ClipCore {
  return { id, duration, exit: { kind: 'cut' }, instances: [] };
}

/** 矩形四周均匀取 32 个点：范围严格是 (0,0,w,h)，画出来 32 点一面。 */
function rectPerimeterPoints(w: number, h: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < 8; i += 1) points.push([(w * i) / 8, 0]);
  for (let i = 0; i < 8; i += 1) points.push([w, (h * i) / 8]);
  for (let i = 0; i < 8; i += 1) points.push([w - (w * i) / 8, h]);
  for (let i = 0; i < 8; i += 1) points.push([0, h - (h * i) / 8]);
  return points;
}

/** 320×200 的圆角感矩形卡片（32 点一面，用来钉 measure / draw 的像素数）。 */
export function cardProto(kind = 'card'): FigProto {
  const w = 320;
  const h = 200;
  const points = rectPerimeterPoints(w, h);
  return {
    kind,
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'body',
        layer: 'layer1',
        bone: 'root',
        box: { x: 0, y: 0, w, h },
        paint: { type: 'shape', points, faces: [{ loop: points.map((_, i) => i) }], fill: '#3d5a80' },
      },
    ],
  };
}

/** 480×64 的居中文字条：固定 48px sans-serif #e8e8ef。 */
export function textProto(kind = 'text'): FigProto {
  return {
    kind,
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'text',
        layer: 'layer1',
        bone: 'root',
        box: { x: 0, y: 0, w: 480, h: 64 },
        paint: { type: 'text', text: '示例文字', fontSize: 48, align: 'center', fill: '#e8e8ef' },
      },
    ],
  };
}

/**
 * 骨架夹具：root → upper(120) → fore(100)，两块简单矩形分别绑在 upper / fore。
 * 与旧 projects/bones 的 arm 同名同几何量（改骨长 / 加子骨 / 换父测试全部按像素算）。
 */
export function armBoneProto(kind = 'arm'): FigProto {
  const rect = (x: number, y: number, w: number, h: number): [number, number][] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const upper = rect(0, -14, 120, 28);
  const fore = rect(120, -11, 100, 22);
  return {
    kind,
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
    ],
    parts: [
      {
        id: 'upperArm',
        layer: 'layer1',
        bone: 'upper',
        box: { x: 0, y: -14, w: 120, h: 28 },
        paint: { type: 'shape', points: upper, faces: [{ loop: [0, 1, 2, 3] }], fill: '#3d5a80' },
      },
      {
        id: 'foreArm',
        layer: 'layer1',
        bone: 'fore',
        box: { x: 120, y: -11, w: 100, h: 22 },
        paint: { type: 'shape', points: fore, faces: [{ loop: [0, 1, 2, 3] }], fill: '#5b8def' },
      },
    ],
  };
}

function ensureValid(schema: Parameters<typeof validate>[0], value: unknown, label: string): void {
  const result = validate(schema, value, label);
  if (!result.ok) throw new Error(`夹具不合法 ${label}: ${JSON.stringify(result.errors)}`);
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function createProjectFixture(options: ProjectFixtureOptions = {}): TempProject {
  const id = options.id ?? 'demo';
  const dirName = options.dirName ?? id;
  const base = mkdtempSync(path.join(tmpdir(), 'anim-fixture-'));
  const root = path.join(base, dirName);
  mkdirSync(root, { recursive: true });
  const prototypes = options.prototypes ?? {};
  const entries = Object.entries(prototypes);
  const protoPaths = entries.map(([kind]) => `prototypes/${kind}/proto.json`);
  const clip = options.clip ?? null;
  const project = {
    version: SCHEMA_VERSION,
    id,
    title: options.title ?? `${id} · 代码夹具`,
    clips: clip === null ? [] : [{ clip: clip.id, file: `clips/${clip.id}.json` }],
    output: { w: 1920, h: 1080 },
    framing: { aspect: 1920 / 1080, lock: true },
    background: '#101014',
    prototypes: protoPaths,
  };
  ensureValid(ProjectSchema, project, 'project.json');
  writeJson(path.join(root, 'project.json'), project);
  for (const [kind, proto] of entries) {
    ensureValid(PrototypeSchema, proto, `prototypes/${kind}/proto.json`);
    if (proto.kind !== kind) throw new Error(`原型 kind "${proto.kind}" 与目录 "${kind}" 不一致`);
    writeJson(path.join(root, 'prototypes', kind, 'proto.json'), proto);
  }
  if (clip !== null) {
    ensureValid(ClipCoreSchema, clip, `clips/${clip.id}.json`);
    writeJson(path.join(root, 'clips', `${clip.id}.json`), clip);
  }
  for (const [rel, text] of Object.entries(options.files ?? {})) {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text, 'utf8');
  }
  return { root, base, dispose: () => rmSync(base, { recursive: true, force: true }) };
}

/** 通用 demo 工程：card + text 两个原型 + 一份空 ClipCore。 */
export function createDemoFixture(): TempProject {
  return createProjectFixture({
    id: 'demo',
    dirName: 'demo',
    title: 'demo · 代码夹具',
    prototypes: { card: cardProto(), text: textProto() },
    clip: emptyClip('intro'),
  });
}

/** 骨架夹具工程：只有 arm 原型（写盘/撤销/绑定/改骨长等集成用例共用）。 */
export function createArmFixture(id = 'arm-fixture'): TempProject {
  return createProjectFixture({
    id,
    dirName: 'arm',
    title: 'arm · 代码夹具',
    prototypes: { arm: armBoneProto() },
  });
}