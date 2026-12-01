import type { Resources, BuildQueueItem, Fleet, Planet } from '@/types/game'
import { ShipType, DefenseType, BuildingType, TechnologyType } from '@/types/game'
import { SHIPS, DEFENSES } from '@/config/gameConfig'
import { calculateResourceCapacity } from './resourceLogic'

// 用于生成唯一ID的计数器
let shipQueueIdCounter = 0

/**
 * 计算舰船建造成本
 */
export const calculateShipCost = (shipType: ShipType, quantity: number): Resources => {
  const config = SHIPS[shipType]
  return {
    metal: config.cost.metal * quantity,
    crystal: config.cost.crystal * quantity,
    deuterium: config.cost.deuterium * quantity,
    darkMatter: config.cost.darkMatter * quantity,
    energy: 0
  }
}

/**
 * 计算防御设施建造成本
 */
export const calculateDefenseCost = (defenseType: DefenseType, quantity: number): Resources => {
  const config = DEFENSES[defenseType]
  return {
    metal: config.cost.metal * quantity,
    crystal: config.cost.crystal * quantity,
    deuterium: config.cost.deuterium * quantity,
    darkMatter: config.cost.darkMatter * quantity,
    energy: 0
  }
}

/**
 * 计算舰船建造时间
 * @param shipType 舰船类型
 * @param quantity 数量
 * @param buildingSpeedBonus 指挥官等提供的速度加成百分比
 * @param roboticsFactoryLevel 机器人工厂等级
 * @param naniteFactoryLevel 纳米工厂等级
 */
export const calculateShipBuildTime = (
  shipType: ShipType,
  quantity: number,
  buildingSpeedBonus: number = 0,
  roboticsFactoryLevel: number = 0,
  naniteFactoryLevel: number = 0
): number => {
  const config = SHIPS[shipType]
  const baseTime = config.buildTime * quantity

  // 机器人工厂和纳米工厂的加速：建造时间 / (1 + 机器人工厂等级 + 纳米工厂等级 × 2)
  const factorySpeedDivisor = 1 + roboticsFactoryLevel + naniteFactoryLevel * 2

  // 指挥官等的百分比加成
  const speedMultiplier = 1 - buildingSpeedBonus / 100

  return Math.floor((baseTime / factorySpeedDivisor) * speedMultiplier)
}

/**
 * 计算防御设施建造时间
 * @param defenseType 防御类型
 * @param quantity 数量
 * @param buildingSpeedBonus 指挥官等提供的速度加成百分比
 * @param roboticsFactoryLevel 机器人工厂等级
 * @param naniteFactoryLevel 纳米工厂等级
 */
export const calculateDefenseBuildTime = (
  defenseType: DefenseType,
  quantity: number,
  buildingSpeedBonus: number = 0,
  roboticsFactoryLevel: number = 0,
  naniteFactoryLevel: number = 0
): number => {
  const config = DEFENSES[defenseType]
  const baseTime = config.buildTime * quantity

  // 机器人工厂和纳米工厂的加速：建造时间 / (1 + 机器人工厂等级 + 纳米工厂等级 × 2)
  const factorySpeedDivisor = 1 + roboticsFactoryLevel + naniteFactoryLevel * 2

  // 指挥官等的百分比加成
  const speedMultiplier = 1 - buildingSpeedBonus / 100

  return Math.floor((baseTime / factorySpeedDivisor) * speedMultiplier)
}

/**
 * 检查舰船建造条件
 */
export const checkShipRequirements = (
  shipType: ShipType,
  buildings: Partial<Record<BuildingType, number>>,
  technologies: Partial<Record<TechnologyType, number>>
): boolean => {
  const config = SHIPS[shipType]
  if (!config.requirements) return true

  for (const [key, level] of Object.entries(config.requirements)) {
    if (Object.values(BuildingType).includes(key as BuildingType)) {
      if ((buildings[key as BuildingType] || 0) < level) {
        return false
      }
    } else if (Object.values(TechnologyType).includes(key as TechnologyType)) {
      if ((technologies[key as TechnologyType] || 0) < level) {
        return false
      }
    }
  }
  return true
}

