import type { FactoryAccount, PlanetFactory } from '@/types/factory'
import { createFactoryState, normalizeFactoryState, storageCap, tickFactory, type TickReport } from './engine'
import { productionWindowOf } from './diagnostics'
import { applyDrops, baseDrops, isElite, rewardFactor, stepBattle } from './waves'
import { tickOutpostCapped } from './outposts'
import { createMarketState, expireOrders, matchMarket, type MarketState } from './market'
import { MARKET_MATCH_INTERVAL } from '@/config/factory/market'
import { createCycleState } from './cycle'
import { createAchievementStats, evaluateAchievements, totalMaterials, type AchievementStats } from './achievements'
import { applyReward, isQuestComplete, type CampaignContext } from './campaign'
import { CAMPAIGN_QUESTS } from '@/config/factory/campaign'
import { ACHIEVEMENT_MAP } from '@/config/factory/achievements'
import { SOLAR_SATELLITE_MAX_COUNT, WAVE_COOLDOWN_MINUTES } from '@/config/factory/balance'
import { addRep, REP_BONUS_DIVISOR, type FactionId, type FreeFleetEvent } from './factions'
import { darkMatterRatePerHour, solarSatellitePower } from './ships'
import { statsHistoryOf } from './statsHistory'
import type { MaterialId } from '@/types/factory'

/**
 * 工厂账户的创建、补全与每秒推进。
 *
 * 这些函数只操作普通对象，不依赖 Pinia / Vue，因此可以同时被单机 `core/engine`
 * 与服务端房间复用。`Player.factory` 是唯一权威状态。
 */

export const createFactoryAccount = (preset: FactoryAccount['preset'] = 'standard'): FactoryAccount => ({
  factory: createFactoryState(preset),
  preset,
  lastTickAt: 0,
  running: true,
  wave: { clearCounts: {}, cooldownUntil: {}, dailyKey: '', battle: null, lastResult: null },
  ships: {},
  outposts: [],
  market: createMarketState(0),
  cycle: createCycleState(),
  campaignClaimed: [],
  campaignReady: [],
  productionRates: {},
  productionMaterialRates: {},
  darkMatter: 0,
  achievements: [],
  achStats: createAchievementStats(),
  factionRep: {},
  blueprintsPurchased: 0,
  freeFleetEvents: [],
  eventCooldownUntil: 0,
  lastActiveAt: 0
})

/** 补全旧对象缺失字段（对新存档是幂等的） */
export const normalizeFactoryAccount = (account: FactoryAccount): FactoryAccount => {
  account.factory = normalizeFactoryState(account.factory)
  if (!account.market || !Array.isArray(account.market.orders)) {
    account.market = createMarketState(account.lastTickAt ?? 0)
  }
  // 旧版挂单曾经预扣资产；新版不预扣。读到旧单时退回资产并移除，避免资产丢失。
  const legacyOrders = account.market.orders.filter(order => order.escrow === undefined)
  for (const order of legacyOrders) {
    if (order.side === 'sell') {
      account.factory.stock[order.material] = (account.factory.stock[order.material] ?? 0) + order.amount
    } else {
      account.market.credit = Math.round((account.market.credit + order.price * order.amount) * 100) / 100
    }
  }
  if (legacyOrders.length > 0) account.market.orders = account.market.orders.filter(order => order.escrow !== undefined)
  if (!Array.isArray(account.market.log)) account.market.log = []
  if (!Array.isArray(account.market.book)) account.market.book = []
  if (!Array.isArray(account.market.notices)) account.market.notices = []
  if (!account.cycle || typeof account.cycle.cycle !== 'number') account.cycle = createCycleState()
  if (!Array.isArray(account.campaignClaimed)) account.campaignClaimed = []
  if (!Array.isArray(account.campaignReady)) account.campaignReady = []
  if (!account.productionRates || typeof account.productionRates !== 'object') account.productionRates = {}
  if (!account.productionMaterialRates || typeof account.productionMaterialRates !== 'object') account.productionMaterialRates = {}
  if (typeof account.darkMatter !== 'number') account.darkMatter = 0
  if (!Array.isArray(account.achievements)) account.achievements = []
  if (!account.achStats || typeof account.achStats.salvagedWreck !== 'number') account.achStats = createAchievementStats()
  if (!account.factionRep || typeof account.factionRep !== 'object') account.factionRep = {}
  if (typeof account.blueprintsPurchased !== 'number') account.blueprintsPurchased = 0
  if (!Array.isArray(account.freeFleetEvents)) account.freeFleetEvents = []
  if (typeof account.eventCooldownUntil !== 'number') account.eventCooldownUntil = 0
  if (typeof account.lastActiveAt !== 'number') account.lastActiveAt = 0
  if (typeof account.lastTickAt !== 'number') account.lastTickAt = 0
  if (typeof account.running !== 'boolean') account.running = true
  if (!account.wave || typeof account.wave !== 'object') {
    account.wave = { clearCounts: {}, cooldownUntil: {}, dailyKey: '', battle: null, lastResult: null }
  }
  if (!Array.isArray(account.outposts)) account.outposts = []
  if (!account.ships || typeof account.ships !== 'object') account.ships = {}
  if ((account.ships['太阳能卫星'] ?? 0) > SOLAR_SATELLITE_MAX_COUNT) account.ships['太阳能卫星'] = SOLAR_SATELLITE_MAX_COUNT
  return account
}

