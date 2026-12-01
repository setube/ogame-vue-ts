import type {
  BuildingId,
  BuildingInstance,
  EquipmentId,
  FactoryZone,
  InfiniteResearchId,
  MaterialId,
  ModuleType,
  PayloadId,
  PlanetFactory,
  PowerMachine,
  PowerSourceKey,
  RecipeDef,
  Slot,
  SuitTier,
  TechId
} from '@/types/factory'
import {
  BUILDINGS,
  FLUID_CAPACITY,
  FACTORY_GRID_SIZE,
  MAX_LEVEL,
  MAX_INSTANCES,
  MODULE_EFFICIENCY_SAVING,
  MODULE_PRODUCTIVITY_BONUS,
  MODULE_PRODUCTIVITY_POWER,
  MODULE_SPEED_BONUS,
  MODULE_SPEED_POWER,
  OIL_DECAY_FLOOR,
  ORE_PRESETS,
  INITIAL_INFINITE,
  INITIAL_STOCK,
  LAB_RESEARCH_SPEED_PER_LEVEL,
  RESEARCH_UNITS_PER_SLOT,
  DEFAULT_STORAGE,
  BUILDING_LEVEL_SPEED_BONUS,
  NIGHT_SECONDS,
  DAY_SECONDS,
  REACTOR_FUEL_PER_SECOND,
  BOILER_COAL_PER_SECOND,
  BOILER_SOLID_FUEL_PER_SECOND,
  BOILER_GAS_PER_SECOND,
  STEAM_ENGINE_POWER,
  STEAM_ENGINE_WATER_PER_SECOND,
  STEAM_TURBINE_POWER,
  STEAM_TURBINE_WATER_PER_SECOND,
  ACCUMULATOR_OUTPUT_PER_LEVEL,
  MAX_SLOTS_PER_TYPE,
  UPGRADE_MULTIPLIER,
  UPGRADE_MULTIPLIER_POWER,
  UPGRADE_MULTIPLIER_SILO,
  DEMOLISH_REFUND,
  ROCKET_PARTS,
  ROCKET_ASSEMBLY_SECONDS
} from '@/config/factory'
import { MATERIALS, MINEABLE } from '@/config/factory/materials'
import { RECIPE_MAP, RECIPES } from '@/config/factory/recipes'
import { TECH_MAP } from '@/config/factory/techs'
import { equipmentEffects } from './equipment'

/** 引擎外部上下文 */
export interface FactoryContext {
  /** 世界时间，秒。用于昼夜判定 */
  now: number
  /** 矿石开采方案 */
  preset: keyof typeof ORE_PRESETS
  /** 已完成科技，用于速度加成 */
  techs: TechId[]
  /** 无限研究等级 */
  infinite: Record<InfiniteResearchId, number>
  /** 太阳能卫星提供的光电装机（kW），由账户层传入 */
  satellitePower?: number
}

export interface TickReport {
  powerRatio: number
  produced: Partial<Record<MaterialId, number>>
  consumed: Partial<Record<MaterialId, number>>
  researched: TechId[]
}

const emptySlot = (): Slot => ({ recipeId: null, progress: 0, status: 'idle' })

function emptyPowerStats() {
  return {
    thermal: { installed: 0, available: 0, used: 0 },
    solar: { installed: 0, available: 0, used: 0 },
    nuclear: { installed: 0, available: 0, used: 0 },
    demand: 0,
    supplied: 0
  }
}

export const DEFAULT_POWER_PRIORITY: PowerSourceKey[] = ['solar', 'nuclear', 'thermal']

/** 电力优先级补全：只接受三种来源，去重并补齐缺项 */
export function normalizePowerPriority(input: unknown): PowerSourceKey[] {
  const allowed: PowerSourceKey[] = ['solar', 'nuclear', 'thermal']
  const order: PowerSourceKey[] = []
  if (Array.isArray(input)) {
    for (const item of input) {
      if ((allowed as string[]).includes(item) && !order.includes(item as PowerSourceKey)) order.push(item as PowerSourceKey)
    }
  }
  for (const key of DEFAULT_POWER_PRIORITY) if (!order.includes(key)) order.push(key)
  return order
}

/** 新建一份空的工厂状态 */
export function createFactoryState(preset: keyof typeof ORE_PRESETS = 'standard'): PlanetFactory {
  const oreReserve: Partial<Record<MaterialId, number>> = {}
  const def = ORE_PRESETS[preset]
  for (const ore of MINEABLE) {
    const offset = ore === 'uraniumOre' ? def.rareOffset : 1
    oreReserve[ore] = Math.round(def.homeReserve * offset)
  }
  // 油井使用独立原油储量；不足时产量会按剩余比例衰减
  oreReserve.crudeOil = Math.round(def.homeReserve * 0.5)
  return {
    stock: { ...INITIAL_STOCK },
    fluids: {},
    payloads: {},
    equipment: {},
    equipped: [],
    templates: [],
    zones: [],
    buildings: [],
    techs: [],
    infiniteResearch: { ...INITIAL_INFINITE },
    oreReserve,
    oreReserveMax: { ...oreReserve },
    oilExtracted: 0,
    powerRatio: 1,
    powerPriority: ['solar', 'nuclear', 'thermal'],
    powerStats: emptyPowerStats(),
    lifetimeProduced: 0,
    researchProgress: {},
    priority: {},
    rockets: 0,
    unlockedRecipes: [],
    recipeBonus: {},
    moduleSlotBonus: 0
  }
}

/** 存档补全：旧存档缺少的字段填默认值 */
export function normalizeFactoryState(state: PlanetFactory): PlanetFactory {
  const base = createFactoryState('standard')
  const oreReserve = { ...base.oreReserve, ...(state.oreReserve ?? {}) }
  const oreReserveMax = { ...base.oreReserveMax, ...(state.oreReserveMax ?? {}) }
  const buildings = (state.buildings ?? []).map(instance => {
    const def = BUILDINGS[instance.type]
    if (!def) return instance
    if (instance.type === 'lab' && instance.slots.length !== 1) {
      // 旧版实验室按等级生成多个槽位；新规则下一座实验室只有 1 个槽位
      const kept = instance.slots.find(slot => slot.techId) ?? instance.slots[0] ?? emptySlot()
      instance = { ...instance, slots: [kept] }
    }
    if (def.powerSlots && !instance.powerConfigured) {
      // 旧存档的火电/核电建筑没有机械槽概念：一次性补满机械，保持原有供电能力
      instance = {
        ...instance,
        slots: instance.slots.map(slot => ({ ...slot, powerMachine: def.powerSlots })),
        powerConfigured: true
      }
    }
    if (def.powerSlots && instance.type === 'boiler' && !instance.fuelType) {
      instance = { ...instance, fuelType: 'coal' }
    }
    if (!def.canElectrify && def.coalPerSlot) return { ...instance, coalMode: true }
    if (!def.canElectrify) return { ...instance, coalMode: undefined }
    return instance
  })

  // 旧存档没有格子坐标：保留合法且不重复的位置，其余按行优先补到空格
  const placed: BuildingInstance[] = []
  const placedIds = new Set<string>()
  const usedCells = new Set<string>()
  for (const instance of buildings) {
    if (!isInsideGrid(instance.x, instance.y)) continue
    const key = cellKey(instance.x, instance.y)
    if (usedCells.has(key)) continue
    usedCells.add(key)
    placedIds.add(instance.id)
    placed.push(instance)
  }
  for (const instance of buildings) {
    if (placedIds.has(instance.id)) continue
    let assigned: { x: number; y: number } | null = null
    for (let y = 0; y < FACTORY_GRID_SIZE && !assigned; y++) {
      for (let x = 0; x < FACTORY_GRID_SIZE; x++) {
        if (usedCells.has(cellKey(x, y))) continue
        assigned = { x, y }
        break
      }
    }
    if (!assigned) continue
    usedCells.add(cellKey(assigned.x, assigned.y))
    placed.push({ ...instance, x: assigned.x, y: assigned.y })
  }
  const normalizedBuildings = placed.slice(0, MAX_INSTANCES)
  const activeResearch = new Set(
    normalizedBuildings.flatMap(instance => instance.slots.map(slot => slot.techId).filter((id): id is TechId => Boolean(id)))
  )
  const researchProgress: Record<string, number> = { ...(state.researchProgress ?? {}) }
  for (const techId of Object.keys(researchProgress)) {
    if (!activeResearch.has(techId as TechId)) delete researchProgress[techId]
  }
  normalizeZones(state)
  return {
    ...base,
    ...state,
    stock: { ...base.stock, ...state.stock },
    fluids: { ...(state.fluids ?? {}) },
    oreReserve,
    oreReserveMax,
    equipped: state.equipped ?? [],
    templates: state.templates ?? [],
    zones: state.zones ?? [],
    researchProgress,
    priority: state.priority ?? {},
    infiniteResearch: { ...INITIAL_INFINITE, ...(state.infiniteResearch ?? {}) },
    rockets: state.rockets ?? 0,
    unlockedRecipes: state.unlockedRecipes ?? [],
    recipeBonus: state.recipeBonus ?? {},
    moduleSlotBonus: state.moduleSlotBonus ?? 0,
    powerStats: state.powerStats
      ? {
          thermal: { ...emptyPowerStats().thermal, ...state.powerStats.thermal },
          solar: { ...emptyPowerStats().solar, ...state.powerStats.solar },
          nuclear: { ...emptyPowerStats().nuclear, ...state.powerStats.nuclear },
          demand: state.powerStats.demand ?? 0,
          supplied: state.powerStats.supplied ?? 0
        }
      : emptyPowerStats(),
    powerPriority: normalizePowerPriority(state.powerPriority),
    buildings: normalizedBuildings
  }
}

