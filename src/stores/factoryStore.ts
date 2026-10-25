import { defineStore } from 'pinia'
import { useGameStore } from './gameStore'
import type { BuildingId, EquipmentId, FactoryAccount, InfiniteResearchId, LaunchSelection, MaterialId, ModuleType, PowerFuel, PowerMachine, PowerSourceKey, TechId } from '@/types/factory'
import type { CampaignContext } from '@/logic/factory/campaign'
import { ORE_PRESETS } from '@/config/factory/balance'
import type { OrePreset } from '@/config/factory/balance'
import { marketFeeRate } from '@/config/factory/market'
import { marketPrice } from '@/logic/factory/market'
import { productionWindowOf } from '@/logic/factory/diagnostics'
import type { OrderSide } from '@/logic/factory/market'
import type { FactionId, FreeFleetEventType } from '@/logic/factory/factions'
import { OFFLINE_EXTEND_DARK_MATTER } from '@/config/factory/balance'
import { diffReport, offlineCapSeconds, snapshot, type OfflineReport } from '@/logic/factory/offline'
import {
  createFactoryAccount,
  normalizeFactoryAccount,
  tickFactoryAccount
} from '@/logic/factory/account'
import { previewHpAccount, waveCapAccount, waveCooldownLeftAccount, nextAutoWaveAccount } from '@/logic/factory/actions'
import { dispatchCommand } from '@/core/runtime'

