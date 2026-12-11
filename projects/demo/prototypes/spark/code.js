// demo · spark：程序化原型的最小实例（engine:"code"，arch-1.6 H5）
//
// 参数默认值只在这里写一份——proto.json 的 spec 必须是空的（change.log #012）。
// 全部动机是"能被同一个 t 复现"：不读时钟、不读随机、不碰 DOM、不 import 任何东西，
// 所以它只是一眼能看完的三角函数。
export default {
  spec: { arms: 7, len: 28, width: 3, color: '#ffd166' },

  /** 缺省就是给定的盒子；spark 的尖刺伸出 len，所以给出更大的盒子。 */
  measure(box, spec) {
    const r = spec.len;
    return { x: box.x - r, y: box.y - r, w: box.w + r * 2, h: box.h + r * 2 };
  },

  draw(ctx, box, spec) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    for (let i = 0; i < spec.arms; i += 1) {
      const a = (i / spec.arms) * Math.PI * 2;
      const x = cx + Math.cos(a) * spec.len;
      const y = cy + Math.sin(a) * spec.len;
      ctx.path(`M ${cx} ${cy} L ${x} ${y}`, { stroke: spec.color, lineWidth: spec.width });
    }
  },

  // 能力表：只声明我们真会分派的那一个。分派本身在 B2 的求值器，B1 只做加载期校验。
  actions: [{ name: 'flare', params: { len: 40 }, writes: ['shape'] }],
};
