// B8e / B8f · 绘画台的侧栏：选择素材 / 图层管理器（这份素材的部件）
//
// draw 的 `viewProjects`（选择素材）与 `viewLayers`（图层管理器）在这里。
// B8f 起**骨树搬到右侧坞**（draw 的 `dock-rigtree`）：侧栏是"列东西"，坞是"改东西"，
// 把可点的骨树塞在侧栏里，会让人分不清"选中"与"改结构"发生在哪一层。
//
// P2 再拆一层：两个视图各成一件（`PaintAssets` / `PaintLayers`），入参与两路分派在
// `paint-side-model.ts`；这里只剩"挂哪个视图"。
import { PaintLayers } from './PaintLayers.tsx';
import { PaintAssets } from './PaintAssets.tsx';
import { assetsOf, layersOf } from './paint-side-model.ts';
import type { PaintSideProps } from './paint-side-model.ts';

export function PaintSide(props: PaintSideProps) {
  return (
    <section className="side" data-testid="paint-side" data-view={props.view}>
      {props.view === 'assets' ? <PaintAssets {...assetsOf(props)} /> : <PaintLayers {...layersOf(props)} />}
    </section>
  );
}