/** 工厂世界时间的只读上下文 */
const contextOf = (account: FactoryAccount) => ({
  now: account.lastTickAt,
  preset: account.preset,
  techs: account.factory.techs,
  infinite: account.factory.infiniteResearch,
  satellitePower: solarSatellitePower(account.ships)
})

/** 读取派系声望 */
export const repOfAccount = (account: FactoryAccount, id: FactionId): number => {
  if (id === 'minersGuild') return account.market.minersGuildRep
  return account.factionRep[id] ?? 0
}

/** 增减派系声望 */
export const addFactionRepAccount = (account: FactoryAccount, id: FactionId, delta: number): void => {
  if (id === 'minersGuild') {
    account.market.minersGuildRep = addRep(account.market.minersGuildRep, delta)
  } else {
    account.factionRep[id] = addRep(account.factionRep[id] ?? 0, delta)
  }
}

/** 每 tick 更新成就累计统计 */
const trackAchievementsAccount = (account: FactoryAccount, report: TickReport, dt: number): void => {
  const stats = account.achStats
  if (!stats.builtMine && account.factory.buildings.some(b => b.type === 'mine')) {
    stats.builtMine = true
  }
  const statuses: string[] = []
  for (const b of account.factory.buildings) {
    if (!b.enabled) continue
    for (const s of b.slots) if (s.recipeId) statuses.push(s.status)
  }
  if (statuses.length > 0 && statuses.every(st => st === 'running')) {
    stats.fullLoadSeconds += dt
  } else {
    stats.fullLoadSeconds = 0
  }
  if (account.factory.powerRatio <= 0.2) {
    stats.undervoltSeen = true
  } else if (stats.undervoltSeen) {
    stats.powerOut = true
  }
  stats.salvagedWreck += report.consumed.rustWreck ?? 0
  if (totalMaterials(account.factory) <= 0) {
    if (stats.bankruptAt === 0) stats.bankruptAt = account.lastTickAt
  } else if (stats.bankruptAt > 0 && account.lastTickAt - stats.bankruptAt > 3600) {
    stats.bankruptAt = 0
  }
}

/** 检查并即时发放成就奖励 */
const checkAchievementsAccount = (account: FactoryAccount): void => {
  const met = evaluateAchievements(
    {
      factory: account.factory,
      outposts: account.outposts,
      cycle: account.cycle.cycle,
      launchCount: account.cycle.launchCount,
      now: account.lastTickAt,
      productionWindow: productionWindowOf(account)
    },
    account.achStats
  )
  for (const id of met) {
    if (account.achievements.includes(id)) continue
    const def = ACHIEVEMENT_MAP[id]
    if (!def) continue
    const rewardAccount = { ships: account.ships, darkMatter: account.darkMatter }
    applyReward(def.reward, account.factory, rewardAccount)
    account.ships = rewardAccount.ships
    account.darkMatter = rewardAccount.darkMatter
    account.achievements.push(id)
  }
}

/**
 * 结算一场已结束的波次：掉落、首通、冷却、成就与锈群声望。
 * 观看模式与自动模式共用；`autoFactor` 为自动模式的 0.8 倍率。
 */