let instanceSeq = 0
function nextId(): string {
  instanceSeq += 1
  return `b${Date.now().toString(36)}${instanceSeq.toString(36)}`
}

export function instanceCount(state: PlanetFactory, type: BuildingId): number {
  return state.buildings.filter(b => b.type === type).length
}

export function cellKey(x: number, y: number): string {
  return `${x},${y}`
}

export function isInsideGrid(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < FACTORY_GRID_SIZE && y < FACTORY_GRID_SIZE
}

/** 当前已占用格子；excludeId 用于移动建筑时忽略自身 */
export function occupiedCells(state: PlanetFactory, excludeId?: string): Set<string> {
  const used = new Set<string>()
  for (const inst of state.buildings) {
    if (inst.id === excludeId) continue
    if (!isInsideGrid(inst.x, inst.y)) continue
    used.add(cellKey(inst.x, inst.y))
  }
  return used
}

/** 按行优先找第一个空格子；格子满返回 null */
export function findFreeCell(state: PlanetFactory, excludeId?: string): { x: number; y: number } | null {
  const used = occupiedCells(state, excludeId)
  for (let y = 0; y < FACTORY_GRID_SIZE; y++) {
    for (let x = 0; x < FACTORY_GRID_SIZE; x++) {
      if (!used.has(cellKey(x, y))) return { x, y }
    }
  }
  return null
}

/** 目标格是否可放置 */
export function canPlaceBuilding(state: PlanetFactory, x: number, y: number, excludeId?: string): boolean {
  if (!isInsideGrid(x, y)) return false
  return !occupiedCells(state, excludeId).has(cellKey(x, y))
}

/** 批量移动：先整体校验，再落位（自动排序/框选移动用） */
export function layoutBuildings(
  state: PlanetFactory,
  placements: Array<{ instanceId: string; x: number; y: number }>
): boolean {
  const byId = new Map(state.buildings.map(inst => [inst.id, inst]))
  const moving = new Set<string>()
  const targetCells = new Set<string>()

  for (const placement of placements) {
    const inst = byId.get(placement.instanceId)
    if (!inst || !isInsideGrid(placement.x, placement.y)) return false
    if (moving.has(inst.id)) return false
    const key = cellKey(placement.x, placement.y)
    if (targetCells.has(key)) return false
    moving.add(inst.id)
    targetCells.add(key)
  }

  // 未参与移动的建筑不能被压住
  for (const inst of state.buildings) {
    if (moving.has(inst.id)) continue
    if (isInsideGrid(inst.x, inst.y) && targetCells.has(cellKey(inst.x, inst.y))) return false
  }

  for (const placement of placements) {
    const inst = byId.get(placement.instanceId)
    if (!inst) return false
    inst.x = placement.x
    inst.y = placement.y
  }
  return true
}

export function totalLevel(state: PlanetFactory, type: BuildingId): number {
  return state.buildings.filter(b => b.type === type && b.enabled).reduce((a, b) => a + b.level, 0)
}

export function slotsOf(level: number, type?: BuildingId): number {
  // 实验室：实例数量决定并行槽位，等级只影响研究速度
  if (type === 'lab') return 1
  return Math.max(1, Math.min(MAX_LEVEL, level))
}

/** 建筑等级带来的额外产能/速度：Lv1 为 1x，之后每级 +20% */
export function buildingLevelSpeed(inst: BuildingInstance): number {
  return 1 + Math.max(0, inst.level - 1) * BUILDING_LEVEL_SPEED_BONUS
}

/** 实验室单槽研究速度倍率（等级 + 速度模块） */
export function labResearchSpeed(inst: BuildingInstance): number {
  const levelBonus = 1 + Math.max(0, inst.level - 1) * LAB_RESEARCH_SPEED_PER_LEVEL
  const moduleBonus = 1 + inst.modules.filter(m => m === 'speed').length * MODULE_SPEED_BONUS
  return levelBonus * moduleBonus
}

export function newCost(type: BuildingId): Partial<Record<MaterialId, number>> {
  return BUILDINGS[type].baseCost
}

function upgradeMultiplier(type: BuildingId): number {
  if (type === 'rocketSilo') return UPGRADE_MULTIPLIER_SILO
  if (BUILDINGS[type].powerPerLevel) return UPGRADE_MULTIPLIER_POWER
  return UPGRADE_MULTIPLIER
}

export function upgradeCost(type: BuildingId, nextLevel: number): Partial<Record<MaterialId, number>> {
  if (nextLevel <= 1) return newCost(type)
  const factor = Math.pow(upgradeMultiplier(type), nextLevel - 1)
  const out: Partial<Record<MaterialId, number>> = {}
  for (const [k, v] of Object.entries(BUILDINGS[type].baseCost)) out[k as MaterialId] = Math.ceil((v as number) * factor)
  return out
}

/** 从当前等级升级到下一级实际需要支付的增量成本 */
export function upgradeDeltaCost(type: BuildingId, currentLevel: number): Partial<Record<MaterialId, number>> {
  if (currentLevel >= MAX_LEVEL) return {}
  const current = currentLevel <= 1 ? newCost(type) : upgradeCost(type, currentLevel)
  const next = upgradeCost(type, currentLevel + 1)
  const delta: Partial<Record<MaterialId, number>> = {}
  for (const [k, v] of Object.entries(next)) {
    const already = (current[k as MaterialId] ?? 0) as number
    delta[k as MaterialId] = Math.max(0, (v as number) - already)
  }
  return delta
}

export function demolishRefund(type: BuildingId, level: number): Partial<Record<MaterialId, number>> {
  const out: Partial<Record<MaterialId, number>> = {}
  for (const [k, v] of Object.entries(BUILDINGS[type].baseCost)) out[k as MaterialId] = Math.floor((v as number) * level * DEMOLISH_REFUND)
  return out
}

function canAfford(state: PlanetFactory, cost: Partial<Record<MaterialId, number>>): boolean {
  return Object.entries(cost).every(([k, v]) => (state.stock[k as MaterialId] ?? 0) >= (v as number))
}

function pay(state: PlanetFactory, cost: Partial<Record<MaterialId, number>>) {
  for (const [k, v] of Object.entries(cost)) {
    const id = k as MaterialId
    state.stock[id] = Math.max(0, (state.stock[id] ?? 0) - (v as number))
  }
}

function gain(state: PlanetFactory, cost: Partial<Record<MaterialId, number>>) {
  for (const [k, v] of Object.entries(cost)) {
    const id = k as MaterialId
    state.stock[id] = (state.stock[id] ?? 0) + (v as number)
  }
}

/** 新建实例 */
let zoneSequence = 0

