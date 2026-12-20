// 绘画台公共类型：骨引用的最小形状（BatchParent / bone-panel-model 共用）。
//
// 一根被选中的骨。**必须带实例**：骨名只在一份素材内部唯一，两只实例都有 `root` 时
// 光存字符串会让两边一起亮，`pose:root` 也就分不清改的是谁。
export interface BoneRef {
  readonly instance: string;
  readonly bone: string;
}