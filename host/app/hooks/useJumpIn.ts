// 从绘画台回到剪辑：把"走之前在哪儿、选着谁"接回来。
//
// 整页跳转丢的只有这两样（工程与 writer 在地址上），所以只补这两样。
// 一次性：`takeSpot()` 读完就删，按 F5 不会又跳回第 8 秒。
//
// 放在 `useShell` 的取数段里，而不是 `Editor`：`Editor` 有 80 行硬线，
// 而且"场景就绪后才接"这条时序本来就属于取数。
import { useEffect, useRef } from 'react';
import type { Scene } from '../../store/dispatch.ts';
import { takeSpot } from '../../nav.ts';
import { dispatchSession } from '../commands.ts';

export function useJumpIn(scene: Scene | null): void {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || scene === null) return;
    done.current = true;
    const spot = takeSpot();
    if (spot === null) return;
    // 先选实例再 seek：`seek` 只改 t，选中与它互不影响，但先选能让落点那一帧就有高亮。
    if (spot.id !== null) dispatchSession({ k: 'select', id: spot.id });
    dispatchSession({ k: 'seek', t: spot.t });
  }, [scene]);
}