/** 创建异形区域；mergeInto 存在时把选中格合并到已有区域。 */
export function createZone(
  state: PlanetFactory,
  cells: string[],
  name: string,
  color: string,
  icon?: string,
  mergeInto?: string
): FactoryZone | null {
  const valid = [...new Set(cells.filter(key => {
    const [x = NaN, y = NaN] = key.split(',').map(Number)
    return isInsideGrid(x, y)
  }))]
  if (valid.length === 0) return null
  const zones = (state.zones ??= [])
  const selected = new Set(valid)

  if (mergeInto) {
    const target = zones.find(zone => zone.id === mergeInto)
    if (!target) return null
    target.cells = [...new Set([...target.cells, ...valid])]
    for (const zone of zones) {
      if (zone.id === target.id) continue
      zone.cells = zone.cells.filter(key => !selected.has(key))
    }
    state.zones = zones.filter(zone => zone.cells.length > 0)
    return target
  }

  // 一个格子只归属一个区域；未选择合并时从旧区域中移除被重新划分的格子
  for (const zone of zones) zone.cells = zone.cells.filter(key => !selected.has(key))
  const remaining = zones.filter(zone => zone.cells.length > 0)
  const validIcon = icon && (MATERIALS[icon as MaterialId] || BUILDINGS[icon as BuildingId]) ? icon : undefined
  const zone: FactoryZone = {
    id: `zone-${Date.now().toString(36)}-${zoneSequence += 1}`,
    name: name.trim().slice(0, 24) || (validIcon ? (MATERIALS[validIcon as MaterialId]?.name ?? BUILDINGS[validIcon as BuildingId]?.name ?? `区域 ${remaining.length + 1}`) : `区域 ${remaining.length + 1}`),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#3b82f6',
    icon: validIcon,
    cells: valid.sort()
  }
  state.zones = [...remaining, zone]
  return zone
}

/** 删除区域 */
export function deleteZone(state: PlanetFactory, zoneId: string): boolean {
  if (!state.zones) return false
  const before = state.zones.length
  state.zones = state.zones.filter(zone => zone.id !== zoneId)
  return state.zones.length < before
}

/** 区域单元格清洗：去重、剔除越界、去重跨区域归属 */
export function normalizeZones(state: PlanetFactory): void {
  const seen = new Set<string>()
  const result: FactoryZone[] = []
  for (const zone of state.zones ?? []) {
    const cells: string[] = []
    for (const key of zone.cells ?? []) {
      const [x = NaN, y = NaN] = key.split(',').map(Number)
      if (!isInsideGrid(x, y) || seen.has(key)) continue
      seen.add(key)
      cells.push(key)
    }
    if (cells.length === 0) continue
    result.push({
      id: String(zone.id || `zone-${result.length + 1}`),
      name: String(zone.name || `区域 ${result.length + 1}`).slice(0, 24),
      color: /^#[0-9a-f]{6}$/i.test(String(zone.color)) ? zone.color : '#3b82f6',
      icon: zone.icon && (MATERIALS[zone.icon as MaterialId] || BUILDINGS[zone.icon as BuildingId]) ? zone.icon : undefined,
      cells: cells.sort()
    })
  }
  state.zones = result
}

export function addBuilding(
  state: PlanetFactory,
  type: BuildingId,
  level = 1,
  x?: number,
  y?: number
): BuildingInstance | null {
  const def = BUILDINGS[type]
  if (!def.defaultUnlocked && (!def.unlockedBy || !state.techs.includes(def.unlockedBy))) return null
  if (state.buildings.length >= MAX_INSTANCES) return null
  const position = x !== undefined && y !== undefined ? { x, y } : findFreeCell(state)
  if (!position || !canPlaceBuilding(state, position.x, position.y)) return null
  const cost = level <= 1 ? newCost(type) : upgradeCost(type, level)
  if (!canAfford(state, cost)) return null
  pay(state, cost)
  const slots = Array.from({ length: slotsOf(level, type) }, emptySlot)
  const instance: BuildingInstance = {
    id: nextId(),
    type,
    level,
    enabled: true,
    slots,
    modules: [],
    x: position.x,
    y: position.y,
    coalMode: !def.canElectrify && Boolean(def.coalPerSlot) ? true : undefined,
    powerConfigured: Boolean(def.powerSlots),
    fuelType: type === 'boiler' ? 'coal' : undefined
  }
  state.buildings.push(instance)
  return instance
}

export interface BatchBuildStats {
  built: number
  skipped: number
}

/** 一次命令在多个空格建造同一种建筑；已占用/材料不足/越界的格子跳过 */
export function buildBuildingsAt(
  state: PlanetFactory,
  type: BuildingId,
  cells: Array<{ x: number; y: number }>,
  level = 1
): BatchBuildStats {
  let built = 0
  let skipped = 0
  const seen = new Set<string>()
  for (const cell of cells) {
    const key = cellKey(cell.x, cell.y)
    if (seen.has(key)) {
      skipped += 1
      continue
    }
    seen.add(key)
    if (addBuilding(state, type, level, cell.x, cell.y)) built += 1
    else skipped += 1
  }
  return { built, skipped }
}

/** 免费追加一座建筑实例（任务奖励用，不扣成本，受全星球实例数上限约束） */
export function grantBuilding(state: PlanetFactory, type: BuildingId, level = 1, x?: number, y?: number): boolean {  if (state.buildings.length >= MAX_INSTANCES) return false
  const position = x !== undefined && y !== undefined ? { x, y } : findFreeCell(state)
  if (!position || !canPlaceBuilding(state, position.x, position.y)) return false
  const slots = Array.from({ length: slotsOf(level, type) }, emptySlot)
  state.buildings.push({
    id: nextId(),
    type,
    level,
    enabled: true,
    slots,
    modules: [],
    x: position.x,
    y: position.y,
    coalMode: !BUILDINGS[type].canElectrify && Boolean(BUILDINGS[type].coalPerSlot) ? true : undefined,
    powerConfigured: Boolean(BUILDINGS[type].powerSlots),
    fuelType: type === 'boiler' ? 'coal' : undefined
  })
  return true
}

/** 任务奖励：提升指定建筑等级（优先加到最高实例，无实例则新建），不扣成本 */
export function upgradeBuildingFree(state: PlanetFactory, type: BuildingId, levels: number): void {
  const list = state.buildings.filter(b => b.type === type).sort((a, b) => b.level - a.level)
  const target = list[0]
  if (!target) {
    grantBuilding(state, type, Math.min(MAX_LEVEL, Math.max(1, levels + 1)))
    return
  }
  target.level = Math.min(MAX_LEVEL, target.level + levels)
  while (target.type !== 'lab' && target.slots.length < slotsOf(target.level, target.type)) target.slots.push(emptySlot())
}

/** 配方是否已解锁：默认解锁、科技解锁或任务解锁 */
export function isRecipeUnlocked(state: PlanetFactory, recipeId: string): boolean {
  const recipe = RECIPE_MAP[recipeId]
  if (!recipe) return false
  if (!recipe.unlockedBy) return true
  return state.techs.includes(recipe.unlockedBy) || (state.unlockedRecipes?.includes(recipeId) ?? false)
}

/** 升级实例，成本为增量（目标等级成本 - 当前等级成本） */
export function upgradeBuilding(state: PlanetFactory, instanceId: string): boolean {
  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst || inst.level >= MAX_LEVEL) return false
  const type = inst.type
  const delta = upgradeDeltaCost(type, inst.level)
  if (!canAfford(state, delta)) return false
  pay(state, delta)
  inst.level += 1
  if (inst.type !== 'lab') {
    while (inst.slots.length < slotsOf(inst.level, inst.type)) inst.slots.push(emptySlot())
  }
  return true
}

/** 拆除实例，返还一半基础成本 */
export function removeBuilding(state: PlanetFactory, instanceId: string): boolean {
  const idx = state.buildings.findIndex(b => b.id === instanceId)
  if (idx < 0) return false
  const inst = state.buildings[idx]!
  gain(state, demolishRefund(inst.type, inst.level))
  const moduleCount: Record<ModuleType, MaterialId> = {
    speed: 'speedModule',
    productivity: 'productivityModule',
    efficiency: 'efficiencyModule'
  }
  for (const m of inst.modules) state.stock[moduleCount[m]] = (state.stock[moduleCount[m]] ?? 0) + 1
  state.buildings.splice(idx, 1)
  return true
}

