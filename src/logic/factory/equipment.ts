import type { EquipmentId, EquippedItem, PlanetFactory } from '@/types/factory'
import { EQUIPMENT_META, SUIT_GRID } from '@/config/factory/equipment'

/**
 * 工程服装备网格与个人电网（§11）。
 *
 * 网格尺寸由工程服等级决定；装备不可旋转、不可重叠、不可越界。
 * 个人电网只服务于装备本身：发电装备供电，外骨骼/个人机器人耗电；
 * 供电不足时按装备尺寸从小到大依次停用。
 */

export interface EquipmentEffects {
  /** 个人发电 kW */
  supply: number
  /** 个人耗电 kW */
  demand: number
  /** 储能 MJ */
  storage: number
  /** 个人电网满足率 */
  powerRatio: number
  /** 已启用的装备实例 id */
  activeIds: Set<string>
  /** 外骨骼速度加成（0.05 / 台） */
  speedBonus: number
  /** 个人机器人提供的模块槽位（1 / 台） */
  moduleSlots: number
}

export const gridOf = (state: PlanetFactory): { width: number; height: number } =>
  SUIT_GRID[state.suit ?? 'basic']

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

export const equippedRect = (item: EquippedItem): { x: number; y: number; w: number; h: number } => {
  const meta = EQUIPMENT_META[item.equipmentId]
  return { x: item.x, y: item.y, w: meta.width, h: meta.height }
}

/** 指定位置是否可以放下某装备 */
export const canPlaceEquipment = (
  state: PlanetFactory,
  equipmentId: EquipmentId,
  x: number,
  y: number
): boolean => {
  const grid = gridOf(state)
  const meta = EQUIPMENT_META[equipmentId]
  if (x < 0 || y < 0 || x + meta.width > grid.width || y + meta.height > grid.height) return false
  const rect = { x, y, w: meta.width, h: meta.height }
  return !(state.equipped ?? []).some(item => overlaps(rect, equippedRect(item)))
}

/** 找到第一个可放置位置（从上到下、从左到右） */
export const findFreePosition = (
  state: PlanetFactory,
  equipmentId: EquipmentId
): { x: number; y: number } | null => {
  const grid = gridOf(state)
  const meta = EQUIPMENT_META[equipmentId]
  for (let y = 0; y + meta.height <= grid.height; y++) {
    for (let x = 0; x + meta.width <= grid.width; x++) {
      if (canPlaceEquipment(state, equipmentId, x, y)) return { x, y }
    }
  }
  return null
}

/** 装入一件装备：从仓库扣 1，自动放入第一个空位 */
export const equipAccount = (state: PlanetFactory, equipmentId: EquipmentId): boolean => {
  if ((state.equipment[equipmentId] ?? 0) < 1) return false
  const pos = findFreePosition(state, equipmentId)
  if (!pos) return false
  state.equipment[equipmentId] = (state.equipment[equipmentId] ?? 0) - 1
  state.equipped ??= []
  state.equipped.push({
    id: `eq_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    equipmentId,
    x: pos.x,
    y: pos.y
  })
  return true
}

/** 卸下装备：回到仓库 */
export const unequipAccount = (state: PlanetFactory, equippedId: string): boolean => {
  const list = state.equipped ?? []
  const index = list.findIndex(item => item.id === equippedId)
  if (index < 0) return false
  const [item] = list.splice(index, 1)
  if (!item) return false
  state.equipment[item.equipmentId] = (state.equipment[item.equipmentId] ?? 0) + 1
  return true
}

/** 个人电网与生效装备 */
export const equipmentEffects = (state: PlanetFactory): EquipmentEffects => {
  const equipped = state.equipped ?? []
  let supply = 0
  let demand = 0
  let storage = 0
  for (const item of equipped) {
    const meta = EQUIPMENT_META[item.equipmentId]
    if (meta.power > 0) supply += meta.power
    else demand += -meta.power
    storage += meta.storage ?? 0
  }

  // 供电不足：按尺寸从小到大依次停用耗电装备
  const consumers = equipped
    .filter(item => EQUIPMENT_META[item.equipmentId].power < 0)
    .sort((a, b) => {
      const ma = EQUIPMENT_META[a.equipmentId]
      const mb = EQUIPMENT_META[b.equipmentId]
      return ma.width * ma.height - mb.width * mb.height
    })
  const activeIds = new Set(equipped.map(item => item.id))
  let remainingDemand = demand
  for (const item of consumers) {
    if (remainingDemand <= supply) break
    const meta = EQUIPMENT_META[item.equipmentId]
    activeIds.delete(item.id)
    remainingDemand -= -meta.power
  }

  let exoskeletons = 0
  let robots = 0
  for (const item of equipped) {
    if (!activeIds.has(item.id)) continue
    if (item.equipmentId === 'exoskeleton') exoskeletons += 1
    if (item.equipmentId === 'personalRobot') robots += 1
  }

  return {
    supply,
    demand,
    storage,
    powerRatio: demand > 0 ? Math.min(1, supply / demand) : 1,
    activeIds,
    speedBonus: exoskeletons * 0.05,
    moduleSlots: robots
  }
}
