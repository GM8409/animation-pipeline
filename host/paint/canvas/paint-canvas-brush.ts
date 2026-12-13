// 手绘的一笔（M2-01）：按下起笔、移动加点、抬笔交卷。只认原型局部点，
// 会话攒在哪、何时写盘都由 `paint-brush-session` 决定；这里只是画布上的一小段状态机。
export type BrushStroke = (points: readonly (readonly [number, number])[], done: boolean) => void;

export interface BrushDrag {
  readonly points: readonly (readonly [number, number])[];
}

export const brushStart = (point: { readonly x: number; readonly y: number }, onStroke?: BrushStroke): BrushDrag => {
  const points = [[point.x, point.y] as const];
  onStroke?.(points, false);
  return { points };
};

export const brushExtend = (drag: BrushDrag, point: { readonly x: number; readonly y: number }, onStroke?: BrushStroke): BrushDrag => {
  const points = [...drag.points, [point.x, point.y] as const];
  onStroke?.(points, false);
  return { points };
};

export const brushFinish = (drag: BrushDrag, onStroke?: BrushStroke): null => {
  onStroke?.(drag.points, true);
  return null;
};
