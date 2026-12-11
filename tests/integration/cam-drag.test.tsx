// @vitest-environment happy-dom
// B4b · 拖视口：pointerdown 落到角上 → pointermove 只预览 → pointerup 才提交
//
// 这一层验"拖出来的矩形对不对"，不是"写盘对不对"（后者在 patch-cam 与探针里）。
// 画布取 project.output（1920×1080），overview 就是视口本身，于是 layout 是恒等变换——
// 像素差 = 世界差，断言不用心算两遍缩放。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { buildStage } from '../../runtime/render';
import { WorldView } from '../../host/cam/WorldView';
import type { WorldViewProps } from '../../host/cam/WorldView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// happy-dom 里 `import.meta.url` 不是 file://（已知坑）：路径从 cwd 拼。
const demo = <T,>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(
    readFileSync(path.join(process.cwd(), 'projects/demo', relative), 'utf8'),
  ) as unknown;
  const result = validate<T>(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const stageOf = async () => {
  const project = demo<Project>('project.json', ProjectSchema, 'project.json');
  const clip = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema, relative),
  );
  return await buildStage(project, [clip], prototypes);
};

const cam = { x: -960, y: -540, w: 1920, h: 1080 };

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const mount = async (props: Partial<Omit<WorldViewProps, 'stage'>> = {}) => {
  const stage = await stageOf();
  const onPreview = vi.fn();
  const onCommit = vi.fn();
  await act(async () => {
    root.render(
      <WorldView stage={stage} t={0} viewport={cam} overview={cam} onPreview={onPreview} onCommit={onCommit} {...props} />,
    );
  });
  const world = host.querySelector('[data-testid="world"]');
  if (world === null) throw new Error('世界视图没挂上');
  return { world: world as HTMLElement, onPreview, onCommit };
};

const pointer = (world: HTMLElement, type: string, x: number, y: number): void => {
  act(() => {
    world.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  });
};

describe('WorldView · 拖视口', () => {
  it('拖右下角 (+100,+50)：宽高各加，原点（世界坐标 −960,−540）不动', async () => {
    const { world, onPreview, onCommit } = await mount();

    pointer(world, 'pointerdown', 1915, 1075);
    pointer(world, 'pointermove', 2015, 1125);
    expect(onPreview).toHaveBeenLastCalledWith({ x: -960, y: -540, w: 2020, h: 1130 });

    pointer(world, 'pointerup', 2015, 1125);
    expect(onCommit).toHaveBeenCalledWith({ x: -960, y: -540, w: 2020, h: 1130 });
    // 松手必须收掉预览，否则画面停在临时值上
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('框内拖 (+30,-20)：整体平移，尺寸不变（位移是世界单位，不是屏幕坐标）', async () => {
    const { world, onPreview, onCommit } = await mount();

    pointer(world, 'pointerdown', 900, 500);
    pointer(world, 'pointermove', 930, 480);
    expect(onPreview).toHaveBeenLastCalledWith({ x: -930, y: -560, w: 1920, h: 1080 });

    pointer(world, 'pointerup', 930, 480);
    expect(onCommit).toHaveBeenCalledWith({ x: -930, y: -560, w: 1920, h: 1080 });
  });

  it('框外按下：不动，也不提交（不猜"最近的那个角"）', async () => {
    const { world, onPreview, onCommit } = await mount();

    pointer(world, 'pointerdown', 5000, 5000);
    pointer(world, 'pointermove', 5100, 5100);
    pointer(world, 'pointerup', 5100, 5100);
    expect(onPreview).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('只按不拖：不提交（避免一次点击写一次盘）', async () => {
    const { world, onPreview, onCommit } = await mount();

    pointer(world, 'pointerdown', 1915, 1075);
    pointer(world, 'pointerup', 1915, 1075);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('锁了宽高比（aspect=16/9）：拖右下角只等比，左上角 (−960,−540) 不动', async () => {
    const { world, onPreview } = await mount({ aspect: 16 / 9 });

    pointer(world, 'pointerdown', 1915, 1075);
    pointer(world, 'pointermove', 2315, 1085);
    const rect = onPreview.mock.lastCall?.[0] as { x: number; y: number; w: number; h: number };
    expect(rect.w / rect.h).toBeCloseTo(16 / 9, 6);
    // 拖的是 se 角：左上角是锚点，不能动
    expect(rect.x).toBeCloseTo(-960, 3);
    expect(rect.y).toBeCloseTo(-540, 3);
    // 宽为主：+400 的横向拖动必须反映到宽度上，不能被"先钳高"吃掉
    expect(rect.w).toBeGreaterThan(2000);
  });
});