/** 移动单座建筑到指定格子 */
export function moveBuilding(state: PlanetFactory, instanceId: string, x: number, y: number): boolean {
  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst || !canPlaceBuilding(state, x, y, instanceId)) return false
  inst.x = x
  inst.y = y
  return true
}

/** 交换两座建筑的位置（画布拖拽到已占用格时使用） */
export function swapBuildingPositions(state: PlanetFactory, firstId: string, secondId: string): boolean {
  if (firstId === secondId) return false
  const first = state.buildings.find(b => b.id === firstId)
  const second = state.buildings.find(b => b.id === secondId)
  if (!first || !second) return false
  const x = first.x
  const y = first.y
  first.x = second.x
  first.y = second.y
  second.x = x
  second.y = y
  return true
}

export type BuildingBatchAction = 'enable' | 'disable' | 'clearSlots' | 'demolish'

/** 对一组实例执行批量操作；返回实际处理的实例数 */
export function batchBuildings(state: PlanetFactory, ids: string[], action: BuildingBatchAction): number {
  const validIds = [...new Set(ids)].filter(id => state.buildings.some(inst => inst.id === id))
  if (validIds.length === 0) return 0

  if (action === 'demolish') {
    for (const id of validIds) removeBuilding(state, id)
    return validIds.length
  }

  for (const id of validIds) {
    const inst = state.buildings.find(building => building.id === id)
    if (!inst) continue
    if (action === 'enable') {
      inst.enabled = true
      continue
    }
    if (action === 'disable') {
      inst.enabled = false
      continue
    }
    for (const slot of inst.slots) {
      if (slot.techId) delete state.researchProgress[slot.techId]
      slot.recipeId = null
      slot.powerMachine = undefined
      slot.techId = undefined
      slot.outputItem = undefined
      slot.progress = 0
      slot.productivityCarry = 0
      slot.status = 'idle'
    }
  }
  return validIds.length
}

/** 分配槽位配方 */
export function setSlot(state: PlanetFactory, instanceId: string, slotIndex: number, recipeId: string | null): boolean {
  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst || slotIndex < 0 || slotIndex >= inst.slots.length) return false
  const slot = inst.slots[slotIndex]!
  if (slot.recipeId === recipeId) return true
  if (recipeId !== null) {
    const recipe = RECIPE_MAP[recipeId]
    if (!recipe) return false
    const def = BUILDINGS[inst.type]
    if (def.categories.length && !def.categories.includes(recipe.category)) return false
    if (!def.categories.length) return false
    if (!isRecipeUnlocked(state, recipeId)) return false
  }
  slot.recipeId = recipeId
  slot.progress = 0
  slot.status = recipeId ? 'running' : 'idle'
  return true
}

/** 采掘建筑是否允许指定矿种（铀矿需要核能科技） */
export function isOreAllowedForBuilding(state: PlanetFactory, type: string, ore: MaterialId | null): boolean {
  if (ore === null) return true
  if (type === 'waterPump') return ore === 'water'
  if (type === 'oilWell') return ore === 'crudeOil'
  if (type === 'ventValve') return Boolean(MATERIALS[ore]?.fluid)
  if (type !== 'mine') return false
  if (!MINEABLE.includes(ore)) return false
  if (ore === 'uraniumOre' && !state.techs.includes('nuclear')) return false
  return true
}

/** 采掘建筑指定矿种 */
export function setOreSlot(state: PlanetFactory, instanceId: string, slotIndex: number, ore: MaterialId | null): boolean {
  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst) return false
  const def = BUILDINGS[inst.type]
  if (!def.yieldPerSlot && inst.type !== 'ventValve') return false
  if (!isOreAllowedForBuilding(state, inst.type, ore)) return false
  const slot = inst.slots[slotIndex]
  if (!slot) return false
  slot.recipeId = ore
  slot.progress = 0
  slot.status = ore ? 'running' : 'idle'
  return true
}

export interface SlotConfigSnapshot {
  recipeId: string | null
  powerMachine?: PowerMachine | null
}

export interface BatchConfigStats {
  buildings: number
  slots: number
  skipped: number
}

export function batchUpgradeBuildings(state: PlanetFactory, ids: string[]): BatchConfigStats {
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  for (const id of [...new Set(ids)]) {
    if (upgradeBuilding(state, id)) {
      stats.buildings += 1
      stats.slots += 1
    } else {
      stats.skipped += 1
    }
  }
  return stats
}

export function batchSetRecipe(
  state: PlanetFactory,
  ids: string[],
  recipeId: string,
  slotMode: 'all' | 'empty'
): BatchConfigStats {
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  const recipe = RECIPE_MAP[recipeId]
  if (!recipe) return stats
  for (const id of [...new Set(ids)]) {
    const target = state.buildings.find(inst => inst.id === id)
    if (!target) continue
    const def = BUILDINGS[target.type]
    if (!def.categories.includes(recipe.category)) {
      stats.skipped += 1
      continue
    }
    let changed = false
    for (let index = 0; index < target.slots.length; index += 1) {
      if (slotMode === 'empty' && target.slots[index]!.recipeId !== null) continue
      if (setSlot(state, id, index, recipeId)) {
        stats.slots += 1
        changed = true
      } else {
        stats.skipped += 1
      }
    }
    if (changed) stats.buildings += 1
  }
  return stats
}

export function batchSetOre(state: PlanetFactory, ids: string[], ore: MaterialId | null): BatchConfigStats {
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  for (const id of [...new Set(ids)]) {
    const target = state.buildings.find(inst => inst.id === id)
    if (!target) continue
    const def = BUILDINGS[target.type]
    if (!def.yieldPerSlot && target.type !== 'ventValve') {
      stats.skipped += 1
      continue
    }
    let changed = false
    for (let index = 0; index < target.slots.length; index += 1) {
      if (setOreSlot(state, id, index, ore)) {
        stats.slots += 1
        changed = true
      } else {
        stats.skipped += 1
      }
    }
    if (changed) stats.buildings += 1
  }
  return stats
}

export function batchSetModules(
  state: PlanetFactory,
  ids: string[],
  type: ModuleType,
  count: number
): BatchConfigStats {
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  for (const id of [...new Set(ids)]) {
    const target = state.buildings.find(inst => inst.id === id)
    if (!target || !BUILDINGS[target.type].moduleSlots) {
      stats.skipped += 1
      continue
    }
    if (setModuleCount(state, id, type, count)) {
      stats.buildings += 1
      stats.slots += Math.max(0, count)
    } else {
      stats.skipped += 1
    }
  }
  return stats
}

/** 一次命令交换多个建筑的位置；所有目标格必须被非移动建筑占用 */
export function swapBuildingGroups(
  state: PlanetFactory,
  placements: Array<{ instanceId: string; x: number; y: number }>
): BatchConfigStats {
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  const moving = new Set(placements.map(item => item.instanceId))
  if (moving.size !== placements.length) return stats
  const pairs: Array<{ movingId: string; occupantId: string }> = []
  const targetCells = new Set<string>()
  for (const placement of placements) {
    if (!isInsideGrid(placement.x, placement.y)) return stats
    const key = cellKey(placement.x, placement.y)
    if (targetCells.has(key)) return stats
    targetCells.add(key)
    const occupant = state.buildings.find(inst => inst.x === placement.x && inst.y === placement.y)
    if (!occupant || moving.has(occupant.id)) return stats
    pairs.push({ movingId: placement.instanceId, occupantId: occupant.id })
  }
  for (const pair of pairs) {
    if (!swapBuildingPositions(state, pair.movingId, pair.occupantId)) return stats
    stats.buildings += 1
  }
  stats.slots = stats.buildings * 2
  return stats
}

/**
 * 一次命令把完整槽位配置应用到多座同类型建筑。
 * 用于右键复制/粘贴和批量配置，避免逐槽位派发命令造成卡顿和部分生效。
 */
