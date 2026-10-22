import { defineStore } from 'pinia'
import { useGameStore } from './gameStore'
import type { BuildingId, FactoryAccount, InfiniteResearchId, MaterialId, ModuleType, TechId } from '@/types/factory'
import {
  addBuilding,
  assignRecipe,
  removeBuilding,
  setModuleCount,
  setOreSlot,
  setSlot,
  storageCap,
  upgradeBuilding
} from '@/logic/factory/engine'
import { ORE_PRESETS, SHIP_COSTS } from '@/config/factory/balance'
import { createBattle, maxWave, stepBattle, waveHp } from '@/logic/factory/waves'
import { INFINITE_RESEARCH, TECH_MAP } from '@/config/factory/techs'
import { createOutpost, MAX_OUTPOSTS } from '@/logic/factory/outposts'
import { marketFeeRate } from '@/config/factory/market'
import {
  cancelAllOrders as cancelAllMarketOrders,
  cancelOrder as cancelMarketOrder,
  marketPrice,
  placeOrder as placeMarketOrder,
  type OrderSide
} from '@/logic/factory/market'
import { productionWindow } from '@/logic/factory/diagnostics'
import { nextCycle, resetFactory, resetMarket } from '@/logic/factory/cycle'
import { QUEST_MAP } from '@/config/factory/campaign'
import { applyReward, isQuestComplete, type CampaignContext } from '@/logic/factory/campaign'
import {
  addRep,
  blueprintPrice,
  BLUEPRINT_TOTAL,
  COUNCIL_REP_PER_DARK_MATTER,
  createEvent,
  EVENT_COOLDOWN_SECONDS,
  EVENT_MAX_ACTIVE,
  FACTION_OTHERS,
  halfRep,
  hasCombatShip,
  REP_BONUS_DIVISOR,
  type FactionId,
  type FreeFleetEvent,
  type FreeFleetEventType
} from '@/logic/factory/factions'
import type { LaunchSelection } from '@/types/factory'
import type { OrePreset } from '@/config/factory/balance'
import { OFFLINE_EXTEND_DARK_MATTER } from '@/config/factory/balance'
import { diffReport, offlineCapSeconds, snapshot, type OfflineReport } from '@/logic/factory/offline'
import {
  createFactoryAccount,
  normalizeFactoryAccount,
  settleWaveAccount,
  tickFactoryAccount
} from '@/logic/factory/account'

/**
 * 工厂 UI 适配层。
 *
 * 权威状态已经移到 `Player.factory`（`FactoryAccount`），由 `core/engine` 的
 * `tickPlayerPhase` 推进。这个 store 只保留离线检测这类纯客户端状态，并把
 * 组件原本使用的 getter / action 转发到账户对象上。
 */
const accountOf = (): FactoryAccount => useGameStore().player.factory

