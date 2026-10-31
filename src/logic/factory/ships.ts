import {
  DARK_MATTER_PER_HARVESTER_PER_HOUR,
  SHIP_COSTS,
  SOLAR_SATELLITE_MAX_COUNT,
  SOLAR_SATELLITE_POWER,
  SPY_SATELLITE_SCAN_BONUS,
  SPY_SATELLITE_SCAN_FLOOR
} from '@/config/factory/balance'

/** 所有货舱可用的舰船总运力 */
export function shipCargoCapacity(ships: Record<string, number>): number {
  let total = 0
  for (const [name, def] of Object.entries(SHIP_COSTS)) {
    total += (ships[name] ?? 0) * def.cargo
  }
  return total
}

/** 太阳能卫星数量增幅：每 10 颗 +5%，最多 +200%（3 倍基础功率）；最多 400 颗计入 */
export function solarSatelliteMultiplier(ships: Record<string, number>): number {
  const count = Math.min(SOLAR_SATELLITE_MAX_COUNT, Math.max(0, ships['太阳能卫星'] ?? 0))
  return 1 + Math.min(2, Math.floor(count / 10) * 0.05)
}

/** 太阳能卫星提供给母星的光电装机，kW；始终朝向恒星，不受昼夜限制 */
export function solarSatellitePower(ships: Record<string, number>): number {
  // 超过 400 颗后不再增加供电，避免太阳能卫星无限膨胀替代所有电源
  const count = Math.min(SOLAR_SATELLITE_MAX_COUNT, Math.max(0, ships['太阳能卫星'] ?? 0))
  return count * SOLAR_SATELLITE_POWER * solarSatelliteMultiplier(ships)
}

/** 暗物质采集船的每小时产量 */
export function darkMatterRatePerHour(ships: Record<string, number>): number {
  return Math.max(0, ships['暗物质采集船'] ?? 0) * DARK_MATTER_PER_HARVESTER_PER_HOUR
}

/** 间谍卫星提供的星图扫描冷却倍率（1 = 无加成） */
export function spyScanCooldownMultiplier(ships: Record<string, number>): number {
  const probes = Math.max(0, ships['间谍卫星'] ?? 0)
  return Math.max(SPY_SATELLITE_SCAN_FLOOR, 1 - probes * SPY_SATELLITE_SCAN_BONUS)
}

/** 战斗舰队的战斗力，与巢穴清剿的 10 点/艘一致 */
export const COMBAT_SHIP_NAMES = [
  '轻型战斗机',
  '重型战斗机',
  '巡洋舰',
  '战列舰',
  '战列巡洋舰',
  '轰炸机',
  '驱逐舰',
  '死星'
]

export function fleetCombatPower(ships: Record<string, number>): number {
  return COMBAT_SHIP_NAMES.reduce((sum, name) => sum + Math.max(0, ships[name] ?? 0) * 10, 0)
}
