/**
 * 工厂系统的数据结构定义。
 * 对应规划书 doc/DESIGN_FACTORY.md 的 §3 材料、§4 建筑、§5 配方、§7 研究。
 */
import type { OrePreset } from '@/config/factory/balance'
import type { ActiveBattle, WaveDrops } from '@/logic/factory/waves'
import type { MarketState } from '@/logic/factory/market'
import type { CycleState } from '@/logic/factory/cycle'
import type { FreeFleetEvent, FactionId } from '@/logic/factory/factions'
import type { AchievementStats } from '@/logic/factory/achievements'
import type { Outpost } from '@/logic/factory/outposts'

/** 材料分级，T0 为原料，T10 为锈群掉落 */
export type MaterialTier = 'T0' | 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'T8' | 'T9' | 'T10'

export type MaterialId =
  // T0 原料
  | 'ironOre'
  | 'copperOre'
  | 'coal'
  | 'stone'
  | 'crudeOil'
  | 'water'
  // T1 冶炼
  | 'ironPlate'
  | 'copperPlate'
  | 'steel'
  | 'stoneBrick'
  | 'solidFuel'
  // T2 基础零件
  | 'ironGear'
  | 'copperCable'
  | 'circuit'
  | 'pipe'
  | 'ironStick'
  // T3 中级
  | 'petroleumGas'
  | 'heavyOil'
  | 'lightOil'
  | 'plastic'
  | 'sulfur'
  | 'sulfuricAcid'
  | 'advancedCircuit'
  | 'processingUnit'
  | 'engineUnit'
  | 'electricEngine'
  | 'battery'
  | 'explosives'
  | 'lubricant'
  // T4 模块
  | 'speedModule'
  | 'productivityModule'
  | 'efficiencyModule'
  // T5 高级
  | 'lowDensityStructure'
  | 'rocketFuel'
  | 'rocketControlUnit'
  | 'rocketPart'
  | 'solarPanel'
  | 'accumulator'
  | 'nuclearFuelCell'
  | 'depletedNuclearFuelCell'
  // T6 铀
  | 'uraniumOre'
  | 'uranium238'
  | 'uranium235'
  // T7 科技包
  | 'automationPack'
  | 'logisticPack'
  | 'chemicalPack'
  | 'militaryPack'
  | 'productionPack'
  | 'utilityPack'
  // T8 军事
  | 'magazine'
  | 'piercingMagazine'
  | 'artilleryShell'
  | 'wallSegment'
  // T9 舰船零件
  | 'hullFrame'
  | 'thrusterAssembly'
  | 'weaponAssembly'
  | 'shieldAssembly'
  // T10 锈群掉落
  | 'rustAlloy'
  | 'neuralCord'
  | 'damagedBlueprint'
  | 'cycleShard'
  | 'rustCore'
  | 'rustWreck'

/** 载荷是独立物品，不进材料表 */
export type PayloadId = 'seedPod' | 'dataCore' | 'industrialSeed' | 'cargoPod' | 'starChart'

/** 装备是独立物品，存于仓库独立计数区 */
export type EquipmentId = 'personalSolar' | 'personalBattery' | 'exoskeleton' | 'personalRobot' | 'portableReactor'

/** 已装入工程服网格的装备实例 */
export interface EquippedItem {
  id: string
  equipmentId: EquipmentId
  x: number
  y: number
}

/** 产线模板：记录每种建筑每个槽位的配方 */
export interface FactoryTemplateEntry {
  buildingType: BuildingId
  recipes: Array<string | null>
}

export interface FactoryTemplate {
  id: string
  name: string
  entries: FactoryTemplateEntry[]
}

/** 生产区自定义区域（支持异形，cells 为 "x,y" 集合） */
export interface FactoryZone {
  id: string
  name: string
  /** 预设色板 hex，例如 #3b82f6 */
  color: string
  /** 可选：用游戏材料/建筑图标代替文字名称 */
  icon?: string
  cells: string[]
}