export const useFactoryStore = defineStore('factory', {
  state: () => ({
    /** 检测到的离线秒数（待结算），null = 无待结算（纯客户端状态） */
    offlineSeconds: null as number | null
  }),
  getters: {
    /** 工厂账户（Player.factory 的响应式引用） */
    account(): FactoryAccount {
      return useGameStore().player.factory
    },
    /** 以下 getter 保持组件原有访问路径：store.factory / store.ships / ... */
    factory() {
      return accountOf().factory
    },
    preset() {
      return accountOf().preset
    },
    lastTickAt(): number {
      return accountOf().lastTickAt
    },
    running(): boolean {
      return accountOf().running
    },
    wave() {
      return accountOf().wave
    },
    ships() {
      return accountOf().ships
    },
    outposts() {
      return accountOf().outposts
    },
    market() {
      return accountOf().market
    },
    cycle() {
      return accountOf().cycle
    },
    campaignClaimed() {
      return accountOf().campaignClaimed
    },
    darkMatter(): number {
      return accountOf().darkMatter
    },
    achievements() {
      return accountOf().achievements
    },
    achStats() {
      return accountOf().achStats
    },
    factionRep() {
      return accountOf().factionRep
    },
    blueprintsPurchased(): number {
      return accountOf().blueprintsPurchased
    },
    freeFleetEvents() {
      return accountOf().freeFleetEvents
    },
    eventCooldownUntil(): number {
      return accountOf().eventCooldownUntil
    },
    /** 当前手续费率，随矿业公会声望下降 */
    feeRate(): number {
      return marketFeeRate(accountOf().market.minersGuildRep)
    },
    /** 材料市场参考价 */
    priceOf(): (id: MaterialId) => number {
      const account = accountOf()
      return (id: MaterialId) => marketPrice(account.market, id)
    },
    /** 距下次撮合的秒数 */
    nextMatchIn(): number {
      return Math.max(0, accountOf().market.nextMatchAt - accountOf().lastTickAt)
    },
    /** 战役目标判定上下文 */
    campaignContext(): CampaignContext {
      const account = accountOf()
      return {
        factory: account.factory,
        clearCounts: account.wave.clearCounts,
        outposts: account.outposts.length,
        routeCapacity: account.outposts.reduce((a, o) => a + o.cargo, 0),
        ships: account.ships,
        cycle: account.cycle.cycle,
        launchCount: account.cycle.launchCount
      }
    }
  },
  actions: {
    /** 重置到指定矿石方案 */
    reset(preset: OrePreset = 'standard') {
      useGameStore().player.factory = createFactoryAccount(preset)
      this.offlineSeconds = null
      productionWindow.reset()
    },

    /** 星图 POI 奖励：直接写入工厂仓库（受仓储上限约束） */
    grantMaterials(materials: Partial<Record<MaterialId, number>>) {
      const account = accountOf()
      const cap = storageCap(account.factory)
      for (const [k, v] of Object.entries(materials)) {
        const id = k as MaterialId
        account.factory.stock[id] = Math.min(cap, (account.factory.stock[id] ?? 0) + (v as number))
      }
    },

    /** 舰船建造：装配机以 craft 类别生产零件后在此消耗 */
    buildShip(name: string): boolean {
      const account = accountOf()
      const def = SHIP_COSTS[name]
      if (!def) return false
      const parts: Partial<Record<MaterialId, number>> = {
        hullFrame: def.hull,
        thrusterAssembly: def.thruster,
        weaponAssembly: def.weapon,
        shieldAssembly: def.shield
      }
      for (const [k, v] of Object.entries(parts)) {
        if ((account.factory.stock[k as MaterialId] ?? 0) < (v as number)) return false
      }
      for (const [k, v] of Object.entries(parts)) {
        account.factory.stock[k as MaterialId] = (account.factory.stock[k as MaterialId] ?? 0) - (v as number)
      }
      account.ships[name] = (account.ships[name] ?? 0) + 1
      return true
    },

    /** 建立前哨：消耗一艘殖民船 */
    colonize(name: string, ore: MaterialId): boolean {
      const account = accountOf()
      if (account.outposts.length >= MAX_OUTPOSTS) return false
      if ((account.ships['殖民船'] ?? 0) < 1) return false
      account.ships['殖民船'] = (account.ships['殖民船'] ?? 0) - 1
      account.outposts.push(createOutpost(name, ore, account.preset))
      return true
    },

    /** 前哨建筑：矿井 1 级 = 1 槽 */
    buildOutpostMine(id: string, levels = 1): boolean {
      const account = accountOf()
      const op = account.outposts.find(o => o.id === id)
      if (!op) return false
      const cost = { ironPlate: 20 * levels, stone: 10 * levels }
      for (const [k, v] of Object.entries(cost)) {
        if ((account.factory.stock[k as MaterialId] ?? 0) < (v as number)) return false
      }
      for (const [k, v] of Object.entries(cost)) {
        account.factory.stock[k as MaterialId] = (account.factory.stock[k as MaterialId] ?? 0) - (v as number)
      }
      op.mineSlots += levels
      return true
    },

    buildOutpostWarehouse(id: string): boolean {
      const account = accountOf()
      const op = account.outposts.find(o => o.id === id)
      if (!op) return false
      const cost = { ironPlate: 50, stoneBrick: 20 }
      for (const [k, v] of Object.entries(cost)) {
        if ((account.factory.stock[k as MaterialId] ?? 0) < (v as number)) return false
      }
      for (const [k, v] of Object.entries(cost)) {
        account.factory.stock[k as MaterialId] = (account.factory.stock[k as MaterialId] ?? 0) - (v as number)
      }
      op.warehouseLevel += 1
      return true
    },

    buildOutpostSolar(id: string): boolean {
      const account = accountOf()
      const op = account.outposts.find(o => o.id === id)
      if (!op) return false
      if ((account.factory.stock.solarPanel ?? 0) < 10) return false
      account.factory.stock.solarPanel = (account.factory.stock.solarPanel ?? 0) - 10
      op.solarLevel += 1
      return true
    },

    /** 可用货舱容量 */
    totalCargo(): number {
      return (accountOf().ships['小型货船'] ?? 0) * 600 + (accountOf().ships['大型货船'] ?? 0) * 2500
    },

    assignCargo(id: string, cargo: number): boolean {
      const account = accountOf()
      const op = account.outposts.find(o => o.id === id)
      if (!op) return false
      const used = account.outposts.filter(o => o.id !== id).reduce((a, o) => a + o.cargo, 0)
      const available = this.totalCargo() - used
      op.cargo = Math.max(0, Math.min(cargo, available))
      return true
    },

    build(type: BuildingId, level = 1) {
      return addBuilding(accountOf().factory, type, level)
    },

    upgrade(instanceId: string) {
      return upgradeBuilding(accountOf().factory, instanceId)
    },

    demolish(instanceId: string) {
      return removeBuilding(accountOf().factory, instanceId)
    },

    assign(instanceId: string, recipeId: string, count: number) {
      assignRecipe(accountOf().factory, instanceId, recipeId, count)
    },

    assignOre(instanceId: string, slotIndex: number, ore: MaterialId | null) {
      return setOreSlot(accountOf().factory, instanceId, slotIndex, ore)
    },

    clearSlot(instanceId: string, slotIndex: number) {
      return setSlot(accountOf().factory, instanceId, slotIndex, null)
    },

    setModule(instanceId: string, type: ModuleType, count: number) {
      return setModuleCount(accountOf().factory, instanceId, type, count)
    },

    bindTech(instanceId: string, slotIndex: number, techId: TechId | null) {
      const inst = accountOf().factory.buildings.find(b => b.id === instanceId)
      const slot = inst?.slots[slotIndex]
      if (!slot) return false
      slot.techId = techId ?? undefined
      slot.status = techId ? 'running' : 'idle'
      return true
    },

    toggleBuilding(instanceId: string) {
      const inst = accountOf().factory.buildings.find(b => b.id === instanceId)
      if (!inst) return
      inst.enabled = !inst.enabled
    },

    toggleCoalMode(instanceId: string) {
      const inst = accountOf().factory.buildings.find(b => b.id === instanceId)
      if (!inst) return
      inst.coalMode = !inst.coalMode
    },

    /** 市场挂单：卖单占用仓库，买单冻结星币 */
    placeOrder(side: OrderSide, material: MaterialId, price: number, amount: number) {
      const account = accountOf()
      return placeMarketOrder(account.market, account.factory, side, material, price, amount, account.lastTickAt)
    },

    /** 撤回挂单 */
    cancelOrder(orderId: string) {
      return cancelMarketOrder(accountOf().market, accountOf().factory, orderId)
    },

    /** 撤回全部挂单（周目重置时调用） */
    cancelAllOrders() {
      return cancelAllMarketOrders(accountOf().market, accountOf().factory)
    },

    /** 领取任务奖励：目标须已达成且未领取 */
    claimReward(questId: string): boolean {
      const account = accountOf()
      const quest = QUEST_MAP[questId]
      if (!quest || account.campaignClaimed.includes(questId)) return false
      if (!isQuestComplete(quest, this.campaignContext)) return false
      const rewardAccount = { ships: account.ships, darkMatter: account.darkMatter }
      applyReward(quest.reward, account.factory, rewardAccount)
      account.ships = rewardAccount.ships
      account.darkMatter = rewardAccount.darkMatter
      account.campaignClaimed.push(questId)
      return true
    },

    /** 读取派系声望（矿业公会存于市场状态） */
    repOf(id: FactionId): number {
      const account = accountOf()
      if (id === 'minersGuild') return account.market.minersGuildRep
      return account.factionRep[id] ?? 0
    },

    /** 增减派系声望 */
    addFactionRep(id: FactionId, delta: number) {
      const account = accountOf()
      if (id === 'minersGuild') {
        account.market.minersGuildRep = addRep(account.market.minersGuildRep, delta)
      } else {
        account.factionRep[id] = addRep(account.factionRep[id] ?? 0, delta)
      }
    },

    /** 购买破损蓝图（深核议会） */
    buyBlueprint(): { ok: boolean; price?: number; reason?: string } {
      const account = accountOf()
      const price = blueprintPrice(this.repOf('deepCouncil'))
      if (account.blueprintsPurchased >= BLUEPRINT_TOTAL) return { ok: false, reason: '蓝图已售罄' }
      if (account.darkMatter < price) return { ok: false, reason: '暗物质不足' }
      account.darkMatter -= price
      account.blueprintsPurchased += 1
      account.factory.stock.damagedBlueprint = (account.factory.stock.damagedBlueprint ?? 0) + 1
      this.addFactionRep('deepCouncil', Math.floor(price / COUNCIL_REP_PER_DARK_MATTER))
      return { ok: true, price }
    },

    /** 使用破损蓝图：立即完成一项前置已满足且未完成的科技 */
    useBlueprint(techId: TechId): boolean {
      const account = accountOf()
      if ((account.factory.stock.damagedBlueprint ?? 0) < 1) return false
      const tech = TECH_MAP[techId]
      if (!tech || account.factory.techs.includes(techId)) return false
      if (!tech.requires.every(r => account.factory.techs.includes(r))) return false
      account.factory.stock.damagedBlueprint = (account.factory.stock.damagedBlueprint ?? 0) - 1
      account.factory.techs.push(techId)
      return true
    },

    /** 领取自由舰队事件 */
    startEvent(type: FreeFleetEventType): { ok: boolean; reason?: string } {
      const account = accountOf()
      if (account.freeFleetEvents.length >= EVENT_MAX_ACTIVE) return { ok: false, reason: '同时最多 3 个事件' }
      if (account.lastTickAt < account.eventCooldownUntil) return { ok: false, reason: '领取冷却中' }
      if ((type === 'caravan' || type === 'raid') && !hasCombatShip(account.ships)) {
        return { ok: false, reason: '需要战斗舰' }
      }
      account.eventCooldownUntil = account.lastTickAt + EVENT_COOLDOWN_SECONDS
      const ev = createEvent(type, account.lastTickAt)
      if (type === 'raid') {
        this.grantEventReward(ev)
        return { ok: true }
      }
      account.freeFleetEvents.push(ev)
      return { ok: true }
    },

    /** 领取已完成的自由舰队事件奖励 */
    claimEvent(id: string): boolean {
      const account = accountOf()
      const idx = account.freeFleetEvents.findIndex(e => e.id === id)
      if (idx < 0) return false
      const ev = account.freeFleetEvents[idx]!
      if (account.lastTickAt < ev.doneAt) return false
      account.freeFleetEvents.splice(idx, 1)
      this.grantEventReward(ev)
      return true
    },

    /** 发放事件报酬并结算自由舰队声望 */
    grantEventReward(ev: FreeFleetEvent) {
      const account = accountOf()
      const bonus = 1 + this.repOf('freeFleet') / REP_BONUS_DIVISOR
      for (const [k, v] of Object.entries(ev.reward)) {
        const id = k as MaterialId
        account.factory.stock[id] = (account.factory.stock[id] ?? 0) + Math.round((v as number) * bonus)
      }
      this.addFactionRep('freeFleet', ev.repDelta)
    },

    /** 记录活动时间戳 */
    touchActivity() {
      accountOf().lastActiveAt = Date.now()
    },

    /** 检测离线时长，返回待结算秒数（< 60 秒不结算） */
    checkOffline(): number | null {
      const account = accountOf()
      const now = Date.now()
      const last = account.lastActiveAt || now
      const elapsed = Math.floor((now - last) / 1000)
      if (elapsed < 60) {
        account.lastActiveAt = now
        return null
      }
      this.offlineSeconds = elapsed
      return elapsed
    },

    /** 执行离线结算，返回报告 */
    applyOffline(extendHours = 0): OfflineReport | null {
      const account = accountOf()
      const elapsed = this.offlineSeconds
      if (elapsed == null) return null
      const total = Math.min(elapsed, offlineCapSeconds(extendHours))
      const before = snapshot(account.factory, account.market)
      const wasRunning = account.running
      account.running = true
      tickFactoryAccount(account, total)
      account.running = wasRunning
      const after = snapshot(account.factory, account.market)
      account.lastActiveAt = Date.now()
      this.offlineSeconds = null
      return diffReport(before, after, total)
    },

    /** 放弃离线结算弹窗 */
    dismissOffline() {
      this.offlineSeconds = null
      accountOf().lastActiveAt = Date.now()
    },

    /** 暗物质延长离线结算：消耗暗物质并返回可延长的时长 */
    canExtendOffline(): boolean {
      return accountOf().darkMatter >= OFFLINE_EXTEND_DARK_MATTER && (this.offlineSeconds ?? 0) > offlineCapSeconds(0)
    },

    /** 用暗物质延长离线结算（在 applyOffline 前调用，消耗暗物质） */
    payOfflineExtend(): boolean {
      if (!this.canExtendOffline()) return false
      accountOf().darkMatter -= OFFLINE_EXTEND_DARK_MATTER
      return true
    },

    /**
     * 发射火箭：需火箭 ×1 + 种子舱 ×1，其余载荷可选。
     * 载荷携带判定后按周目重置表处理，周目 +1。
     */
    launchRocket(selection: LaunchSelection): { ok: boolean; reason?: string } {
      const account = accountOf()
      const factory = account.factory
      if ((factory.rockets ?? 0) < 1) return { ok: false, reason: '缺少火箭，需在发射井装配' }
      if ((factory.payloads.seedPod ?? 0) < 1) return { ok: false, reason: '缺少种子舱' }
      if (factory.buildings.length <= 20) account.achStats.minimalLaunch = true
      const carryDataCore = Boolean(selection.tech) && factory.techs.includes(selection.tech!) && (factory.payloads.dataCore ?? 0) >= 1
      const carryIndustrial =
        Boolean(selection.buildingInstanceId) &&
        factory.buildings.some(b => b.id === selection.buildingInstanceId) &&
        (factory.payloads.industrialSeed ?? 0) >= 1
      const carryCargoPod = (factory.payloads.cargoPod ?? 0) >= 1
      // 星图阵列：已发现星系尚未接入工厂存档，暂为占位
      resetMarket(account.market, factory)
      const next = nextCycle(account.cycle.cycle)
      account.factory = resetFactory(factory, account.preset, next, carryCargoPod, {
        tech: carryDataCore ? selection.tech : undefined,
        buildingInstanceId: carryIndustrial ? selection.buildingInstanceId : undefined
      })
      account.outposts = []
      account.wave = { clearCounts: {}, cooldownUntil: {}, dailyKey: '', battle: null, lastResult: null }
      account.campaignClaimed = []
      account.freeFleetEvents = []
      account.eventCooldownUntil = 0
      for (const id of FACTION_OTHERS) account.factionRep[id] = halfRep(account.factionRep[id] ?? 0)
      account.cycle.cycle = next
      account.cycle.launchCount += 1
      productionWindow.reset()
      return { ok: true }
    },

    /** 可挑战的最高波次 */
    waveCap(): number {
      return maxWave(accountOf().factory)
    },

    /** 指定波次的基础 HP（扰动 1、当前周目） */
    previewHp(n: number): number {
      return waveHp(n, 1, accountOf().cycle.cycle)
    },

    waveCooldownLeft(n: number): number {
      return Math.max(0, (accountOf().wave.cooldownUntil[n] ?? 0) - Date.now())
    },

    /** 发起波次，观看模式 */
    startWave(n: number, overload = false): boolean {
      const account = accountOf()
      if (account.wave.battle && !account.wave.battle.finished) return false
      if (n > this.waveCap()) return false
      if (this.waveCooldownLeft(n) > 0) return false
      account.wave.battle = createBattle(account.factory, n, account.cycle.cycle, overload)
      account.wave.lastResult = null
      return true
    },

    /** 自动模式：立即结算，奖励 80% */
    autoWave(n: number): boolean {
      if (!this.startWave(n, false)) return false
      const battle = accountOf().wave.battle
      if (!battle) return false
      let guard = 0
      while (!battle.finished && guard < 100000) {
        stepBattle(accountOf().factory, battle, 1)
        guard++
      }
      if (!battle.finished) return false
      settleWaveAccount(accountOf(), 0.8)
      return true
    },

    /** 结算波次：掉落按首通/重复系数，失败与重复进入冷却 */
    settleWave(autoFactor = 1) {
      settleWaveAccount(accountOf(), autoFactor)
    },

    /** 放弃当前战斗，按失败结算 */
    abandonWave() {
      const battle = accountOf().wave.battle
      if (!battle) return
      battle.finished = true
      battle.won = false
      this.settleWave()
    },

    /** 开始研究：绑定到第一个空闲实验室槽位 */
    startResearch(techId: TechId): boolean {
      const account = accountOf()
      const tech = TECH_MAP[techId]
      if (!tech || account.factory.techs.includes(techId)) return false
      if (!tech.requires.every(r => account.factory.techs.includes(r))) return false
      for (const inst of account.factory.buildings) {
        if (inst.type !== 'lab' || !inst.enabled) continue
        const index = inst.slots.findIndex(s => !s.techId)
        if (index >= 0) {
          this.bindTech(inst.id, index, techId)
          return true
        }
      }
      return false
    },

    cancelResearch(instanceId: string, slotIndex: number) {
      return this.bindTech(instanceId, slotIndex, null)
    },

    /** 无限研究升级：消耗全部六种科技包 */
    buyInfinite(id: InfiniteResearchId): boolean {
      const account = accountOf()
      const meta = INFINITE_RESEARCH.find(x => x.id === id)
      if (!meta) return false
      const level = account.factory.infiniteResearch[id]
      const cost = Math.round(meta.baseCost * Math.pow(meta.growth, level))
      const packs: MaterialId[] = ['automationPack', 'logisticPack', 'chemicalPack', 'militaryPack', 'productionPack', 'utilityPack']
      for (const p of packs) {
        if ((account.factory.stock[p] ?? 0) < cost) return false
      }
      for (const p of packs) account.factory.stock[p] = (account.factory.stock[p] ?? 0) - cost
      account.factory.infiniteResearch[id] = level + 1
      return true
    },

    /** 补全旧对象缺失字段（新存档是幂等的） */
    normalize() {
      normalizeFactoryAccount(accountOf())
    }
  }
})

/** 当前矿石方案的展示信息 */
export function presetInfo(preset: OrePreset) {
  return ORE_PRESETS[preset]
}