/**
 * 检查防御设施建造条件
 */
export const checkDefenseRequirements = (
  defenseType: DefenseType,
  buildings: Partial<Record<BuildingType, number>>,
  technologies: Partial<Record<TechnologyType, number>>
): boolean => {
  const config = DEFENSES[defenseType]
  if (!config.requirements) return true

  for (const [key, level] of Object.entries(config.requirements)) {
    if (Object.values(BuildingType).includes(key as BuildingType)) {
      if ((buildings[key as BuildingType] || 0) < level) {
        return false
      }
    } else if (Object.values(TechnologyType).includes(key as TechnologyType)) {
      if ((technologies[key as TechnologyType] || 0) < level) {
        return false
      }
    }
  }
  return true
}

/** 判断是否为受单座限制的护盾罩。 */
export const isShieldDome = (defenseType: DefenseType): boolean => {
  return defenseType === DefenseType.SmallShieldDome || defenseType === DefenseType.LargeShieldDome
}

/** 检查同类护盾罩是否已加入等待队列。 */
export const hasWaitingShieldDome = (planet: Planet, defenseType: DefenseType): boolean => {
  return isShieldDome(defenseType) &&
    (planet.waitingBuildQueue || []).some(item => item.type === 'defense' && item.itemType === defenseType)
}

/** 检查防御罩数量限制。 */
export const checkShieldDomeLimit = (
  defenseType: DefenseType,
  currentDefense: Partial<Record<DefenseType, number>>,
  quantity: number,
  buildQueue: BuildQueueItem[]
): boolean => {
  if (!isShieldDome(defenseType)) return true
  return quantity <= 1
    && (currentDefense[defenseType] || 0) === 0
    && !buildQueue.some(item => item.type === 'defense' && item.itemType === defenseType)
}

/**
 * 创建舰船建造队列项
 */
export const createShipQueueItem = (shipType: ShipType, quantity: number, buildTime: number): BuildQueueItem => {
  const now = Date.now()
  shipQueueIdCounter++
  return {
    id: `ship_${now}_${shipQueueIdCounter}`,
    type: 'ship',
    itemType: shipType,
    quantity,
    startTime: now,
    endTime: now + buildTime * 1000
  }
}

/**
 * 创建防御设施建造队列项
 */
export const createDefenseQueueItem = (defenseType: DefenseType, quantity: number, buildTime: number): BuildQueueItem => {
  const now = Date.now()
  shipQueueIdCounter++
  return {
    id: `defense_${now}_${shipQueueIdCounter}`,
    type: 'defense',
    itemType: defenseType,
    quantity,
    startTime: now,
    endTime: now + buildTime * 1000
  }
}

/**
 * 检查舰队是否足够
 */
export const checkFleetAvailable = (currentFleet: Partial<Fleet>, requiredFleet: Partial<Fleet>): boolean => {
  for (const [shipType, count] of Object.entries(requiredFleet)) {
    if ((currentFleet[shipType as ShipType] || 0) < count) {
      return false
    }
  }
  return true
}

/**
 * 计算舰队燃料消耗（包含货物重量影响）
 * @param fleet 舰队组成
 * @param fuelConsumptionReduction 燃料消耗减少百分比
 * @param cargo 携带的货物（可选）
 * @returns 总燃料消耗（重氢）
 */
export const calculateFleetFuelConsumption = (fleet: Partial<Fleet>, fuelConsumptionReduction: number = 0, cargo?: Resources): number => {
  // 计算舰船基础燃料消耗
  let baseFuelNeeded = 0
  for (const [shipType, count] of Object.entries(fleet)) {
    const config = SHIPS[shipType as ShipType]
    baseFuelNeeded += config.fuelConsumption * count
  }

  // 计算货物额外燃料消耗
  // 每1000单位资源增加1点燃料消耗
  let cargoFuelNeeded = 0
  if (cargo) {
    const totalCargo = cargo.metal + cargo.crystal + cargo.deuterium + cargo.darkMatter
    cargoFuelNeeded = Math.floor(totalCargo / 1000)
  }

  // 应用燃料消耗减少加成（仅应用于基础燃料，不影响货物燃料）
  const reductionMultiplier = 1 - fuelConsumptionReduction / 100
  const reducedBaseFuel = Math.floor(baseFuelNeeded * reductionMultiplier)

  return reducedBaseFuel + cargoFuelNeeded
}