/** 工程服等级 */
export type SuitTier = 'basic' | 'reinforced' | 'modular'

export type BuildingId =
  | 'mine'
  | 'waterPump'
  | 'oilWell'
  | 'stoneFurnace'
  | 'electricFurnace'
  | 'assembler'
  | 'chemicalPlant'
  | 'oilRefinery'
  | 'centrifuge'
  | 'salvager'
  | 'boiler'
  | 'solarArray'
  | 'accumulatorBank'
  | 'nuclearReactor'
  | 'lab'
  | 'turret'
  | 'wall'
  | 'radar'
  | 'warehouse'
  | 'logisticsTower'
  | 'rocketSilo'
  | 'ventValve'
  | 'fluidTank'

export type RecipeCategory = 'smelt' | 'craft' | 'chem' | 'oil' | 'centrifuge' | 'science' | 'military' | 'salvage' | 'payload' | 'equipment'

export type TechId =
  | 'power'
  | 'automation'
  | 'logistics'
  | 'mechanics'
  | 'assembly'
  | 'solarPower'
  | 'smeltingOptimization'
  | 'miningEfficiency'
  | 'steelSmelting'
  | 'engineEngineering'
  | 'basicMilitary'
  | 'ballistics'
  | 'armour'
  | 'radarTech'
  | 'logisticsTower'
  | 'advancedLogistics'
  | 'chemical'
  | 'refining'
  | 'plasticTech'
  | 'sulfurTech'
  | 'advancedCircuit'
  | 'advancedRefining'
  | 'batteryTech'
  | 'ventValve'
  | 'processingUnit'
  | 'modules'
  | 'electricEngine'
  | 'turretUpgrade'
  | 'piercingAmmo'
  | 'explosionTech'
  | 'artillery'
  | 'wallFortify'
  | 'precision'
  | 'productivityModule'
  | 'advancedAssembly'
  | 'speedModuleTech'
  | 'shipWeapons'
  | 'robotLogistics'
  | 'nuclear'
  | 'kovarex'
  | 'nuclearReprocessing'
  | 'rocketTech'
  | 'silo'
  | 'infiniteResearch'

/** 无限研究四条支线 */
export type InfiniteResearchId = 'mining' | 'smelting' | 'logistics' | 'weapon'

export interface MaterialDef {
  id: MaterialId
  name: string
  tier: MaterialTier
  /** 流体不进仓库，走管道 */
  fluid?: boolean
  /** 采掘获得，无生产配方 */
  raw?: boolean
  /** 锈群掉落，不可生产 */
  drop?: boolean
  /** 图标名，取值见 config/factory/icons.ts */
  icon: string
}

export interface RecipeDef {
  id: string
  name: string
  /** 覆盖配方主图标；缺省取第一个产出 */
  icon?: string
  category: RecipeCategory
  inputs: Partial<Record<MaterialId, number>>
  outputs: Partial<Record<MaterialId, number>>
  /** 秒 */
  time: number
  /** kW，0 表示燃煤驱动 */
  energy: number
  /** 燃煤驱动时的煤耗，单位/秒/槽 */
  coal?: number
  /** 仅燃煤模式可用（石炉） */
  coalOnly?: boolean
  unlockedBy?: TechId
  /** 副产物，满仓时暂停槽位 */
  byproduct?: boolean
  /** 拆解类配方的随机产出池 */
  randomOutput?: { pool: MaterialId[]; weights: number[] }
  /** 载荷 / 装备产出 */
  payloadOutput?: PayloadId
  equipmentOutput?: EquipmentId
  /** 工程服产出 */
  suitOutput?: SuitTier
}