export function applyConfigToBuildings(
  state: PlanetFactory,
  ids: string[],
  type: BuildingId,
  slots: SlotConfigSnapshot[]
): BatchConfigStats {
  const unique = [...new Set(ids)]
  const stats: BatchConfigStats = { buildings: 0, slots: 0, skipped: 0 }
  for (const id of unique) {
    const target = state.buildings.find(inst => inst.id === id)
    if (!target || target.type !== type) continue
    const def = BUILDINGS[type]
    let changed = false
    const count = Math.min(slots.length, target.slots.length)
    for (let index = 0; index < count; index += 1) {
      const from = slots[index]!
      const to = target.slots[index]!
      let applied = false
      if (from.recipeId) {
        applied = def.yieldPerSlot || type === 'ventValve' ? setOreSlot(state, id, index, from.recipeId as MaterialId) : setSlot(state, id, index, from.recipeId)
      } else if (to.recipeId !== null) {
        applied = def.yieldPerSlot || type === 'ventValve' ? setOreSlot(state, id, index, null) : setSlot(state, id, index, null)
      }
      if (applied) {
        changed = true
        stats.slots += 1
      } else if (from.recipeId || to.recipeId !== null) {
        stats.skipped += 1
      }
      if (def.powerSlots && from.powerMachine !== undefined) {
        to.powerMachine = from.powerMachine ?? undefined
        to.recipeId = null
        changed = true
        stats.slots += 1
      }
    }
    if (changed) stats.buildings += 1
  }
  return stats
}

/** 批量把某配方的槽位分配到指定数量，不影响其他配方已占用的槽位 */
export function assignRecipe(state: PlanetFactory, instanceId: string, recipeId: string, count: number): void {  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst) return
  const target = Math.max(0, Math.min(count, inst.slots.length))
  const owned = inst.slots.filter(s => s.recipeId === recipeId).length

  if (target > owned) {
    let need = target - owned
    for (let i = 0; i < inst.slots.length && need > 0; i++) {
      const cur = inst.slots[i]!
      if (cur.recipeId === null) {
        setSlot(state, instanceId, i, recipeId)
        need--
      }
    }
  } else if (target < owned) {
    let drop = owned - target
    for (let i = inst.slots.length - 1; i >= 0 && drop > 0; i--) {
      if (inst.slots[i]!.recipeId === recipeId) {
        setSlot(state, instanceId, i, null)
        drop--
      }
    }
  }
}

/** 装配 / 拆除模块 */
export function setModuleCount(state: PlanetFactory, instanceId: string, type: ModuleType, count: number): boolean {
  const inst = state.buildings.find(b => b.id === instanceId)
  if (!inst) return false
  const def = BUILDINGS[inst.type]
  if (!def.moduleSlots) return false
  const capacity =
    Math.floor(inst.level / 4) +
    (state.techs.includes('robotLogistics') ? 1 : 0) +
    (state.moduleSlotBonus ?? 0) +
    equipmentEffects(state).moduleSlots
  const current = inst.modules.filter(m => m === type).length
  const target = Math.max(0, Math.min(capacity - (inst.modules.length - current), count))
  if (target === current) return true
  const material: MaterialId = type === 'speed' ? 'speedModule' : type === 'productivity' ? 'productivityModule' : 'efficiencyModule'
  if (target > current) {
    const need = target - current
    if ((state.stock[material] ?? 0) < need) return false
    state.stock[material] = (state.stock[material] ?? 0) - need
    for (let i = 0; i < need; i++) inst.modules.push(type)
  } else {
    const drop = current - target
    for (let i = 0; i < drop; i++) inst.modules.splice(inst.modules.indexOf(type), 1)
    state.stock[material] = (state.stock[material] ?? 0) + drop
  }
  return true
}

/** 仓库单种上限 */
export function storageCap(state: PlanetFactory): number {
  return DEFAULT_STORAGE + totalLevel(state, 'warehouse') * (BUILDINGS.warehouse.storagePerLevel ?? 5000)
}

/** 流体单种上限（基础 + 流体储罐） */
export function fluidCap(state?: PlanetFactory): number {
  let cap = FLUID_CAPACITY
  if (state) {
    for (const building of state.buildings) {
      if (!building.enabled || building.type !== 'fluidTank') continue
      cap += (BUILDINGS.fluidTank.fluidCapacityPerLevel ?? 0) * building.level
    }
  }
  return cap
}

/** 流体吞吐：物流塔与相关科技提高炼油/化工中的流体处理速度 */
export function fluidThroughput(state: PlanetFactory): number {
  let throughput = 100 + totalLevel(state, 'logisticsTower') * (BUILDINGS.logisticsTower.fluidThroughputPerLevel ?? 40)
  if (state.techs.includes('advancedLogistics')) throughput *= 1.25
  if (state.techs.includes('robotLogistics')) throughput *= 1.25
  return throughput
}

/** 各电源实际消耗的资源，用于按调度比例返还备用部分 */
interface SourceConsumption {
  water: number
  coal: number
  solidFuel: number
  petroleumGas: number
  nuclearFuelCell: number
  depletedNuclearFuelCell: number
}

const emptySourceConsumption = (): SourceConsumption => ({
  water: 0,
  coal: 0,
  solidFuel: 0,
  petroleumGas: 0,
  nuclearFuelCell: 0,
  depletedNuclearFuelCell: 0
})

/** 电力：按资源支持计算各来源装机/可用容量，实际燃料在调度后结算 */
function powerSources(state: PlanetFactory, ctx: FactoryContext, dt: number) {
  const stats = emptyPowerStats()
  const consumed: Record<'thermal' | 'nuclear', SourceConsumption> = {
    thermal: emptySourceConsumption(),
    nuclear: emptySourceConsumption()
  }
  const satellitePower = Math.max(0, ctx.satellitePower ?? 0)
  stats.solar.installed += satellitePower
  // 太阳能卫星始终朝向恒星，不受星球昼夜影响
  stats.solar.available += satellitePower
  for (const b of state.buildings) {
    if (!b.enabled) continue
    const def = BUILDINGS[b.type]
    if (b.type === 'solarArray') {
      const installed = (def.powerPerLevel ?? 0) * b.level
      stats.solar.installed += installed
      const phase = ctx.now % DAY_SECONDS
      if (phase < DAY_SECONDS - NIGHT_SECONDS) stats.solar.available += installed
      continue
    }
    if (!def.powerSlots) continue
    const source = b.type === 'boiler' ? 'thermal' : b.type === 'nuclearReactor' ? 'nuclear' : null
    if (!source) continue
    const machine = def.powerSlots
    const perMachine = def.powerPerMachine ?? (source === 'thermal' ? STEAM_ENGINE_POWER : STEAM_TURBINE_POWER)
    const waterPerMachine = def.waterPerMachine ?? (source === 'thermal' ? STEAM_ENGINE_WATER_PER_SECOND : STEAM_TURBINE_WATER_PER_SECOND)
    for (const slot of b.slots) {
      if (slot.powerMachine !== machine) {
        slot.status = 'idle'
        continue
      }
      stats[source].installed += perMachine
      const waterNeed = waterPerMachine * dt
      if ((state.fluids.water ?? 0) < waterNeed) {
        slot.status = 'starved'
        continue
      }
      if (b.type === 'boiler') {
        const fuel = b.fuelType ?? 'coal'
        const fuelNeed =
          fuel === 'petroleumGas' ? BOILER_GAS_PER_SECOND * dt : fuel === 'solidFuel' ? BOILER_SOLID_FUEL_PER_SECOND * dt : BOILER_COAL_PER_SECOND * dt
        const hasFuel = fuel === 'petroleumGas' ? (state.fluids.petroleumGas ?? 0) >= fuelNeed : (state.stock[fuel] ?? 0) >= fuelNeed
        if (!hasFuel) {
          slot.status = 'starved'
          continue
        }
        state.fluids.water = (state.fluids.water ?? 0) - waterNeed
        consumed.thermal.water += waterNeed
        if (fuel === 'petroleumGas') {
          state.fluids.petroleumGas = (state.fluids.petroleumGas ?? 0) - fuelNeed
          consumed.thermal.petroleumGas += fuelNeed
        } else if (fuel === 'solidFuel') {
          state.stock.solidFuel = (state.stock.solidFuel ?? 0) - fuelNeed
          consumed.thermal.solidFuel += fuelNeed
        } else {
          state.stock.coal = (state.stock.coal ?? 0) - fuelNeed
          consumed.thermal.coal += fuelNeed
        }
      } else {
        const fuelNeed = REACTOR_FUEL_PER_SECOND * dt
        if ((state.stock.nuclearFuelCell ?? 0) < fuelNeed) {
          slot.status = 'starved'
          continue
        }
        state.fluids.water = (state.fluids.water ?? 0) - waterNeed
        state.stock.nuclearFuelCell = (state.stock.nuclearFuelCell ?? 0) - fuelNeed
        state.stock.depletedNuclearFuelCell = (state.stock.depletedNuclearFuelCell ?? 0) + fuelNeed
        consumed.nuclear.water += waterNeed
        consumed.nuclear.nuclearFuelCell += fuelNeed
        consumed.nuclear.depletedNuclearFuelCell += fuelNeed
      }
      stats[source].available += perMachine
      slot.status = 'running'
    }
  }
  return { stats, consumed }
}