/**
 * 计算舰队最慢速度
 */
export const calculateFleetMinSpeed = (fleet: Partial<Fleet>, fleetSpeedBonus: number = 0): number => {
  let minSpeed = Infinity
  for (const [shipType, count] of Object.entries(fleet)) {
    if (count > 0) {
      const config = SHIPS[shipType as ShipType]
      minSpeed = Math.min(minSpeed, config.speed)
    }
  }
  const speedMultiplier = 1 + fleetSpeedBonus / 100
  return Math.floor(minSpeed * speedMultiplier)
}

/**
 * 扣除舰队
 */
export const deductFleet = (currentFleet: Fleet, fleet: Partial<Fleet>): void => {
  for (const [shipType, count] of Object.entries(fleet)) {
    currentFleet[shipType as ShipType] -= count
  }
}

/**
 * 添加舰队
 */
export const addFleet = (currentFleet: Fleet, fleet: Partial<Fleet>): void => {
  for (const [shipType, count] of Object.entries(fleet)) {
    if (count > 0) {
      currentFleet[shipType as ShipType] += count
    }
  }
}

/**
 * 计算舰船拆除返还资源
 * 返还50%的建造成本
 */
export const calculateShipScrapRefund = (shipType: ShipType, quantity: number): Resources => {
  const cost = calculateShipCost(shipType, quantity)
  return {
    metal: Math.floor(cost.metal * 0.5),
    crystal: Math.floor(cost.crystal * 0.5),
    deuterium: Math.floor(cost.deuterium * 0.5),
    darkMatter: Math.floor(cost.darkMatter * 0.5),
    energy: 0
  }
}

/** 与实际拆除共用容量计算，避免预览全额返还后又在下一帧丢失超储资源。 */
export const getShipScrapRefundPreview = (
  planet: Planet,
  shipType: ShipType,
  quantity: number,
  storageCapacityBonus: number = 0
): { refund: Resources; added: Resources; overflow: Resources } => {
  const validQuantity = Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0
  const refund = calculateShipScrapRefund(shipType, validQuantity)
  const capacity = calculateResourceCapacity(planet, storageCapacityBonus)
  const added: Resources = { metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 }
  const overflow: Resources = { ...added }
  for (const key of ['metal', 'crystal', 'deuterium', 'darkMatter'] as const) {
    added[key] = Math.min(refund[key], Math.max(0, capacity[key] - planet.resources[key]))
    overflow[key] = refund[key] - added[key]
  }
  return { refund, added, overflow }
}

/**
 * 计算舰船拆除时间
 * 拆除时间为建造时间的50%
 */
export const calculateShipScrapTime = (
  shipType: ShipType,
  quantity: number,
  buildingSpeedBonus: number = 0,
  roboticsFactoryLevel: number = 0,
  naniteFactoryLevel: number = 0
): number => {
  const buildTime = calculateShipBuildTime(shipType, quantity, buildingSpeedBonus, roboticsFactoryLevel, naniteFactoryLevel)
  return Math.max(1, Math.floor(buildTime * 0.5))
}

/**
 * 创建舰船拆除队列项
 */
export const createShipScrapQueueItem = (shipType: ShipType, quantity: number, scrapTime: number): BuildQueueItem => {
  const now = Date.now()
  shipQueueIdCounter++
  return {
    id: `scrap_ship_${now}_${shipQueueIdCounter}`,
    type: 'scrap_ship',
    itemType: shipType,
    quantity,
    startTime: now,
    endTime: now + scrapTime * 1000
  }
}
