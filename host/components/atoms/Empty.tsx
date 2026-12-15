// B3c · 原子层：空态（内联小注，区别于面板级 EmptyState）
//
// 空态要说"下一步做什么"，不是只说"没有选中"。第一版写成"无"之后，
// 用的人会以为面板坏了（draw-facts R13 的旁边那条教训）。
// 观感走 controls.css 的 .note，不写死色值。
import type { ReactNode } from 'react';

export function Empty({ children }: { readonly children: ReactNode }) {
  return <p className="note">{children}</p>;
}
