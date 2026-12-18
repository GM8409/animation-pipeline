// 姿态的纯计算已搬到 runtime/pose.ts（绘画台与剪辑区共用）；这里保留旧入口给既有调用与测试。
export { ikChainFrom, poseAfterDrag, poseAngleAt, solvePoseTo } from '../../../runtime/pose.ts';