export interface BuildingDef {
  id: BuildingId
  name: string
  description: string
  baseCost: Partial<Record<MaterialId, number>>
  /** 可运行的配方类别 */
  categories: RecipeCategory[]
  /** 采掘类建筑的产出速率，单位/秒/槽 */
  yieldPerSlot?: number
  /** 燃煤模式下的速率倍率 */
  coalSpeedFactor?: number
  /** 燃煤模式煤耗，单位/秒/槽 */
  coalPerSlot?: number
  /** 可否切换电驱 */
  canElectrify?: boolean
  /** 电驱能耗，kW/槽 */
  powerPerSlot?: number
  /** 发电建筑：kW/级 */
  powerPerLevel?: number
  /** 发电建筑：槽位可安装的机械 */
  powerSlots?: PowerMachine
  /** 发电建筑：单台机械的装机功率，kW */
  powerPerMachine?: number
  /** 发电建筑：单台机械耗水/秒 */
  waterPerMachine?: number
  /** 火力发电厂可选燃料 */
  powerFuels?: PowerFuel[]
  /** 储能建筑：MJ/级 */
  capacityPerLevel?: number
  /** 仓储建筑：每种物品上限/级 */
  storagePerLevel?: number
  /** 流体储罐：每种流体容量/级 */
  fluidCapacityPerLevel?: number
  /** 流体吞吐：每种流体 单位/秒/级 */
  fluidThroughputPerLevel?: number
  /** 排空阀：每槽排空量/秒 */
  ventPerSlot?: number
  /** 炮塔：DPS/级 */
  dpsPerLevel?: number
  /** 城墙：防线秒数/级 */
  wallSecondsPerLevel?: number
  /** 生产建筑的速度倍率，默认 1 */
  speed?: number
  /** 是否可插模块 */
  moduleSlots?: boolean
  /** 默认解锁，无需科技 */
  defaultUnlocked?: boolean
  unlockedBy?: TechId
}

export interface TechDef {
  id: TechId
  name: string
  index: number
  layer: number
  cost: number
  requires: TechId[]
  /** 解锁的配方、建筑或效果说明 */
  unlocks: string[]
  /** 结构化解锁，便于引擎直接使用 */
  unlockRecipes?: string[]
  unlockBuildings?: BuildingId[]
}

export interface Slot {
  recipeId: string | null
  progress: number
  status: SlotStatus
  /** 拆解类配方的随机产出结果 */
  outputItem?: MaterialId
  /** 实验室槽位绑定的科技 */
  techId?: TechId
  /** 生产模块累计余数 0~1 */
  productivityCarry?: number
  /** 发电槽位安装的机械 */
  powerMachine?: PowerMachine
}

export type SlotStatus = 'running' | 'starved' | 'blocked' | 'undervolt' | 'throttled' | 'idle' | 'standby'

export interface BuildingInstance {
  id: string
  type: BuildingId
  level: number
  enabled: boolean
  slots: Slot[]
  modules: ModuleType[]
  /** 36×36 生产格子图坐标（左上角，0 起） */
  x: number
  y: number
  /** 燃煤驱动标记，仅矿井与装配机可切换 */
  coalMode?: boolean
  /** 火力发电厂当前燃料 */
  fuelType?: PowerFuel
  /** 旧存档电力槽位是否已完成迁移 */
  powerConfigured?: boolean
}

export type ModuleType = 'speed' | 'productivity' | 'efficiency'

export interface PowerSourceStats {
  /** 已建成装机容量，kW */
  installed: number
  /** 当前可发电容量，受燃料/昼夜影响，kW */
  available: number
  /** 当前实际承担负载，kW */
  used: number
}

export type PowerSourceKey = 'thermal' | 'solar' | 'nuclear'
export type PowerMachine = 'steamEngine' | 'steamTurbine'
export type PowerFuel = 'coal' | 'solidFuel' | 'petroleumGas'

export interface PowerStats {
  thermal: PowerSourceStats
  solar: PowerSourceStats
  nuclear: PowerSourceStats
  demand: number
  supplied: number
}

