// UI v2 · 图标：16 条 path 一张表 + 一个 <Icon name>，不为每个图标出一个组件
//
// 真源：docs/design/ui-v2/01-paint-object.html 的工具条 / 撤销重做 / 适配，
// 播放一条在 06-components.html 的图标网格（01 里没有画）。
// 线性描边、currentColor、stroke 1.4，填充一律不做。

export type IconName =
  | 'select'
  | 'point'
  | 'line'
  | 'face'
  | 'bone'
  | 'brush'
  | 'eraser'
  | 'gravity'
  | 'image'
  | 'layers'
  | 'eye'
  | 'lock'
  | 'undo'
  | 'redo'
  | 'fit'
  | 'play';

export const ICON_PATHS: Record<IconName, string> = {
  select: 'M3.5 2.5l8.5 5-3.9 1-1.2 3.9z',
  point: 'M8 6.2a1.8 1.8 0 110 3.6 1.8 1.8 0 010-3.6',
  line: 'M3.2 12.8L12.8 3.2',
  face: 'M3 4.5h10v7H3z',
  bone: 'M4.2 11.8l7.6-7.6M3.2 10.4a1.6 1.6 0 102 2M10.8 3.6a1.6 1.6 0 102 2',
  brush: 'M3 13c2.5 0 3-1.5 3-3l5.2-5.2a1.6 1.6 0 00-2.2-2.2L3.8 7.8C3.8 9.8 3 13 3 13z',
  eraser: 'M6.4 12.8H13M3.4 9.4l4.6 4.6 5-5-4.6-4.6z',
  gravity: 'M8 3v10M3 8h10M4.8 4.8l6.4 6.4M11.2 4.8l-6.4 6.4',
  image: 'M2.5 4h11v8h-11zM2.5 10l3-3 2.5 2.5 2-2 3.5 3.5',
  layers: 'M8 2.2l5.5 3-5.5 3-5.5-3zM2.5 8.6l5.5 3 5.5-3M2.5 11.4l5.5 3 5.5-3',
  eye: 'M1.8 8s2.4-3.6 6.2-3.6S14.2 8 14.2 8s-2.4 3.6-6.2 3.6S1.8 8 1.8 8zM8 6.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8',
  lock: 'M4.6 7.2h6.8v5.2H4.6zM6 7.2V5.7a2 2 0 014 0v1.5',
  undo: 'M6.2 4.4L3.4 7.2l2.8 2.8M3.4 7.2h5.4a3.2 3.2 0 010 6.4H6.4',
  redo: 'M9.8 4.4l2.8 2.8-2.8 2.8M12.6 7.2H7.2a3.2 3.2 0 000 6.4H9.6',
  fit: 'M3 3h3.4M3 3v3.4M13 13H9.6M13 13v-3.4M13 3H9.6M13 3v3.4M3 13h3.4M3 13v-3.4',
  play: 'M5 3.5l7 4.5-7 4.5z',
};

export function Icon({
  name,
  className,
}: {
  readonly name: IconName;
  readonly className?: string;
}) {
  return (
    <svg
      className={className === undefined ? 'ico' : `ico ${className}`}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={ICON_PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
