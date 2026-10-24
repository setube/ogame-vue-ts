/**
 * 工厂图标：图片位于 public/icons/factory/。
 *
 * 支持混合格式：png / svg / webp / jpg / jpeg / avif / gif。
 * 文件名必须与材料 / 建筑 id 完全一致，例如 ironPlate.png、electricFurnace.svg。
 * 同一 id 有多个格式时按 ICON_EXTENSIONS 的顺序取第一个。
 * 缺失时回退到 placeholder.png。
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

/** 混合图片格式的尝试顺序；同一 id 有多个格式时排在前面的优先 */
export const ICON_EXTENSIONS = ['png', 'svg', 'webp', 'jpg', 'jpeg', 'avif', 'gif'] as const

const BASE = import.meta.env.BASE_URL
const ICON_DIR = `${BASE}icons/factory/`

/** 取得一组候选地址：先找该 id 的各个格式，最后回退到 placeholder 的各个格式 */
export function iconCandidates(id: string): string[] {
  const base = ICON_IDS.has(id) ? id : 'placeholder'
  const urls = ICON_EXTENSIONS.map(ext => `${ICON_DIR}${base}.${ext}`)
  if (base !== 'placeholder') {
    urls.push(...ICON_EXTENSIONS.map(ext => `${ICON_DIR}placeholder.${ext}`))
  }
  return urls
}
