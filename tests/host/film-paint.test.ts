// 成片共享绘制：镜头取景把舞台层投到画幅内；字幕 HUD 用输出画幅坐标，不吃镜头；PPT 过滤字幕。
import { describe, expect, it } from 'vitest';
import type { ClipCore, ClipInstance, CoreText } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Raster } from '../../contract/types.ts';
import { filmFrameAt } from '../../runtime/film.ts';
import { layoutCoreText } from '../../runtime/text-box.ts';
import { subtitleCenterInOutput } from '../../runtime/subtitle.ts';
import { paintFilmFrame } from '../../host/components/clip/film-paint.ts';

const project = { output: { w: 1920, h: 1080 }, background: '#0a131d', title: 't' } as unknown as Project;

type Recorder = { raster: Raster; ops: string[]; translates: [number, number][]; texts: [string, number, number][] };

function recorder(): Recorder {
  const ops: string[] = [];
  const translates: [number, number][] = [];
  const texts: [string, number, number][] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: (dx, dy) => {
      translates.push([dx, dy]);
      ops.push(`translate:${dx},${dy}`);
    },
    rotate: (radians) => ops.push(`rotate:${radians}`),
    scale: (factor) => ops.push(`scale:${factor}`),
    alpha: (value) => ops.push(`alpha:${value}`),
    rect: (x, y, w, h) => ops.push(`rect:${x},${y},${w},${h}`),
    path: (d) => ops.push(`path:${d.slice(0, 12)}`),
    mesh: () => ops.push('mesh'),
    text: (text, x, y) => {
      texts.push([text, x, y]);
      ops.push(`text:${text}`);
    },
  };
  return { raster, ops, translates, texts };
}

const subtitleText = (): CoreText => ({
  content: '固定在底部',
  fontSize: 40,
  color: '#ffffff',
  weight: 'normal',
  lineHeight: 1.2,
  align: 'center',
  vertical: 'middle',
  width: 1400,
  minHeight: 0,
  subtitle: true,
});

const clip = (): ClipCore => ({
  id: 'c',
  duration: 2,
  exit: { kind: 'cut' },
  camera: {
    cx: 200,
    cy: 100,
    zoom: 2,
    keys: [{ t: 0, cx: 200, cy: 100, zoom: 2 }],
  },
  instances: [
    {
      id: 'box',
      proto: '',
      existence: { at: 0, dur: 2 },
      placement: { x: 100, y: 100, rot: 0, scale: 1 },
      card: { width: 80, height: 60, radius: 0, fill: '#3d5a80', borderWidth: 0, borderColor: '#fff' },
    },
    {
      id: 'sub',
      proto: '',
      text: subtitleText(),
      existence: { at: 0, dur: 2 },
      // 故意放一个离谱的世界位置 / 旋转 / 缩放：字幕绘制必须忽略它。
      placement: { x: 1500, y: 100, rot: 35, scale: 3 },
    } as ClipInstance,
  ],
});

const env = {
  project,
  prototypes: new Map(),
  materials: new Map(),
  materialErrors: new Map(),
};

describe('paintFilmFrame · 镜头 + 字幕 HUD', () => {
  it('舞台层按镜头 zoom 2 取景；字幕画在输出画幅底部居中且不吃 placement / 镜头', () => {
    const frame = filmFrameAt([clip()], 0, project)!;
    const rec = recorder();
    paintFilmFrame(rec.raster, env, frame, { view: { scale: 1, ox: 0, oy: 0 }, surfaceW: 1920, surfaceH: 1080 });
    // 舞台卡片 (100,100) 在镜头 (200,100,zoom2) 下：镜头取景 x=-280,y=-170,w=960,h=540；
    // 屏幕 = (100 - (-280))*2 = 760, (100 - (-170))*2 = 540。
    expect(rec.translates[0]).toEqual([760, 540]);
    // 字幕：布局框按估算排版，中心永远在 x=960、y=1080-76-h/2。
    const box = layoutCoreText(subtitleText()).box;
    const center = subtitleCenterInOutput(box.w, box.h, 1920, 1080);
    expect(center.x).toBe(960);
    expect(center.y).toBe(1080 - 76 - box.h / 2);
    expect(rec.translates[1]).toEqual([center.x, center.y]);
    expect(rec.texts.map((item) => item[0])).toEqual(['固定在底部']);
    // 字幕没有被 scale(2) 或旋转。
    expect(rec.ops.filter((op) => op.startsWith('rotate:'))).toEqual([]);
  });

  it('showSubtitles=false（PPT 导出）时不画字幕，舞台层照常画', () => {
    const frame = filmFrameAt([clip()], 0, project)!;
    const rec = recorder();
    paintFilmFrame(rec.raster, env, frame, {
      view: { scale: 1, ox: 0, oy: 0 },
      surfaceW: 1920,
      surfaceH: 1080,
      showSubtitles: false,
    });
    expect(rec.texts).toEqual([]);
    expect(rec.translates).toEqual([[760, 540]]);
  });
});