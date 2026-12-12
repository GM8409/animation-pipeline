// 姿态只活在素材页会话里：换素材清空，不写 `proto.json`。
import { useEffect, useState } from 'react';

export function usePaintPose(kind: string | null) {
  const [pose, setPose] = useState<Record<string, number>>({});
  const resetPose = (): void => setPose({});
  useEffect(() => { setPose({}); }, [kind]);
  return { pose, setPose, resetPose };
}