/** 按实际调度比例返还备用电站的燃料，并把未调度机械标为备用 */
function settlePowerConsumption(
  state: PlanetFactory,
  power: ReturnType<typeof emptyPowerStats>,
  consumed: Record<'thermal' | 'nuclear', SourceConsumption>,
  unmet: number
): void {
  for (const source of ['thermal', 'nuclear'] as const) {
    const stat = power[source]
    const dispatched = stat.available > 0 ? Math.min(1, stat.used / stat.available) : 0
    const unused = Math.max(0, 1 - dispatched)
    const usedPercent = dispatched
    const c = consumed[source]
    if (unused > 0) {
      state.fluids.water = (state.fluids.water ?? 0) + c.water * unused
      if (source === 'thermal') {
        state.stock.coal = (state.stock.coal ?? 0) + c.coal * unused
        state.stock.solidFuel = (state.stock.solidFuel ?? 0) + c.solidFuel * unused
        state.fluids.petroleumGas = (state.fluids.petroleumGas ?? 0) + c.petroleumGas * unused
      } else {
        state.stock.nuclearFuelCell = (state.stock.nuclearFuelCell ?? 0) + c.nuclearFuelCell * unused
        state.stock.depletedNuclearFuelCell = Math.max(0, (state.stock.depletedNuclearFuelCell ?? 0) - c.depletedNuclearFuelCell * unused)
      }
    }
    if (usedPercent >= 0.999) continue
    for (const inst of state.buildings) {
      const isThermal = inst.type === 'boiler'
      const isNuclear = inst.type === 'nuclearReactor'
      if ((source === 'thermal' && !isThermal) || (source === 'nuclear' && !isNuclear)) continue
      for (const slot of inst.slots) {
        if (!slot.powerMachine) continue
        if (stat.used <= 0) {
          // 高优先级电源已满足负载：这些机械只是备用，不是断料
          slot.status = unmet > 0 ? 'starved' : 'standby'
        } else if (slot.status === 'starved' && unmet <= 0) {
          slot.status = 'standby'
        }
      }
    }
  }
}

/** 蓄电器容量，MJ */
function accumulatorCapacity(state: PlanetFactory): number {
  let cap = 0
  for (const b of state.buildings) {
    if (!b.enabled || b.type !== 'accumulatorBank') continue
    cap += (BUILDINGS.accumulatorBank.capacityPerLevel ?? 5) * b.level
  }
  return cap
}

/** 蓄电阵列夜间最大放电功率，kW */
function accumulatorOutput(state: PlanetFactory): number {
  let output = 0
  for (const b of state.buildings) {
    if (!b.enabled || b.type !== 'accumulatorBank') continue
    output += ACCUMULATOR_OUTPUT_PER_LEVEL * b.level
  }
  return output
}

/** 单个槽位的“有效电力需求”：断料/堵塞/停用不计入，空槽不计入 */
export function slotPowerDemand(state: PlanetFactory, inst: BuildingInstance, slot: Slot): number {
  if (!inst.enabled) return 0
  if (slot.status === 'starved' || slot.status === 'blocked') return 0
  const def = BUILDINGS[inst.type]
  if (inst.type === 'lab') {
    return state.techs.includes('power') && slot.techId ? (def.powerPerSlot ?? 0) * buildingLevelSpeed(inst) : 0
  }
  if (!slot.recipeId) return 0
  if (def.categories.length) {
    const recipe = RECIPE_MAP[slot.recipeId]
    return recipe ? slotEnergy(inst, recipe) : 0
  }
  return def.yieldPerSlot && !inst.coalMode ? (def.powerPerSlot ?? 0) * buildingLevelSpeed(inst) : 0
}

/** 整座建筑的有效电力需求（只统计当前真正需要电的槽位） */
export function buildingPowerDemand(state: PlanetFactory, inst: BuildingInstance): number {
  if (!inst.enabled) return 0
  let demand = 0
  for (const slot of inst.slots) demand += slotPowerDemand(state, inst, slot)
  return demand
}

/** 槽位能耗（含模块） */
function slotEnergy(inst: BuildingInstance, recipe: RecipeDef): number {
  const def = BUILDINGS[inst.type]
  // 纯燃煤建筑没有电力需求；可燃煤可电驱建筑只有切到燃煤时才免除电力
  if (def.coalPerSlot && (!def.canElectrify || inst.coalMode)) return 0
  let energy = recipe.energy > 0 ? recipe.energy : def.powerPerSlot ?? 0
  energy *= buildingLevelSpeed(inst)
  const speedMods = inst.modules.filter(m => m === 'speed').length
  const productivityMods = inst.modules.filter(m => m === 'productivity').length
  const efficiencyMods = inst.modules.filter(m => m === 'efficiency').length
  energy *= 1 + speedMods * MODULE_SPEED_POWER + productivityMods * MODULE_PRODUCTIVITY_POWER
  energy *= Math.pow(1 - MODULE_EFFICIENCY_SAVING, efficiencyMods)
  if (inst.coalMode) energy = 0
  return energy
}

/** 槽位速度倍率（含模块与科技） */
function slotSpeed(inst: BuildingInstance, recipe: RecipeDef, ctx: FactoryContext, state: PlanetFactory): number {
  const def = BUILDINGS[inst.type]
  let speed = def.speed ?? 1
  speed *= buildingLevelSpeed(inst)
  if (inst.coalMode) speed *= def.coalSpeedFactor ?? 0.5
  speed *= 1 + inst.modules.filter(m => m === 'speed').length * MODULE_SPEED_BONUS
  if (recipe.category === 'smelt') speed *= 1 + 0.1 * (ctx.techs.includes('smeltingOptimization') ? 1 : 0) + 0.05 * ctx.infinite.smelting
  if (inst.type === 'assembler') speed *= 1 + 0.1 * (ctx.techs.includes('advancedAssembly') ? 1 : 0)
  speed *= 1 + (state.recipeBonus?.[recipe.id] ?? 0)
  speed *= 1 + equipmentEffects(state).speedBonus
  if (Object.keys(recipe.outputs).some(id => MATERIALS[id as MaterialId]?.fluid)) {
    speed *= fluidThroughput(state) / 100
  }
  return speed
}

/** 采掘速率 */
function miningRate(inst: BuildingInstance, ctx: FactoryContext, state: PlanetFactory, ore: MaterialId): number {
  const def = BUILDINGS[inst.type]
  let rate = def.yieldPerSlot ?? 0
  rate *= buildingLevelSpeed(inst)
  if (def.canElectrify) {
    if (inst.coalMode) rate *= def.coalSpeedFactor ?? 0.5
    else rate *= 1 + 0.1 * (ctx.techs.includes('miningEfficiency') ? 1 : 0)
  }
  rate *= 1 + 0.02 * ctx.infinite.mining
  rate *= 1 + equipmentEffects(state).speedBonus
  if (inst.type === 'oilWell') {
    const max = state.oreReserveMax?.crudeOil ?? 0
    const left = state.oreReserve.crudeOil ?? 0
    const ratio = max > 0 ? left / max : 1
    rate *= Math.max(OIL_DECAY_FLOOR, ratio)
  } else if (ore) {
    const max = state.oreReserveMax?.[ore] ?? 0
    const left = state.oreReserve[ore] ?? 0
    const ratio = max > 0 ? left / max : 1
    rate *= ratio > 0.4 ? 1 : ratio > 0.2 ? 0.5 : 0.2
  }
  return rate
}

