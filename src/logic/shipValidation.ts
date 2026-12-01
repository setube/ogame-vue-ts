import type { Planet, Resources, BuildQueueItem, Fleet, Officer } from '@/types/game'
import { ShipType, DefenseType, TechnologyType, OfficerType, BuildingType } from '@/types/game'
import * as shipLogic from './shipLogic'
import * as missileLogic from './missileLogic'
import * as resourceLogic from './resourceLogic'
import * as officerLogic from './officerLogic'
import * as publicLogic from './publicLogic'
import * as fleetStorageLogic from './fleetStorageLogic'
import { SHIPS, DEFENSES } from '@/config/gameConfig'
import { assert, assertFleetQuantities, assertNonNegativeNumber, assertResourceAmounts, InvariantError } from '@/utils/assert'

/**
 * 验证舰船建造的所有条件
 */
export const validateShipBuild = (
  planet: Planet,
  shipType: ShipType,
  quantity: number,
  technologies: Partial<Record<TechnologyType, number>>
): {
  valid: boolean
  reason?: string
} => {
  if (!SHIPS[shipType] || !Number.isSafeInteger(quantity) || quantity <= 0) {
    return { valid: false, reason: 'errors.invalidQuantity' }
  }
  const totalCost = shipLogic.calculateShipCost(shipType, quantity)

  // 检查前置条件
  if (!shipLogic.checkShipRequirements(shipType, planet.buildings, technologies)) {
    return { valid: false, reason: 'errors.requirementsNotMet' }
  }

  // 检查资源
  if (!resourceLogic.checkResourcesAvailable(planet.resources, totalCost)) {
    return { valid: false, reason: 'errors.insufficientResources' }
  }

  // 检查舰队仓储空间
  if (!fleetStorageLogic.hasEnoughFleetStorage(planet, shipType, quantity, technologies as Record<TechnologyType, number>)) {
    return { valid: false, reason: 'errors.insufficientFleetStorage' }
  }

  return { valid: true }
}

/**
 * 执行舰船建造
 */
export const executeShipBuild = (
  planet: Planet,
  shipType: ShipType,
  quantity: number,
  officers: Record<OfficerType, Officer>
): BuildQueueItem => {
  assert(Number.isSafeInteger(quantity) && quantity > 0, 'Ship quantity must be a positive safe integer')
  const totalCost = shipLogic.calculateShipCost(shipType, quantity)
  assert(resourceLogic.checkResourcesAvailable(planet.resources, totalCost), 'Ship cost exceeds source resources')

  // 计算军官加成
  const bonuses = officerLogic.calculateActiveBonuses(officers, Date.now())

  // 获取机器人工厂和纳米工厂等级
  const roboticsFactoryLevel = planet.buildings[BuildingType.RoboticsFactory] || 0
  const naniteFactoryLevel = planet.buildings[BuildingType.NaniteFactory] || 0

  const buildTime = shipLogic.calculateShipBuildTime(
    shipType,
    quantity,
    bonuses.buildingSpeedBonus,
    roboticsFactoryLevel,
    naniteFactoryLevel
  )

  // 扣除资源
  resourceLogic.deductResources(planet.resources, totalCost)

  // 创建队列项
  return shipLogic.createShipQueueItem(shipType, quantity, buildTime)
}

/**
 * 验证防御建造的所有条件
 */
export const validateDefenseBuild = (
  planet: Planet,
  defenseType: DefenseType,
  quantity: number,
  technologies: Partial<Record<TechnologyType, number>>,
  fromWaitingQueue = false
): {
  valid: boolean
  reason?: string
} => {
  if (!DEFENSES[defenseType] || !Number.isSafeInteger(quantity) || quantity <= 0) {
    return { valid: false, reason: 'errors.invalidQuantity' }
  }
  if (!fromWaitingQueue && shipLogic.hasWaitingShieldDome(planet, defenseType)) {
    return { valid: false, reason: 'defenseView.shieldDomeWaiting' }
  }
  const totalCost = shipLogic.calculateDefenseCost(defenseType, quantity)

  // 检查前置条件
  if (!shipLogic.checkDefenseRequirements(defenseType, planet.buildings, technologies)) {
    return { valid: false, reason: 'errors.requirementsNotMet' }
  }

  // 检查资源
  if (!resourceLogic.checkResourcesAvailable(planet.resources, totalCost)) {
    return { valid: false, reason: 'errors.insufficientResources' }
  }

  // 护盾罩限制
  if (!shipLogic.checkShieldDomeLimit(defenseType, planet.defense, quantity, planet.buildQueue)) {
    return { valid: false, reason: 'errors.shieldDomeLimit' }
  }

  // 导弹发射井容量限制
  if (!missileLogic.checkMissileSiloLimit(defenseType, planet.defense, planet.buildings, quantity, planet.buildQueue)) {
    return { valid: false, reason: 'errors.missileSiloLimit' }
  }

  return { valid: true }
}

