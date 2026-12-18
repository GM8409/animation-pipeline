// UI v2 ⑤ · ToastHost：右下堆叠最多 3 条，300ms 进出，接全局 useStatus() 成功回执。
//
// 只收"已"开头的成功句（已撤销 / 已写入 / 已删一块）；失败句走 Banner，不进 Toast。
// 同一句话连续来不重复弹（status 本来就是后来者覆盖，这里再挡一次刷屏）。
import { useEffect, useRef, useState } from 'react';
import { Toast } from './Toast.tsx';
import { statusToastOn, useStatus } from '../../app/status.ts';

interface ToastItem {
  readonly id: number;
  readonly text: string;
}

let seq = 0;

export function ToastHost() {
  const status = useStatus();
  const [items, setItems] = useState<readonly ToastItem[]>([]);
  const lastText = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!statusToastOn()) return;
    if (status === undefined || !status.startsWith('已')) return;
    if (lastText.current === status) return;
    lastText.current = status;
    const id = ++seq;
    setItems((prev) => [...prev.slice(-2), { id, text: status }]);
  }, [status]);

  return (
    <div className="toast-host">
      {items.map((item) => (
        <Toast key={item.id} text={item.text} onDone={() => setItems((prev) => prev.filter((x) => x.id !== item.id))} />
      ))}
    </div>
  );
}