/** 产出写入库存，返回是否成功 */
function pushStock(state: PlanetFactory, material: MaterialId, amount: number, cap: number): boolean {
  const def = MATERIALS[material]
  if (def.fluid) {
    const cur = state.fluids[material] ?? 0
    if (cur + amount > fluidCap(state)) return false
    state.fluids[material] = cur + amount
    return true
  }
  const cur = state.stock[material] ?? 0
  if (cur + amount > cap) return false
  state.stock[material] = cur + amount
  return true
}

function hasInput(state: PlanetFactory, material: MaterialId, amount: number): boolean {
  const def = MATERIALS[material]
  const cur = def.fluid ? state.fluids[material] ?? 0 : state.stock[material] ?? 0
  return cur >= amount
}

function takeInput(state: PlanetFactory, material: MaterialId, amount: number) {
  const def = MATERIALS[material]
  if (def.fluid) state.fluids[material] = Math.max(0, (state.fluids[material] ?? 0) - amount)
  else state.stock[material] = Math.max(0, (state.stock[material] ?? 0) - amount)
}

/** 结算一次 tick。dt 为秒，在线为 1，离线批量时可放大 */
export function tickFactory(state: PlanetFactory, ctx: FactoryContext, dt = 1): TickReport {
  const produced: Partial<Record<MaterialId, number>> = {}
  const consumed: Partial<Record<MaterialId, number>> = {}
  const researched: TechId[] = []
  const cap = storageCap(state)

  // 1. 电力：先算需求，再算燃料受限的容量，最后由蓄电器补缺或吸收盈余
  let demand = 0
  for (const inst of state.buildings) {
    if (!inst.enabled) continue
    // 只有真正需要运行的槽位才计入需求；断料/堵塞槽位不耗电
    demand += buildingPowerDemand(state, inst)
  }
  const powerResult = powerSources(state, ctx, dt)
  const power = powerResult.stats
  const accCap = accumulatorCapacity(state)
  // 蓄电阵列按“光电”归类，其放电功率计入光电装机能力
  if (accCap > 0) power.solar.installed += accumulatorOutput(state)
  const night = ctx.now % DAY_SECONDS >= DAY_SECONDS - NIGHT_SECONDS
  const storagePower =
    accCap > 0 && night
      ? Math.min(accumulatorOutput(state), ((state.storedEnergy ?? 0) * 1000) / Math.max(dt, 0.001))
      : 0
  const priority = normalizePowerPriority(state.powerPriority)
  let remaining = demand
  let storageUsed = 0
  for (const key of priority) {
    let capacity = power[key].available
    if (key === 'solar' && storagePower > 0) capacity += storagePower
    const used = Math.min(remaining, capacity)
    if (key === 'solar' && storagePower > 0) {
      const panelUsed = Math.min(used, power[key].available)
      storageUsed += Math.min(storagePower, used - panelUsed)
    }
    power[key].used = used
    remaining -= used
  }
  // 未被调度的火电/核电不消耗燃料，只标记为备用
  settlePowerConsumption(state, power, powerResult.consumed, remaining)
  const supplied = demand - remaining
  const ratio = demand > 0 ? Math.min(1, supplied / demand) : 1
  state.powerRatio = ratio

  // 只有光伏盈余进入蓄电阵列；火电/核电未调度不产生“免费盈余”
  if (accCap > 0) {
    const panelUsed = Math.max(0, power.solar.used - storageUsed)
    const surplus = Math.max(0, power.solar.available - panelUsed)
    const next = (state.storedEnergy ?? 0) + (surplus * dt) / 1000 - (storageUsed * dt) / 1000
    state.storedEnergy = Math.max(0, Math.min(accCap, next))
  }
  power.demand = demand
  power.supplied = supplied
  state.powerStats = power

  // 2. 采掘
  for (const inst of state.buildings) {
    if (!inst.enabled) continue
    const def = BUILDINGS[inst.type]
    if (!def.yieldPerSlot) continue
    for (const slot of inst.slots) {
      if (!slot.recipeId) continue
      const ore = slot.recipeId as MaterialId
      if (!MATERIALS[ore]) continue
      if (!isOreAllowedForBuilding(state, inst.type, ore)) {
        slot.recipeId = null
        slot.progress = 0
        slot.status = 'idle'
        continue
      }
      if (inst.coalMode) {
        const need = (def.coalPerSlot ?? 0) * dt
        if ((state.stock.coal ?? 0) < need) {
          slot.status = 'starved'
          continue
        }
        state.stock.coal = (state.stock.coal ?? 0) - need
      } else if ((def.powerPerSlot ?? 0) > 0 && ratio <= 0) {
        slot.status = 'undervolt'
        continue
      }
      const rate = miningRate(inst, ctx, state, ore) * ((inst.coalMode || (def.powerPerSlot ?? 0) <= 0) ? 1 : ratio)
      slot.progress += rate * dt
      while (slot.progress >= 1) {
        const infiniteWater = inst.type === 'waterPump' && ore === 'water'
        if (!infiniteWater) {
          const left = state.oreReserve[ore] ?? 0
          if (left < 1) break
        }
        if (!pushStock(state, ore, 1, cap)) {
          slot.status = 'blocked'
          break
        }
        if (!infiniteWater) state.oreReserve[ore] = (state.oreReserve[ore] ?? 0) - 1
        if (inst.type === 'oilWell') state.oilExtracted += 1
        produced[ore] = (produced[ore] ?? 0) + 1
        slot.progress -= 1
        slot.status = 'running'
      }
    }
  }

  // 3. 排空阀：按槽位指定的流体持续排放
  const ventMultiplier = fluidThroughput(state) / 100
  for (const inst of state.buildings) {
    if (!inst.enabled || inst.type !== 'ventValve') continue
    const def = BUILDINGS.ventValve
    for (const slot of inst.slots) {
      if (!slot.recipeId) {
        slot.status = 'idle'
        continue
      }
      const fluid = slot.recipeId as MaterialId
      if (!MATERIALS[fluid]?.fluid) {
        slot.recipeId = null
        slot.status = 'idle'
        continue
      }
      const current = state.fluids[fluid] ?? 0
      if (current <= 0) {
        slot.status = 'starved'
        continue
      }
      const amount = (def.ventPerSlot ?? 5) * inst.level * ventMultiplier * dt
      state.fluids[fluid] = Math.max(0, current - amount)
      slot.status = 'running'
    }
  }

  // 4~5. 配方槽位推进
  // 收集可生产槽位，按「物品 → 配方」配给顺序排序；同一 tick 内先结算高优先配方。
  const recipeSlots: Array<{ inst: BuildingInstance; slot: Slot; recipe: RecipeDef; order: number }> = []
  let slotOrder = 0
  for (const inst of state.buildings) {
    if (!inst.enabled) continue
    const def = BUILDINGS[inst.type]
    if (!def.categories.length) continue
    for (const slot of inst.slots) {
      if (!slot.recipeId) {
        slot.status = 'idle'
        continue
      }
      const recipe = RECIPE_MAP[slot.recipeId]
      if (!recipe) {
        slot.status = 'idle'
        continue
      }
      recipeSlots.push({ inst, slot, recipe, order: slotOrder++ })
    }
  }
  recipeSlots.sort(
    (a, b) => recipePriorityScore(a.recipe, state.priority) - recipePriorityScore(b.recipe, state.priority) || a.order - b.order
  )

  for (const { inst, slot, recipe } of recipeSlots) {
    const def = BUILDINGS[inst.type]
    const speedMult = inst.coalMode ? 1 : ratio
    if (!inst.coalMode && speedMult <= 0) {
      slot.status = 'undervolt'
      continue
    }
    if (def.coalPerSlot) {
      const need = def.coalPerSlot * dt
      if ((state.stock.coal ?? 0) < need) {
        slot.status = 'starved'
        continue
      }
      state.stock.coal = (state.stock.coal ?? 0) - need
    }
    if (slot.progress >= 1) {
      // 等待产出，先尝试结算
      if (tryProduce(state, inst, slot, recipe, cap, produced, consumed)) {
        slot.progress = 0
        slot.status = 'running'
      }
      continue
    }
    slot.progress += (slotSpeed(inst, recipe, ctx, state) * speedMult * dt) / recipe.time
    if (slot.progress >= 1) {
      slot.progress = 1
      if (tryProduce(state, inst, slot, recipe, cap, produced, consumed)) {
        slot.progress = 0
        slot.status = 'running'
      }
    } else {
      slot.status = 'running'
    }
  }

  // 5. 研究
  for (const inst of state.buildings) {
    if (!inst.enabled || inst.type !== 'lab') continue
    for (const slot of inst.slots) {
      const techId = slot.techId
      if (!techId) {
        slot.status = 'idle'
        continue
      }
      const tech = TECH_MAP[techId]
      if (!tech || state.techs.includes(techId)) {
        slot.techId = undefined
        slot.status = 'idle'
        continue
      }
      const packs = packsForLayer(tech.layer)
      const researchPower = state.techs.includes('power') ? ratio : 1
      if (researchPower <= 0) {
        slot.status = 'undervolt'
        continue
      }
      const units = RESEARCH_UNITS_PER_SLOT * dt * labResearchSpeed(inst) * researchPower
      // 科技包不足一个 tick 的需求时，按剩余量推进，避免研究永远卡在 0 进度
      const available = Math.min(...packs.map(p => state.stock[p] ?? 0))
      if (available <= 0) {
        slot.status = 'starved'
        continue
      }
      const consumedUnits = Math.min(units, available)
      for (const p of packs) state.stock[p] = Math.max(0, (state.stock[p] ?? 0) - consumedUnits)
      const next = (state.researchProgress[techId] ?? 0) + consumedUnits
      if (next >= tech.cost) {
        state.researchProgress[techId] = 0
        state.techs.push(techId)
        researched.push(techId)
        slot.techId = undefined
        slot.status = 'idle'
      } else {
        state.researchProgress[techId] = next
        slot.status = 'running'
      }
    }
  }

  // 5.5 发射井：每个槽位并行装配火箭（火箭部件 ×100 → 火箭 ×1）
  for (const inst of state.buildings) {
    if (!inst.enabled || inst.type !== 'rocketSilo') continue
    const speed = (BUILDINGS.rocketSilo.speed ?? 1) * buildingLevelSpeed(inst) * ratio
    for (const slot of inst.slots) {
      if ((state.stock.rocketPart ?? 0) < ROCKET_PARTS) {
        slot.status = 'starved'
        slot.progress = 0
        continue
      }
      slot.progress += (speed * dt) / ROCKET_ASSEMBLY_SECONDS
      while (slot.progress >= 1) {
        if ((state.stock.rocketPart ?? 0) < ROCKET_PARTS) {
          slot.progress = 0
          slot.status = 'starved'
          break
        }
        state.stock.rocketPart = (state.stock.rocketPart ?? 0) - ROCKET_PARTS
        state.rockets = (state.rockets ?? 0) + 1
        consumed.rocketPart = (consumed.rocketPart ?? 0) + ROCKET_PARTS
        slot.progress -= 1
        slot.status = 'running'
      }
    }
  }

  // 累计产量
  let total = 0
  for (const v of Object.values(produced)) total += v ?? 0
  state.lifetimeProduced += total / 10000
  return { powerRatio: ratio, produced, consumed, researched }
}