/**
 * 执行防御建造
 */
export const executeDefenseBuild = (
  planet: Planet,
  defenseType: DefenseType,
  quantity: number,
  officers: Record<OfficerType, Officer>
): BuildQueueItem => {
  assert(Number.isSafeInteger(quantity) && quantity > 0, 'Defense quantity must be a positive safe integer')
  const totalCost = shipLogic.calculateDefenseCost(defenseType, quantity)
  assert(resourceLogic.checkResourcesAvailable(planet.resources, totalCost), 'Defense cost exceeds source resources')

  // 计算军官加成
  const bonuses = officerLogic.calculateActiveBonuses(officers, Date.now())

  // 获取机器人工厂和纳米工厂等级
  const roboticsFactoryLevel = planet.buildings[BuildingType.RoboticsFactory] || 0
  const naniteFactoryLevel = planet.buildings[BuildingType.NaniteFactory] || 0

  const buildTime = shipLogic.calculateDefenseBuildTime(
    defenseType,
    quantity,
    bonuses.buildingSpeedBonus,
    roboticsFactoryLevel,
    naniteFactoryLevel
  )

  // 扣除资源
  resourceLogic.deductResources(planet.resources, totalCost)

  // 创建队列项
  return shipLogic.createDefenseQueueItem(defenseType, quantity, buildTime)
}

/**
 * 验证舰队派遣的所有条件
 */
export const validateFleetDispatch = (
  planet: Planet,
  fleet: Partial<Fleet>,
  cargo: Resources,
  officers: Record<OfficerType, Officer>,
  currentFleetMissions: number = 0,
  technologies: Partial<Record<TechnologyType, number>> = {}
): {
  valid: boolean
  reason?: string
  fuelNeeded?: number
} => {
  try {
    assertFleetQuantities(fleet, 'Dispatch fleet', true)
    assertResourceAmounts(cargo, 'Dispatch cargo')
    assert(cargo.energy === 0, 'Dispatch cargo must not contain energy')
    assertFleetQuantities(planet.fleet, 'Source fleet')
    assertResourceAmounts(planet.resources, 'Source resources')
    assert(Number.isSafeInteger(currentFleetMissions) && currentFleetMissions >= 0, 'Active mission count must be a non-negative safe integer')
  } catch (error) {
    if (error instanceof InvariantError) return { valid: false, reason: 'errors.invalidQuantity' }
    throw error
  }
  const bonuses = officerLogic.calculateActiveBonuses(officers, Date.now())
  const entries = Object.entries(fleet) as [ShipType, number][]
  const cargoCapacity = entries.reduce((total, [type, count]) => total + SHIPS[type].cargoCapacity * count, 0)
  const totalCargo = cargo.metal + cargo.crystal + cargo.deuterium + cargo.darkMatter
  if (totalCargo > cargoCapacity) return { valid: false, reason: 'fleetView.cargoExceedsCapacity' }
  if (!resourceLogic.checkResourcesAvailable(planet.resources, cargo)) {
    return { valid: false, reason: 'errors.insufficientResources' }
  }

  // 检查舰队任务槽位是否已满
  const computerTechLevel = technologies[TechnologyType.ComputerTechnology] || 0
  const maxFleetMissions = publicLogic.getMaxFleetMissions(bonuses.additionalFleetSlots, computerTechLevel)
  if (currentFleetMissions >= maxFleetMissions) {
    return { valid: false, reason: 'errors.fleetMissionsFull' }
  }

  // 检查舰队是否足够
  if (!shipLogic.checkFleetAvailable(planet.fleet, fleet)) {
    return { valid: false, reason: 'errors.insufficientFleet' }
  }

  // 检查是否有足够的重氢作为燃料（包含货物重量影响）
  const fuelNeeded = shipLogic.calculateFleetFuelConsumption(fleet, bonuses.fuelConsumptionReduction, cargo)
  if (!Number.isFinite(fuelNeeded) || fuelNeeded < 0) return { valid: false, reason: 'errors.invalidQuantity' }
  if (planet.resources.deuterium < fuelNeeded + cargo.deuterium) {
    return { valid: false, reason: 'errors.insufficientFuel', fuelNeeded }
  }

  return { valid: true, fuelNeeded }
}

