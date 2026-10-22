import type { FactoryAccount } from '@/types/factory'
import { MATERIAL_IDS } from '@/config/factory/materials'
import { basePrice } from '@/config/factory/market'
import { productionWindowOf } from './diagnostics'

/**
 * 工厂排行榜指标（§9.8）。
 * 产能按最近 60 秒平均秒产 × 基础价，折算成每小时价值；服务端/客户端共用。
 */
export interface FactoryScore {
  /** 产能估值：基础价/小时 */
  production: number
  /** 累计发射次数（跨周目） */
  launchCount: number
  /** 历史最高通过波次 */
  maxWave: number
  /** 当前前哨数量 */
  outposts: number
  /** 当前周目 */
  cycle: number
}

export function factoryScoreOf(account: FactoryAccount): FactoryScore {
  const window = productionWindowOf(account)
  let production = 0
  for (const material of MATERIAL_IDS) {
    production += window.materialRate(material) * basePrice(material)
  }
  const waves = Object.keys(account.wave.clearCounts).map(Number)
  return {
    production: Math.round(production * 3600),
    launchCount: account.cycle.launchCount,
    maxWave: waves.length > 0 ? Math.max(...waves) : 0,
    outposts: account.outposts.length,
    cycle: account.cycle.cycle
  }
}
