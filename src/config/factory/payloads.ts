import type { PayloadId } from '@/types/factory'

/** 载荷中文名 */
export const PAYLOAD_NAME: Record<PayloadId, string> = {
  seedPod: '种子舱',
  dataCore: '数据核心',
  industrialSeed: '工业种子',
  cargoPod: '物资舱',
  starChart: '星图阵列'
}

/**
 * 载荷图标 id。
 * 素材目录没有完全同名的载荷图标时，使用同主题素材代替；
 * 仍缺失的会在 FactoryIcon 中回退到 Placeholder。
 */
export const PAYLOAD_ICON: Record<PayloadId, string> = {
  seedPod: 'seedPod',
  dataCore: 'dataCore',
  industrialSeed: 'industrialSeed',
  cargoPod: 'cargoPod',
  starChart: 'starChart'
}