export const settleWaveAccount = (account: FactoryAccount, autoFactor = 1): void => {
  const battle = account.wave.battle
  if (!battle || !battle.finished) return
  const n = battle.wave
  const won = battle.won
  const clear = account.wave.clearCounts[n] ?? 0
  const today = new Date().toISOString().slice(0, 10)
  const dailyBonus = won && clear === 0 && account.wave.dailyKey !== today
  if (won) {
    const rustBonus = 1 + repOfAccount(account, 'rustSwarm') / REP_BONUS_DIVISOR
    const factor = rewardFactor(clear, dailyBonus) * autoFactor * rustBonus
    const drops = baseDrops(n, account.preset)
    const applied = applyDrops(account.factory, drops, factor)
    account.wave.clearCounts[n] = clear + 1
    account.wave.lastResult = { wave: n, won: true, drops: applied }
    if (dailyBonus) account.wave.dailyKey = today
    if (clear >= 1) account.wave.cooldownUntil[n] = Date.now() + WAVE_COOLDOWN_MINUTES * 60 * 1000
    if (isElite(n) && battle.progress === 0) account.achStats.zeroLoss = true
    if (clear === 0) addFactionRepAccount(account, 'rustSwarm', 1)
  } else {
    account.wave.lastResult = { wave: n, won: false, drops: null }
    account.wave.cooldownUntil[n] = Date.now() + WAVE_COOLDOWN_MINUTES * 60 * 1000
  }
  account.wave.battle = null
}

/**
 * 推进工厂账户。固定步长（最多 60 秒），与离线快进共用。
 */
/** 把当前已达成的任务锁存为 ready，避免产能回落导致完成态退回 */
export const syncCampaignReadyAccount = (account: FactoryAccount): void => {
  const ctx: CampaignContext = {
    factory: account.factory,
    clearCounts: account.wave.clearCounts,
    outposts: account.outposts.length,
    routeCapacity: account.outposts.reduce((sum, outpost) => sum + outpost.cargo, 0),
    ships: account.ships,
    cycle: account.cycle.cycle,
    launchCount: account.cycle.launchCount,
    productionWindow: productionWindowOf(account),
    productionRates: account.productionRates,
    productionMaterialRates: account.productionMaterialRates,
    readyQuests: new Set(account.campaignReady)
  }
  for (const quest of CAMPAIGN_QUESTS) {
    if (account.campaignClaimed.includes(quest.id)) continue
    if (!account.campaignReady.includes(quest.id) && isQuestComplete(quest, ctx)) {
      account.campaignReady.push(quest.id)
    }
  }
}

export const tickFactoryAccount = (account: FactoryAccount, seconds: number): void => {
  if (seconds <= 0 || !account.running) return
  let left = seconds
  while (left > 0) {
    const step = Math.min(60, left)
    const report = tickFactory(account.factory, contextOf(account), step)
    const window = productionWindowOf(account)
    window.add(account.factory, report, step)
    account.productionRates = window.snapshotRates()
    account.productionMaterialRates = window.snapshotMaterialRates()
    account.lastTickAt += step
    statsHistoryOf(account).record(account.lastTickAt, step, report, account.factory.powerStats)
    trackAchievementsAccount(account, report, step)

    if (account.wave.battle && !account.wave.battle.finished) {
      const beforeHp = account.wave.battle.hp
      stepBattle(account.factory, account.wave.battle, step)
      account.achStats.rustHpKilled += Math.max(0, beforeHp - account.wave.battle.hp)
      if (account.wave.battle.finished) settleWaveAccount(account)
    }

    for (const op of account.outposts) {
      const result = tickOutpostCapped(op, step)
      if (result.shipped > 0) {
        const cap = storageCap(account.factory)
        account.factory.stock[op.ore] = Math.min(cap, (account.factory.stock[op.ore] ?? 0) + result.shipped)
      }
    }

    const darkMatterRate = darkMatterRatePerHour(account.ships)
    if (darkMatterRate > 0) account.darkMatter += (darkMatterRate * step) / 3600

    if (!account.market.global && account.lastTickAt >= account.market.nextMatchAt) {
      expireOrders(account.market, account.factory, account.lastTickAt)
      matchMarket(account.market, account.factory, account.lastTickAt)
      account.market.nextMatchAt = account.lastTickAt + MARKET_MATCH_INTERVAL
    }

    checkAchievementsAccount(account)
    left -= step
  }
  syncCampaignReadyAccount(account)
}

/** 便于测试/工具：清空生产诊断窗口 */
export const resetFactoryWindow = (account: FactoryAccount): void => {
  productionWindowOf(account).reset()
  account.productionRates = {}
  account.productionMaterialRates = {}
}

/** 提供给 UI 的类型便捷别名 */
export type { PlanetFactory, MarketState, AchievementStats, FreeFleetEvent, MaterialId }