/** 顶部资源栏可置顶项：材料或电力来源 */
export type ResourcePinId =
  | MaterialId
  | 'powerThermal'
  | 'powerSolar'
  | 'powerNuclear'

export interface PlanetFactory {
  /** 母星仓库，固体材料 */
  stock: Partial<Record<MaterialId, number>>
  /** 流体库存 */
  fluids: Partial<Record<MaterialId, number>>
  /** 载荷独立计数 */
  payloads: Partial<Record<PayloadId, number>>
  /** 装备独立计数 */
  equipment: Partial<Record<EquipmentId, number>>
  /** 已装入工程服网格的装备 */
  equipped?: EquippedItem[]
  /** 产线模板（最多 5 套） */
  templates?: FactoryTemplate[]
  /** 自定义生产区域 */
  zones?: FactoryZone[]
  buildings: BuildingInstance[]
  /** 已完成科技 */
  techs: TechId[]
  /** 无限研究等级 */
  infiniteResearch: Record<InfiniteResearchId, number>
  /** 矿脉剩余储量，按矿种 */
  oreReserve: Partial<Record<MaterialId, number>>
  /** 矿脉初始储量，用于计算贫化比例 */
  oreReserveMax?: Partial<Record<MaterialId, number>>
  /** 油井累计开采量，用于产量衰减 */
  oilExtracted: number
  /** 每 tick 的电力满足率快照，供界面显示 */
  powerRatio: number
  /** 各电力来源的装机、可用与实际负载快照 */
  powerStats?: PowerStats
  /** 玩家选择的供电优先顺序 */
  powerPriority?: PowerSourceKey[]
  /** 累计产量，单位万，用于扰动值 */
  lifetimeProduced: number
  /** 研究进度，单位研究单位 */
  researchProgress: Partial<Record<TechId, number>>
  /** 配给顺序：物品 → 消费配方 id 列表，靠前者优先 */
  priority: Partial<Record<MaterialId, string[]>>
  /** 当前工程服等级 */
  suit?: SuitTier
  /** 蓄电器储能，MJ */
  storedEnergy?: number
  /** 已装配完成的火箭，待发射 */
  rockets?: number
  /** 任务解锁的配方（与科技解锁先达成者为准） */
  unlockedRecipes?: string[]
  /** 任务奖励的配方产能加成（配方 id → 比例，0.1 = +10%） */
  recipeBonus?: Record<string, number>
  /** 任务奖励的全建筑模块槽位 +N */
  moduleSlotBonus?: number
}

/** 锈群波次状态（随账户存档） */
export interface FactoryWaveState {
  clearCounts: Record<number, number>
  cooldownUntil: Record<number, number>
  dailyKey: string
  battle: ActiveBattle | null
  lastResult: { wave: number; won: boolean; drops: WaveDrops | null } | null
}

/**
 * 工厂账户：工厂母星 + 舰船、前哨、市场、周目、成就、派系等账户级状态。
 *
 * 从 `factoryStore` 提升到 `Player`，使工厂与旧版无头核心共享同一份权威状态，
 * 由 `tickFactoryAccount` 在 `tickPlayerPhase` 内推进。
 */
