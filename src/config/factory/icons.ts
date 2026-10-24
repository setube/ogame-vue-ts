/**
 * 工厂图标：PNG 位于 public/icons/factory/。
 *
 * 约定：
 * - 文件名必须与材料 / 建筑 id 完全一致，例如 ironPlate.png、electricFurnace.png
 * - 512×512 RGBA PNG，透明背景，图形居中，不要带文字
 * - 缺失时回退到 placeholder.png
 */
const ICON_IDS = new Set([
  'ironOre', 'copperOre', 'coal', 'stone', 'crudeOil', 'water',
  'ironPlate', 'copperPlate', 'steel', 'stoneBrick', 'solidFuel',
  'ironGear', 'copperCable', 'circuit', 'pipe', 'ironStick',
  'petroleumGas', 'heavyOil', 'lightOil', 'plastic', 'sulfur',
  'sulfuricAcid', 'advancedCircuit', 'processingUnit', 'engineUnit',
  'electricEngine', 'battery', 'explosives', 'lubricant',
  'speedModule', 'productivityModule', 'efficiencyModule',
  'lowDensityStructure', 'rocketFuel', 'rocketControlUnit', 'rocketPart',
  'solarPanel', 'accumulator', 'nuclearFuelCell', 'uraniumOre',
  'uranium238', 'uranium235', 'automationPack', 'logisticPack',
  'chemicalPack', 'militaryPack', 'productionPack', 'utilityPack',
  'magazine', 'piercingMagazine', 'artilleryShell', 'wallSegment',
  'hullFrame', 'thrusterAssembly', 'weaponAssembly', 'shieldAssembly',
  'rustAlloy', 'neuralCord', 'damagedBlueprint', 'cycleShard',
  'rustCore', 'rustWreck',
  'mine', 'waterPump', 'oilWell', 'stoneFurnace', 'electricFurnace',
  'assembler', 'chemicalPlant', 'oilRefinery', 'centrifuge', 'salvager',
  'boiler', 'solarArray', 'accumulatorBank', 'nuclearReactor', 'lab',
  'turret', 'wall', 'radar', 'warehouse', 'logisticsTower',
  'rocketSilo', 'ventValve'
])

const BASE = import.meta.env.BASE_URL
const ICON_DIR = `${BASE}icons/factory/`

/** 取得 PNG 图标地址；没有对应图标时返回占位图 */
export function factoryIcon(id: string): string {
  return ICON_IDS.has(id) ? `${ICON_DIR}${id}.png` : `${ICON_DIR}placeholder.png`
}

export const PLACEHOLDER_ICON = `${ICON_DIR}placeholder.png`
