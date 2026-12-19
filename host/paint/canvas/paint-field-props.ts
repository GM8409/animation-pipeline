// 引力场的两处接线（M2-04）：画布 props 与坞 props 各一行摊开，别在壳里占行数。
type Paint = {
  readonly fieldOn: boolean;
  readonly fieldR: number;
  readonly setFieldOn: (next: boolean | ((prev: boolean) => boolean)) => void;
  readonly setFieldR: (next: number) => void;
  readonly edit: boolean;
  readonly editSub: string;
  readonly actions: { readonly onPoints: (part: string, points: readonly (readonly [number, number])[]) => void };
};

/** 画布三件：编辑态非骨架子态且选的是几何实例时开（点 / 线 / 面都可推点；手绘实例没有点集）。 */
export function fieldStageProps(
  paint: Paint,
  part: string | null,
  partGeometry: boolean,
): { readonly fieldOn: boolean; readonly fieldR: number; readonly onFieldPoints: (part: string, points: readonly (readonly [number, number])[]) => void } {
  return {
    fieldOn: paint.fieldOn && paint.edit && paint.editSub !== 'bone' && part !== null && partGeometry,
    fieldR: paint.fieldR,
    onFieldPoints: paint.actions.onPoints,
  };
}

/** 坞里那一块：开关 + 半径。 */
export function fieldDockProps(paint: Paint): {
  readonly field: { readonly on: boolean; readonly r: number; readonly toggle: () => void; readonly setR: (next: number) => void };
} {
  return { field: { on: paint.fieldOn, r: paint.fieldR, toggle: () => paint.setFieldOn((prev) => !prev), setR: paint.setFieldR } };
}
