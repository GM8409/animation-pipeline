// demo · spark：程序化原型的最小实例（engine:"code"，arch-1.6 H5）
//
// 参数默认值只在这里写一份——proto.json 的 spec 必须是空的（change.log #012）。
// 全部动机是"能被同一个 t 复现"：不读时钟、不读随机、不碰 DOM、不 import 任何东西，
// 所以它只是一眼能看完的三角函数。
//
// 尖刺画在盒子**内**（B5b）：盒子的短边就是直径。
// 早先尖刺长写死 `len: 28`、measure 还把盒子外扩 28——那样 `morph` 改 size 时
// 盒子变了而画面纹丝不动，等于 morph 在 demo 里没有可见面。
export default {
  spec: { arms: 7, width: 3, color: '#ffd166' },

  /** 盒子就是盒子：尖刺不出界，measure 不做外扩。 */
  measure(box) {
    return box;
  },

  draw(ctx, box, spec) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const r = Math.max(spec.width * 2, Math.min(box.w, box.h) / 2 - spec.width);
    for (let i = 0; i < spec.arms; i += 1) {
      const a = (i / spec.arms) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      ctx.path(`M ${cx} ${cy} L ${x} ${y}`, { stroke: spec.color, lineWidth: spec.width });
    }
  },

  // 能力表：只声明我们真会分派的那一个。分派本身在 B2 的求值器，B1 只做加载期校验。
  actions: [{ name: 'flare', params: { len: 40 }, writes: ['shape'] }],
};
