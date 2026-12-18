// 时间轴行为轨道排布：一轨不是"一个实例"，而是"同一时刻最多一件事"的并行槽位。
// 按起点贪心装箱：不重叠的块（哪怕来自不同实例）复用同一轨，重叠的块才新增一轨；
// 实例结束后留下的空档会被后续别的实例补上，不占空轨。
export interface LaneSpan {
  readonly bid: string;
  readonly at: number;
  readonly dur: number;
}

const overlap = (left: LaneSpan, right: LaneSpan): boolean =>
  left.at < right.at + right.dur - 1e-9 && right.at < left.at + left.dur - 1e-9;

export function packLanes<T extends LaneSpan>(behaviors: readonly T[]): readonly (readonly T[])[] {
  const sorted = behaviors
    .map((behavior, index) => ({ behavior, index }))
    .sort((left, right) => left.behavior.at - right.behavior.at || left.index - right.index);
  const lanes: T[][] = [];
  const laneEnds: number[] = [];
  for (const { behavior } of sorted) {
    // 上一块结束时刻 ≤ 当前起点即可共用一轨；留 1e-9 容差避免浮点接缝把相邻块拆开。
    let lane = laneEnds.findIndex((end) => behavior.at >= end - 1e-9);
    if (lane < 0) {
      lane = lanes.length;
      lanes.push([]);
      laneEnds.push(0);
    }
    lanes[lane]!.push(behavior);
    laneEnds[lane] = behavior.at + behavior.dur;
  }
  return lanes;
}

export interface LaneNearOptions {
  /** 上一次排好的落轨（bid → lane）：没冲突的块留在原轨，不整盘重排。 */
  readonly previous?: ReadonlyMap<string, number> | null;
  /** 刚松手的块想落的轨（鼠标最近的轨）；它先占位，同轨冲突块再顺延到附近空轨。 */
  readonly preferred?: { readonly bid: string; readonly lane: number } | null;
}

/**
 * 拖拽落轨的稳定排法：与 `packLanes` 同样保证同轨不重叠，但尽量保持其余块不动。
 * 首选块先落轨；其余优先回旧轨，冲突时找离旧轨最近的空轨，实在没有才在末尾加一轨。
 */
export function packLanesNear<T extends LaneSpan>(behaviors: readonly T[], options: LaneNearOptions = {}): T[][] {
  const { previous = null, preferred = null } = options;
  if (previous === null && preferred === null) return packLanes(behaviors).map((lane) => [...lane]);
  const lanes: T[][] = [];
  const entries = behaviors.map((behavior, index) => ({ behavior, index }));
  const first = preferred === null ? undefined : entries.find((entry) => entry.behavior.bid === preferred.bid);
  const ordered = first === undefined
    ? [...entries].sort((a, b) => a.behavior.at - b.behavior.at || a.index - b.index)
    : [first, ...entries.filter((entry) => entry !== first)];

  for (const { behavior } of ordered) {
    const isPreferred = first !== undefined && first.behavior === behavior;
    const desired = isPreferred ? preferred!.lane : previous?.get(behavior.bid);
    if (desired !== undefined) while (lanes.length <= desired) lanes.push([]);
    let lane = -1;
    if (desired !== undefined && desired >= 0 && desired < lanes.length && lanes[desired]!.every((item) => !overlap(item, behavior))) {
      lane = desired;
    } else if (desired !== undefined) {
      // 旧轨被占：从旧轨向两侧找最近的空轨，找不到再往末尾补新轨。
      for (let step = 1; step <= lanes.length && lane < 0; step += 1) {
        for (const candidate of [desired - step, desired + step]) {
          if (candidate >= 0 && candidate < lanes.length && lanes[candidate]!.every((item) => !overlap(item, behavior))) {
            lane = candidate;
            break;
          }
        }
      }
    } else {
      lane = lanes.findIndex((items) => items.every((item) => !overlap(item, behavior)));
    }
    if (lane < 0) {
      lane = lanes.length;
      lanes.push([]);
    }
    lanes[lane]!.push(behavior);
  }
  return lanes.filter((items) => items.length > 0);
}