const LAYER_PACK_IDS: Record<number, MaterialId[]> = {
  1: ['automationPack'],
  2: ['automationPack', 'logisticPack'],
  3: ['automationPack', 'logisticPack', 'chemicalPack'],
  4: ['automationPack', 'logisticPack', 'chemicalPack', 'militaryPack'],
  5: ['automationPack', 'logisticPack', 'chemicalPack', 'militaryPack', 'productionPack'],
  6: ['automationPack', 'logisticPack', 'chemicalPack', 'militaryPack', 'productionPack', 'utilityPack']
}

export function packsForLayer(layer: number): MaterialId[] {
  return LAYER_PACK_IDS[layer] ?? LAYER_PACK_IDS[1]!
}

/** 配给排序分：配方输入在各物品配给表中的排名之和，越小越优先 */
function recipePriorityScore(
  recipe: RecipeDef,
  priority: Partial<Record<MaterialId, string[]>>
): number {
  let score = 0
  for (const input of Object.keys(recipe.inputs)) {
    const order = priority[input as MaterialId]
    if (!order) {
      score += 1000
      continue
    }
    const index = order.indexOf(recipe.id)
    score += index >= 0 ? index : 1000
  }
  return score
}

/** 尝试完成一次产出 */
function tryProduce(
  state: PlanetFactory,
  inst: BuildingInstance,
  slot: Slot,
  recipe: RecipeDef,
  cap: number,
  produced: Partial<Record<MaterialId, number>>,
  consumed: Partial<Record<MaterialId, number>>
): boolean {
  for (const [k, v] of Object.entries(recipe.inputs)) {
    if (!hasInput(state, k as MaterialId, v as number)) {
      slot.status = 'starved'
      return false
    }
  }
  // 先判定产出是否放得下
  const outputs = { ...recipe.outputs } as Partial<Record<MaterialId, number>>
  const productivityMods = inst.modules.filter(m => m === 'productivity').length
  const bonus = 1 + productivityMods * MODULE_PRODUCTIVITY_BONUS
  let randomOre: MaterialId | null = null
  if (recipe.randomOutput) {
    if (!slot.outputItem) slot.outputItem = pickRandom(recipe.randomOutput)
    randomOre = slot.outputItem!
    outputs[randomOre!] = 400 * bonus
  }
  for (const [k, v] of Object.entries(outputs)) {
    const id = k as MaterialId
    const amount = v as number
    if (!MATERIALS[id].fluid && (state.stock[id] ?? 0) + amount > cap) {
      slot.status = 'blocked'
      return false
    }
    if (MATERIALS[id].fluid && (state.fluids[id] ?? 0) + amount > fluidCap(state)) {
      slot.status = 'blocked'
      return false
    }
  }
  for (const [k, v] of Object.entries(recipe.inputs)) takeInput(state, k as MaterialId, v as number)
  for (const [k, v] of Object.entries(outputs)) {
    const id = k as MaterialId
    const amount = v as number
    if (MATERIALS[id].fluid) state.fluids[id] = (state.fluids[id] ?? 0) + amount
    else state.stock[id] = (state.stock[id] ?? 0) + amount
    produced[id] = (produced[id] ?? 0) + amount
    consumed[id] = (consumed[id] ?? 0) + amount
  }
  if (recipe.payloadOutput) {
    const id: PayloadId = recipe.payloadOutput
    state.payloads[id] = (state.payloads[id] ?? 0) + 1
  }
  if (recipe.equipmentOutput) {
    const id: EquipmentId = recipe.equipmentOutput
    state.equipment[id] = (state.equipment[id] ?? 0) + 1
  }
  if (recipe.suitOutput) {
    state.suit = recipe.suitOutput as SuitTier
  }
  if (randomOre) slot.outputItem = undefined
  return true
}

function pickRandom(pool: { pool: MaterialId[]; weights: number[] }): MaterialId {
  const total = pool.weights.reduce((a, b) => a + b, 0)
  let roll = Math.random() * total
  for (let i = 0; i < pool.pool.length; i++) {
    roll -= pool.weights[i]!
    if (roll <= 0) return pool.pool[i]!
  }
  return pool.pool[pool.pool.length - 1]!
}

/** 离线批量结算 */
export function simulateOffline(state: PlanetFactory, ctx: FactoryContext, seconds: number, step = 60): TickReport[] {
  const reports: TickReport[] = []
  let left = seconds
  while (left > 0) {
    const dt = Math.min(step, left)
    reports.push(tickFactory(state, { ...ctx, now: ctx.now + (seconds - left) }, dt))
    left -= dt
  }
  return reports
}

/** 可分配的配方列表，按建筑类别 */
export function availableRecipes(state: PlanetFactory, type: BuildingId): RecipeDef[] {
  const def = BUILDINGS[type]
  if (!def.categories.length) return []
  return RECIPES.filter(r => def.categories.includes(r.category) && isRecipeUnlocked(state, r.id))
}

/** 单类型的槽位总数上限检查 */
export function slotsUsage(state: PlanetFactory, type: BuildingId): number {
  return state.buildings.filter(b => b.type === type).reduce((a, b) => a + b.slots.length, 0)
}

export function exceedsSlotLimit(state: PlanetFactory, type: BuildingId): boolean {
  return slotsUsage(state, type) > MAX_SLOTS_PER_TYPE
}
