// B1 · 四位小数：一个数进 `callHash` 之前必须过这里
//
// 为什么不是"好看"：`cos(90°)` 给 6.12e-17，`0.7 − 0.5` 给 0.19999999999999996。
// 这些尾巴会进 `callHash`（D10），于是两条数学等价、累加顺序不同的路径算出不同的 hash，
// 而人眼看不出差别——最难查的一类漂。
//
// `-0` 也要归一：它在 `Object.is`、深比较、日志里都跟 `0` 不是一回事，盒子与位置只需要一个零。
const round4 = (value: number): number => {
  const rounded = Math.round(value * 1e4) / 1e4;
  return rounded === 0 ? 0 : rounded;
};

/** 六位小数：旧坐标迁移（`fig-migrate`）与 path 平移沿用，不归一 `-0`。 */
export const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

export default round4;