export interface FactoryAccount {
  factory: PlanetFactory
  preset: OrePreset
  /** 上次结算的工厂世界时间，秒 */
  lastTickAt: number
  /** 自动结算开关 */
  running: boolean
  wave: FactoryWaveState
  /** 舰船池：舰船名 → 数量 */
  ships: Record<string, number>
  outposts: Outpost[]
  market: MarketState
  /** 周目与发射次数，跨周目累加 */
  cycle: CycleState
  /** 已领取任务奖励的任务 id */
  campaignClaimed: string[]
  /** 已达成但尚未领取的任务 id（防止产能回落导致任务退回未完成） */
  campaignReady: string[]
  /** 最近一次 tick 的配方实际产能（服务端同步给 UI 用于诊断） */
  productionRates?: Record<string, number>
  /** 最近一次 tick 的材料实际产能（流体任务按材料判断产能） */
  productionMaterialRates?: Record<string, number>
  /** 暗物质（账户字段，跨周目保留） */
  darkMatter: number
  /** 已解锁成就 id */
  achievements: string[]
  /** 成就累计统计 */
  achStats: AchievementStats
  /** 派系声望（除矿业公会外的三条，矿业公会存于 market.minersGuildRep） */
  factionRep: Partial<Record<FactionId, number>>
  /** 已购买深核议会蓝图份数 */
  blueprintsPurchased: number
  /** 自由舰队活跃事件 */
  freeFleetEvents: FreeFleetEvent[]
  /** 自由舰队领取冷却截止（工厂世界秒） */
  eventCooldownUntil: number
  /** 最后一次活跃的真实时间戳（毫秒），用于离线结算，随存档保留 */
  lastActiveAt: number
}

/** 发射时的载荷选择 */
export interface LaunchSelection {
  /** 数据核心继承的科技 */
  tech?: TechId
  /** 工业种子保留的建筑实例 id */
  buildingInstanceId?: string
}

// ==================== 战役任务系统 ====================

/** 任务目标类型 */
export type CampaignGoalType =
  | 'produce' // 达到产能：指定材料产出速率 ≥ N/s（target = 材料 id，含流体与采掘矿）
  | 'building' // 建成建筑：实例数 ≥ N（记法 矿井 ×1）
  | 'buildingLevel' // 建筑合计等级 ≥ N（记法 电炉 ≥8）
  | 'buildingTotal' // 全星球实例数 ≥ N
  | 'material' // 持有材料 ≥ N
  | 'payload' // 持有载荷 ≥ N（target = 载荷 id）
  | 'ship' // 持有舰船 ≥ N（target = 舰船名）
  | 'research' // 完成科技（target = 科技 id）
  | 'wave' // 通过第 N 波（target = 波次号）
  | 'outpost' // 前哨数量 ≥ N
  | 'routeCapacity' // 全部前哨航线合计运力 ≥ N
  | 'cycle' // 周目数 ≥ N
  | 'launch' // 火箭发射成功 ≥ N
  | 'powerMachine' // 已安装发电机械 ≥ N（target = steamEngine / steamTurbine）

export interface CampaignGoal {
  type: CampaignGoalType
  /** 目标主体：材料/建筑/科技/配方/舰船 id，或波次号 */
  target?: string | number
  /** 阈值：数量 / 合计等级 / 秒产 / 波次号 */
  amount: number
}

export interface CampaignReward {
  /** 材料 */
  materials?: Partial<Record<MaterialId, number>>
  /** 载荷 */
  payloads?: Partial<Record<PayloadId, number>>
  /** 装备 */
  equipment?: Partial<Record<EquipmentId, number>>
  /** 舰船（名称 → 数量） */
  ships?: Partial<Record<string, number>>
  /** 暗物质 */
  darkMatter?: number
  /** 追加建筑实例（类型 → 数量） */
  buildings?: Partial<Record<BuildingId, number>>
  /** 提升建筑等级（类型 → 等级数） */
  buildingLevels?: Partial<Record<BuildingId, number>>
  /** 解锁配方（任务解锁，与科技先达成者为准） */
  unlockRecipes?: string[]
  /** 配方产能加成（配方 id → 比例，0.1 = +10%） */
  recipeBonus?: Partial<Record<string, number>>
  /** 全建筑模块槽位 +N */
  moduleSlotBonus?: number
  /** 工程服解锁 */
  suit?: SuitTier
}

export interface CampaignQuest {
  /** 如 '1-1' */
  id: string
  chapter: number
  name: string
  main: CampaignGoal
  sub: CampaignGoal[]
  reward: CampaignReward
}

export interface CampaignChapter {
  number: number
  name: string
  quests: CampaignQuest[]
}
