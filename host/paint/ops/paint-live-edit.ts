// 对象态的"预览替身"与"拖一次写一次"（M3-07 引出；从 `PaintShell` 抽出来压 80 行函数硬线）。
//
// 口径（`todo-draw-completion §6`）：拖动期间只改浮层，松手落盘；不每帧 POST。
// 编辑态本来有草稿（`usePaintDraft`），对象态没有，所以这里补一份**只读替身**：
//   · `shownSceneOf`：渲染 / 面板看到的那份 proto（编辑草稿 > 预览 > 已提交）；
//   · `objectLiveEditOf`：滑块 `input` 时算新 proto 塞进预览，松手才把**一条**编辑写下去。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Box } from '../../../contract/types.ts';
import { boneTreeOf, editBoneOf } from '../../../runtime/bones.ts';
import { layerEditOf } from '../../../runtime/interpreters/layers.ts';
import { partAbilitiesOf } from '../../../runtime/interpreters/part-kind.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';

export interface SceneLike {
  readonly current: string | null;
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
}

export interface PaintPreviewHandle {
  /** 预览的是哪份素材（kind）；没有预览时 `null`。 */
  readonly kind: string | null;
  readonly proto: Prototype | null;
  readonly show: (kind: string, proto: Prototype) => void;
  readonly clear: () => void;
}

/** 当前该显示哪份场景：编辑草稿 > 对象态预览 > 已提交。 */
export function shownSceneOf<T extends SceneLike>(
  draft: { readonly proto: Prototype | null; readonly dirty: boolean },
  scene: T,
  preview: PaintPreviewHandle,
  bone: string | null,
): T {
  if (draft.proto !== null && draft.dirty && scene.found !== null) {
    const tree = boneTreeOf(draft.proto);
    return { ...scene, found: { ...scene.found, proto: draft.proto }, tree, node: tree.find((item) => item.id === bone) ?? null } as T;
  }
  const proto = preview.kind !== null && preview.kind === scene.current ? preview.proto : null;
  return proto !== null && scene.found !== null ? ({ ...scene, found: { ...scene.found, proto } } as T) : scene;
}

/** 滑杆预览能带到 `style` 编辑里的字段（填充透明度 / 平滑；其余样式仍即时落盘）。 */
export type StyleLive = {
  readonly fill?: string | null;
  readonly stroke?: string | null;
  readonly lineWidth?: number | null;
  readonly tension?: number | null;
};

export interface LiveEdit {
  readonly onPartAlpha: (part: string, alpha: number) => void;
  readonly onPartAlphaCommit: (part: string, alpha: number) => void;
  readonly onLayerPreview: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  readonly onLayerCommit: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  /** 数值输入：输入过程中只进预览替身，防抖到期 / 失焦再落一次盘（显示不等保存）。 */
  readonly onBoxPreview: (part: string, box: Box) => void;
  readonly onBoxCommit: (part: string, box: Box) => void;
  readonly onRadiusPreview: (part: string, radius: number) => void;
  readonly onRadiusCommit: (part: string, radius: number) => void;
  /** 滑杆（填充透明度 / 平滑）：拖动只进预览，松手一条 style 落盘（照 onPartAlpha 通道）。 */
  readonly onStylePreview: (part: string, style: StyleLive) => void;
  readonly onStyleCommit: (part: string, style: StyleLive) => void;
}

/** 对象态两条"拖动实时、松手落盘"的通道：实例透明度（M3-07）与图层不透明度（M3-03）。 */
export function objectLiveEditOf(
  kind: string | null,
  proto: Prototype | undefined,
  preview: PaintPreviewHandle,
  commit: {
    readonly onBox: (part: string, box: Box) => void;
    readonly onRadius: (part: string, radius: number) => void;
    readonly onPartAlpha: (part: string, alpha: number) => Promise<boolean>;
    readonly onLayerLive: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => Promise<boolean>;
    readonly onLayerLiveEnd: () => void;
    readonly onStyle: (part: string, style: StyleLive) => void;
  },
): LiveEdit {
  const fig = proto !== undefined && proto.engine === 'fig' ? proto : undefined;
  /** 预览基于当前预览替身叠下去（同时输入多个字段时，后一个预览不会把前一个盖掉）。 */
  const previewFig = (): typeof fig => {
    if (kind !== null && preview.kind === kind && preview.proto?.engine === 'fig') return preview.proto;
    return fig;
  };
  const showPreview = (change: Parameters<typeof editBoneOf>[1]): void => {
    const base = previewFig();
    if (base === undefined || kind === null) return;
    const out = editBoneOf(base, change);
    if (out !== null) preview.show(kind, out.proto);
  };
  const paintOf = (part: string) => {
    const target = fig?.parts.find((item) => item.id === part);
    return target !== undefined && partAbilitiesOf(target).style
      ? (target.paint as Extract<typeof target.paint, { readonly type: 'shape' }>)
      : undefined;
  };
  return {
    onBoxPreview: (part, box) => showPreview({ k: 'box', part, box }),
    onBoxCommit: (part, box) => {
      const target = fig?.parts.find((item) => item.id === part);
      if (target === undefined) return;
      const cur = target.box;
      if (cur.x === box.x && cur.y === box.y && cur.w === box.w && cur.h === box.h) {
        preview.clear();
        return;
      }
      commit.onBox(part, box);
      preview.clear();
    },
    onRadiusPreview: (part, radius) => showPreview({ k: 'radius', part, radius }),
    onRadiusCommit: (part, radius) => {
      const paint = paintOf(part);
      if (paint === undefined) return;
      if ((paint.radius ?? 0) === radius) {
        preview.clear();
        return;
      }
      commit.onRadius(part, radius);
      preview.clear();
    },
    onPartAlpha: (part, alpha) => {
      if (fig === undefined || kind === null) return;
      const out = editBoneOf(fig, { k: 'partAlpha', part, alpha });
      if (out !== null) preview.show(kind, out.proto);
    },
    onPartAlphaCommit: (part, alpha) => {
      // 值跟已提交的那份一样（拖回原位 / 没改）就不落盘，只撤预览替身。
      const target = fig?.parts.find((item) => item.id === part);
      if (target === undefined || (target.alpha ?? 1) === alpha) {
        preview.clear();
        return;
      }
      // 提交落地后再撤预览替身：否则松手瞬间会闪回旧值（POST 约几十 ms）。
      void commit.onPartAlpha(part, alpha).finally(() => preview.clear());
    },
    onLayerPreview: (edit) => {
      if (fig === undefined || kind === null) return;
      preview.show(kind, layerEditOf(fig, edit).proto);
    },
    onLayerCommit: (edit) => {
      // 同上：等落盘再撤替身，画布不闪回旧值。
      void commit.onLayerLive(edit).finally(() => preview.clear());
      commit.onLayerLiveEnd();
    },
    onStylePreview: (part, style) => {
      showPreview({ k: 'style', part, ...style });
    },
    onStyleCommit: (part, style) => {
      const paint = paintOf(part);
      if (paint !== undefined) {
        const cur = (key: keyof StyleLive): string | number | null => {
          if (key === 'fill') return paint.fill ?? null;
          if (key === 'stroke') return paint.stroke ?? null;
          if (key === 'lineWidth') return paint.lineWidth ?? null;
          return paint.tension ?? null;
        };
        const keys = Object.keys(style) as (keyof StyleLive)[];
        if (keys.every((key) => style[key] === undefined || (style[key] ?? null) === cur(key))) {
          preview.clear();
          return;
        }
      }
      commit.onStyle(part, style);
      preview.clear();
    },
  };
}