/**
 * 执行舰队派遣（扣除舰队和燃料）
 */
export const executeFleetDispatch = (
  planet: Planet,
  fleet: Partial<Fleet>,
  fuelNeeded: number,
  shouldDeductCargo: boolean,
  cargo: Resources
): void => {
  // Recheck the mutation boundary even when a caller bypasses UI validation.
  // Every assertion runs before the first resource or fleet deduction.
  assertFleetQuantities(fleet, 'Dispatch fleet', true)
  assertFleetQuantities(planet.fleet, 'Source fleet')
  assertResourceAmounts(cargo, 'Dispatch cargo')
  assertResourceAmounts(planet.resources, 'Source resources')
  assert(cargo.energy === 0, 'Dispatch cargo must not contain energy')
  assertNonNegativeNumber(fuelNeeded, 'Dispatch fuel')
  const totalCargo = cargo.metal + cargo.crystal + cargo.deuterium + cargo.darkMatter
  const capacity = Object.entries(fleet).reduce((total, [type, count]) => total + SHIPS[type as ShipType].cargoCapacity * count, 0)
  assert(totalCargo <= capacity, 'Dispatch cargo exceeds fleet capacity')
  assert(shouldDeductCargo || totalCargo === 0, 'Loaded cargo must be deducted from the source')
  assert(shipLogic.checkFleetAvailable(planet.fleet, fleet), 'Dispatch fleet exceeds the source fleet')
  assert(resourceLogic.checkResourcesAvailable(planet.resources, cargo), 'Dispatch cargo exceeds source resources')
  assert(planet.resources.deuterium >= fuelNeeded + cargo.deuterium, 'Dispatch cargo and fuel exceed source deuterium')

  // 扣除舰队
  shipLogic.deductFleet(planet.fleet, fleet)

  // 扣除燃料
  planet.resources.deuterium -= fuelNeeded

  // 扣除运输的资源
  if (shouldDeductCargo) {
    resourceLogic.deductResources(planet.resources, cargo)
  }
}

/**
 * 验证舰船拆除的所有条件
 */
export const validateShipScrap = (
  planet: Planet,
  shipType: ShipType,
  quantity: number
): {
  valid: boolean
  reason?: string
} => {
  // 检查数量是否有效
  if (!SHIPS[shipType] || !Number.isSafeInteger(quantity) || quantity <= 0) {
    return { valid: false, reason: 'errors.invalidQuantity' }
  }

  // 检查舰船数量是否足够
  const available = planet.fleet[shipType] || 0
  if (!Number.isSafeInteger(available) || available < quantity) {
    return { valid: false, reason: 'errors.insufficientShips' }
  }

  return { valid: true }
}

/**
 * 执行舰船拆除
 */
export const executeShipScrap = (
  planet: Planet,
  shipType: ShipType,
  quantity: number,
  officers: Record<OfficerType, Officer>
): BuildQueueItem => {
  const validation = validateShipScrap(planet, shipType, quantity)
  assert(validation.valid, validation.reason || 'Ship scrap quantity is invalid')
  assertResourceAmounts(planet.resources, 'Scrap source resources')
  // 计算军官加成
  const bonuses = officerLogic.calculateActiveBonuses(officers, Date.now())

  // 获取机器人工厂和纳米工厂等级
  const roboticsFactoryLevel = planet.buildings[BuildingType.RoboticsFactory] || 0
  const naniteFactoryLevel = planet.buildings[BuildingType.NaniteFactory] || 0

  // 计算拆除时间
  const scrapTime = shipLogic.calculateShipScrapTime(
    shipType,
    quantity,
    bonuses.buildingSpeedBonus,
    roboticsFactoryLevel,
    naniteFactoryLevel
  )

  // 计算返还资源
  const { added } = shipLogic.getShipScrapRefundPreview(planet, shipType, quantity, bonuses.storageCapacityBonus)

  // 扣除舰船（立即扣除，避免拆除过程中派遣）
  planet.fleet[shipType] = (planet.fleet[shipType] || 0) - quantity

  // 返还资源
  resourceLogic.addResources(planet.resources, added)

  // 创建队列项
  return shipLogic.createShipScrapQueueItem(shipType, quantity, scrapTime)
}
