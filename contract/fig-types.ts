// fig 形状的**只读类型窗口**（给 host/paint 用）。
//
// `contract/schema/fig.ts` 是引擎私有区（arch-1.6 H2.1）：只有 `contract/` 与
// `runtime/interpreters/` 能读它。绘画台的画笔 / 画布装配 / 图层锚定要按部件算几何，
// 又不想把 fig 的运行时形状当公共契约，于是这里只转出**类型**，不放函数、不放校验。
//
// 底线：host 只拿来标注"这是哪一类数据"，不许在这里加行为；真要读骨 / 部件语义，
// 走解释器（`runtime/interpreters/*`）或 view / 账本。
export type { FigProto, Part } from './schema/fig.ts';
