// 成片帧共享绘制：编辑区主轴预览（ClipFilmStage）与导出的两套只读播放器共用同一套画法。
// 只用 Raster 抽象，不依赖 React/DOM；导出播放器把 view 设为 { scale: 1, ox: 0, oy: 0 } 直接铺满输出画幅。
//
// 画序：
//   1. 舞台场景（背景 + 层列表）：每层按自己的镜头（layer.camera → scene.camera → frame.camera → 完整画幅）
//      把世界坐标投到输出画幅，并裁切在输出画幅内；reveal 的圆内场景照旧裁圆；
//   2. 字幕 HUD 层：输出画幅屏幕空间（不吃镜头），永远贴在画幅底部安全区；
//   3. 编辑预览的细边框（导出不需要）。
import type { Project } from '../../../contract/schema/project.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Material, Raster } from '../../../contract/types.ts';
import type { CameraView } from '../../../runtime/camera.ts';
import type { FilmFrame, FilmScene } from '../../../runtime/film.ts';
import type { View } from '../../clip/clip-scale.ts';
import { drawClipLayer, drawSubtitleBox } from '../../clip/clip-draw.ts';

export interface FilmPaintEnv {
  readonly project: Project;
  readonly prototypes: ReadonlyMap<string, Prototype>;
  readonly materials: ReadonlyMap<string, Material>;
  readonly materialErrors: ReadonlyMap<string, string>;
}

export interface FilmPaintOptions {
  readonly view: View;
  /** 画布/表面像素尺寸（清屏与边框用）。 */
  readonly surfaceW: number;
  readonly surfaceH: number;
  /** 有值时先铺满这层底色（编辑预览的舞台底色）；导出画幅不需要。 */
  readonly backdrop?: string;
  /** 有值时给输出画幅描一圈细边（编辑预览用）；导出画幅不需要。 */
  readonly frameOutline?: string;
  /** false = 不画字幕层（PPT 导出用）；缺省 true。 */
  readonly showSubtitles?: boolean;
}

const sceneOfFrame = (frame: FilmFrame): readonly FilmScene[] =>
  frame.scenes !== undefined ? frame.scenes : [{ background: frame.background, layers: frame.layers }];

/** 世界坐标系 → 屏幕：先按镜头取景矩形把世界投到输出画幅，再套画布 view。 */
const stageViewOf = (view: View, camera: CameraView | undefined, outW: number): View => {
  if (camera === undefined || !(camera.w > 0)) return view;
  const zoom = outW / camera.w;
  return {
    scale: view.scale * zoom,
    ox: view.ox - camera.x * zoom * view.scale,
    oy: view.oy - camera.y * zoom * view.scale,
  };
};

/** 把一帧成片内容画进 raster：背景/场景（reveal 圆裁切）/镜头/字幕 HUD 都在这里。 */
export function paintFilmFrame(
  raster: Raster,
  env: FilmPaintEnv,
  frame: FilmFrame,
  options: FilmPaintOptions,
): void {
  const { project, prototypes, materials, materialErrors } = env;
  const { view, surfaceW, surfaceH } = options;
  const outW = project.output.w;
  const outH = project.output.h;
  const fx = view.ox;
  const fy = view.oy;
  if (options.backdrop !== undefined) raster.rect(0, 0, surfaceW, surfaceH, options.backdrop);
  const frameRect = { x: fx, y: fy, w: outW * view.scale, h: outH * view.scale };
  const paintScene = (scene: FilmScene): void => {
    const bg = scene.background ?? project.background ?? '#151920';
    const sceneCamera = scene.camera ?? frame.camera;
    const paintLayers = (): void => {
      for (const layer of scene.layers) {
        const camera = layer.camera ?? sceneCamera;
        const stageView = stageViewOf(view, camera, outW);
        drawClipLayer(raster, layer, {
          prototypes,
          materials,
          materialErrors,
          view: stageView,
          fx: stageView.ox,
          fy: stageView.oy,
        });
      }
    };
    raster.save();
    if (raster.clipRect !== undefined) raster.clipRect(frameRect.x, frameRect.y, frameRect.w, frameRect.h);
    const circle = scene.circle;
    if (circle !== undefined) {
      const r = circle.radius * Math.hypot(outW, outH) * view.scale;
      if (r <= 0 || raster.clipCircle === undefined) {
        raster.restore();
        return;
      }
      raster.save();
      raster.clipCircle(fx + circle.ox * frameRect.w, fy + circle.oy * frameRect.h, r);
      raster.rect(frameRect.x, frameRect.y, frameRect.w, frameRect.h, bg);
      paintLayers();
      raster.restore();
      raster.restore();
      return;
    }
    raster.rect(frameRect.x, frameRect.y, frameRect.w, frameRect.h, bg);
    paintLayers();
    raster.restore();
  };
  for (const scene of sceneOfFrame(frame)) paintScene(scene);
  // 字幕永远画在最后、用输出画幅的视图（不吃镜头、不被 reveal 圆裁切）。
  if (options.showSubtitles !== false && frame.subtitles !== undefined) {
    for (const layer of frame.subtitles) {
      if (layer.instance.text !== undefined) {
        drawSubtitleBox(raster, layer.instance.text, layer.state, view, outW, outH);
      }
    }
  }
  if (options.frameOutline !== undefined) {
    const r = frameRect;
    raster.path(
      `M${r.x.toFixed(2)} ${r.y.toFixed(2)} L${(r.x + r.w).toFixed(2)} ${r.y.toFixed(2)} L${(r.x + r.w).toFixed(2)} ${(r.y + r.h).toFixed(2)} L${r.x.toFixed(2)} ${(r.y + r.h).toFixed(2)} Z`,
      { stroke: options.frameOutline, lineWidth: 1 },
    );
  }
}