/**
 * 工厂 UI 适配层。
 *
 * 权威状态在 `Player.factory`（`FactoryAccount`），由 `core/engine` 的
 * `tickPlayerPhase` 推进。所有改变状态的操作都通过 `dispatchCommand` 进入
 * 命令层，单机与联机共用同一套校验与副作用。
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
      return accountOf()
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
    /** 市场公开订单（联机时含其他玩家；单机回退到自己的挂单） */
    marketBook() {
      const market = accountOf().market
      if (market.book && market.book.length > 0) return market.book
      return market.orders.map(order => ({ ...order, mine: true, ownerName: '我' }))
    },
    cycle() {
      return accountOf().cycle
    },
    campaignClaimed() {
      return accountOf().campaignClaimed
    },
    campaignReady() {
      return accountOf().campaignReady ?? []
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
    /** 距下次撮合的秒数（联机市场的 nextMatchAt 使用墙钟秒） */
    nextMatchIn(): number {
      const account = accountOf()
      const market = account.market
      const wallClock = market.global || market.nextMatchAt > 1_000_000_000
      const now = wallClock ? Date.now() / 1000 : account.lastTickAt
      return Math.max(0, Math.floor(market.nextMatchAt - now))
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
        launchCount: account.cycle.launchCount,
        productionWindow: productionWindowOf(account),
        productionRates: account.productionRates,
        productionMaterialRates: account.productionMaterialRates,
        readyQuests: new Set(account.campaignReady ?? [])
      }
    }
  },
  actions: {
    /** 重置到指定矿石方案（开发/新存档用） */
    reset(preset: OrePreset = 'standard') {
      useGameStore().player.factory = createFactoryAccount(preset)
      this.offlineSeconds = null
      productionWindowOf(useGameStore().player.factory).reset()
    },

    /** 星图 POI 奖励由命令层直接写入 Player.factory，这里不再重复处理 */

    /* ------------------------------ 建筑 / 槽位 ------------------------------ */
    build(type: BuildingId, level = 1) {
      return dispatchCommand({ type: 'factory.build', buildingType: type, level })
    },

    upgrade(instanceId: string) {
      return dispatchCommand({ type: 'factory.upgrade', instanceId })
    },

    demolish(instanceId: string) {
      return dispatchCommand({ type: 'factory.demolish', instanceId })
    },

    assign(instanceId: string, recipeId: string, count: number) {
      return dispatchCommand({ type: 'factory.assign', instanceId, recipeId, count })
    },

    setPriority(material: MaterialId, recipeIds: string[]) {
      return dispatchCommand({ type: 'factory.priority.set', material, recipeIds }).ok
    },

    assignOre(instanceId: string, slotIndex: number, ore: MaterialId | null) {
      return dispatchCommand({ type: 'factory.assignOre', instanceId, slotIndex, ore })
    },

    setSlot(instanceId: string, slotIndex: number, recipeId: string | null) {
      return dispatchCommand({ type: 'factory.setSlot', instanceId, slotIndex, recipeId })
    },

    clearSlot(instanceId: string, slotIndex: number) {
      return dispatchCommand({ type: 'factory.setSlot', instanceId, slotIndex, recipeId: null })
    },

    setModule(instanceId: string, moduleType: ModuleType, count: number) {
      return dispatchCommand({ type: 'factory.setModule', instanceId, moduleType, count })
    },

    setPowerMachine(instanceId: string, slotIndex: number, machine: PowerMachine | null) {
      return dispatchCommand({ type: 'factory.power.machine', instanceId, slotIndex, machine }).ok
    },

    setPowerFuel(instanceId: string, fuel: PowerFuel) {
      return dispatchCommand({ type: 'factory.power.fuel', instanceId, fuel }).ok
    },

    setPowerPriority(order: PowerSourceKey[]) {
      return dispatchCommand({ type: 'factory.power.priority', order }).ok
    },

    batchBuilding(buildingType: BuildingId, action: 'clearSlots' | 'enable' | 'disable') {
      return dispatchCommand({ type: 'factory.building.batch', buildingType, action }).ok
    },

    equip(equipmentId: EquipmentId) {
      return dispatchCommand({ type: 'factory.equipment.equip', equipmentId }).ok
    },

    unequip(equippedId: string) {
      return dispatchCommand({ type: 'factory.equipment.unequip', equippedId }).ok
    },

    saveTemplate(name: string): { ok: boolean; reason?: string } {
      const result = dispatchCommand({ type: 'factory.template.save', name })
      return { ok: result.ok, reason: result.ok ? undefined : result.reason }
    },

    applyTemplate(id: string): boolean {
      return dispatchCommand({ type: 'factory.template.apply', id }).ok
    },

    deleteTemplate(id: string): boolean {
      return dispatchCommand({ type: 'factory.template.delete', id }).ok
    },

    bindTech(instanceId: string, slotIndex: number, techId: TechId | null) {
      return dispatchCommand({ type: 'factory.bindTech', instanceId, slotIndex, techId })
    },

    toggleBuilding(instanceId: string) {
      return dispatchCommand({ type: 'factory.toggle', instanceId })
    },

    toggleCoalMode(instanceId: string) {
      return dispatchCommand({ type: 'factory.toggleCoal', instanceId })
    },

    /* -------------------------------- 市场 -------------------------------- */
    placeOrder(side: OrderSide, material: MaterialId, price: number, amount: number, expiresIn?: number) {
      return dispatchCommand({ type: 'factory.market.place', side, material, price, amount, expiresIn })
    },

    directTrade(side: OrderSide, material: MaterialId, amount: number) {
      return dispatchCommand({ type: 'factory.market.direct', side, material, amount })
    },

    cancelOrder(orderId: string) {
      return dispatchCommand({ type: 'factory.market.cancel', orderId }).ok
    },

    cancelAllOrders() {
      return dispatchCommand({ type: 'factory.market.cancelAll' }).ok
    },

    /* ------------------------------ 舰船 / 前哨 ------------------------------ */
    buildShip(name: string) {
      return dispatchCommand({ type: 'factory.ship.build', name }).ok
    },

    colonize(name: string, ore: MaterialId) {
      return dispatchCommand({ type: 'factory.outpost.colonize', name, ore }).ok
    },

    buildOutpostMine(id: string, levels = 1) {
      return dispatchCommand({ type: 'factory.outpost.buildMine', id, levels }).ok
    },

    buildOutpostWarehouse(id: string) {
      return dispatchCommand({ type: 'factory.outpost.buildWarehouse', id }).ok
    },

    buildOutpostSolar(id: string) {
      return dispatchCommand({ type: 'factory.outpost.buildSolar', id }).ok
    },

    /** 可用货舱容量（只读） */
    totalCargo(): number {
      const account = accountOf()
      return (account.ships['小型货船'] ?? 0) * 600 + (account.ships['大型货船'] ?? 0) * 2500
    },

    assignCargo(id: string, cargo: number) {
      return dispatchCommand({ type: 'factory.outpost.assignCargo', id, cargo }).ok
    },

    /* ------------------------------ 任务 / 派系 ------------------------------ */
    claimReward(questId: string): boolean {
      return dispatchCommand({ type: 'factory.campaign.claim', questId }).ok
    },

    /** 读取派系声望（只读） */
    repOf(id: FactionId): number {
      const account = accountOf()
      if (id === 'minersGuild') return account.market.minersGuildRep
      return account.factionRep[id] ?? 0
    },

    buyBlueprint(): { ok: boolean; price?: number; reason?: string } {
      const result = dispatchCommand({ type: 'factory.faction.buyBlueprint' })
      return { ok: result.ok, price: result.ok ? result.price : undefined, reason: result.ok ? undefined : result.reason }
    },

    useBlueprint(techId: TechId): boolean {
      return dispatchCommand({ type: 'factory.faction.useBlueprint', techId }).ok
    },

    startEvent(type: FreeFleetEventType): { ok: boolean; reason?: string } {
      const result = dispatchCommand({ type: 'factory.faction.startEvent', eventType: type })
      return { ok: result.ok, reason: result.ok ? undefined : result.reason }
    },

    claimEvent(id: string): boolean {
      return dispatchCommand({ type: 'factory.faction.claimEvent', id }).ok
    },

    /* -------------------------------- 离线 -------------------------------- */
    touchActivity() {
      accountOf().lastActiveAt = Date.now()
    },

    checkOffline(): number | null {
      const account = accountOf()
      const now = Date.now()
      const last = account.lastActiveAt || now
      const elapsed = Math.floor((now - last) / 1000)
      // 离线不足/刚好 30 分钟不结算，直接视为连续在线
      if (elapsed <= 1800) {
        account.lastActiveAt = now
        return null
      }
      this.offlineSeconds = elapsed
      return elapsed
    },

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

    dismissOffline() {
      this.offlineSeconds = null
      accountOf().lastActiveAt = Date.now()
    },

    canExtendOffline(): boolean {
      return accountOf().darkMatter >= OFFLINE_EXTEND_DARK_MATTER && (this.offlineSeconds ?? 0) > offlineCapSeconds(0)
    },

    payOfflineExtend(): boolean {
      if (!this.canExtendOffline()) return false
      accountOf().darkMatter -= OFFLINE_EXTEND_DARK_MATTER
      return true
    },

    /* ------------------------------ 发射 / 波次 ------------------------------ */
    launchRocket(selection: LaunchSelection): { ok: boolean; reason?: string } {
      const result = dispatchCommand({ type: 'factory.launch', selection })
      return { ok: result.ok, reason: result.ok ? undefined : result.reason }
    },

    waveCap(): number {
      return waveCapAccount(accountOf())
    },

    previewHp(n: number): number {
      return previewHpAccount(accountOf(), n)
    },

    waveCooldownLeft(n: number): number {
      return waveCooldownLeftAccount(accountOf(), n)
    },

    nextAutoWave(): number | null {
      return nextAutoWaveAccount(accountOf())
    },

    startWave(n: number, overload = false): boolean {
      return dispatchCommand({ type: 'factory.wave.start', wave: n, overload }).ok
    },

    autoWave(n: number): boolean {
      return dispatchCommand({ type: 'factory.wave.auto', wave: n }).ok
    },

    abandonWave() {
      dispatchCommand({ type: 'factory.wave.abandon' })
    },

    /* -------------------------------- 研究 -------------------------------- */
    startResearch(techId: TechId): boolean {
      return dispatchCommand({ type: 'factory.research.start', techId }).ok
    },

    cancelResearch(instanceId: string, slotIndex: number) {
      return dispatchCommand({ type: 'factory.research.cancel', instanceId, slotIndex }).ok
    },

    buyInfinite(id: InfiniteResearchId): boolean {
      return dispatchCommand({ type: 'factory.research.infinite', id }).ok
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
