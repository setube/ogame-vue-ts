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
  'solarPanel', 'accumulator', 'nuclearFuelCell', 'depletedNuclearFuelCell', 'uraniumOre',
  'uranium238', 'uranium235', 'automationPack', 'logisticPack',
  'chemicalPack', 'militaryPack', 'productionPack', 'utilityPack',
  'magazine', 'piercingMagazine', 'artilleryShell', 'wallSegment',
  'hullFrame', 'thrusterAssembly', 'weaponAssembly', 'shieldAssembly',
  'rustAlloy', 'neuralCord', 'damagedBlueprint', 'cycleShard',
  'rustCore', 'rustWreck',
  'mine', 'waterPump', 'oilWell', 'stoneFurnace', 'electricFurnace',
  'assembler', 'chemicalPlant', 'oilRefinery', 'centrifuge', 'salvager',
  'boiler', 'solarArray', 'accumulatorBank', 'nuclearReactor', 'lab',
  'steamEngine', 'steamTurbine',
  'turret', 'wall', 'radar', 'warehouse', 'logisticsTower',
  'rocketSilo', 'ventValve', 'fluidTank',
  // 工程服装备（独立图标）
  'portableSolarPanel', 'personalBattery', 'exoskeleton', 'personalRobot',
  'portableFissionReactor',
  // 工程服等级与载荷
  'basicSuit', 'reinforcedSuit', 'modularSuit',
  'seedPod', 'dataCore', 'industrialSeed', 'cargoPod', 'starChart'
])

/** 混合图片格式的尝试顺序；同一 id 有多个格式时排在前面的优先 */
export const ICON_EXTENSIONS = ['png', 'svg', 'webp', 'jpg', 'jpeg', 'avif', 'gif'] as const

/** 复用已有图标：乏燃料棒暂无独立素材，先用核燃料棒图标加名称区分 */
const ICON_ALIASES: Record<string, string> = {
  depletedNuclearFuelCell: 'nuclearFuelCell'
}

const BASE = import.meta.env.BASE_URL
const ICON_DIR = `${BASE}icons/factory/`

/**
 * 把内部 camelCase id 转成投放文件名：
 * ironOre -> Iron_ore，water -> Water，rocketSilo -> Rocket_silo
 */
export function iconFileName(id: string): string {
  const canonical = ICON_ALIASES[id] ?? id
  const base = ICON_IDS.has(canonical) ? canonical : 'placeholder'
  return base
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split('_')
    .map((part, index) => (index === 0 ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toLowerCase()))
    .join('_')
}

/** 取得一组候选地址：先找该 id 的各个格式，最后回退到 Placeholder 的各个格式 */
export function iconCandidates(id: string): string[] {
  const base = iconFileName(id)
  const urls = ICON_EXTENSIONS.map(ext => `${ICON_DIR}${base}.${ext}`)
  // 兼容旧的 camelCase 文件名，例如 ironOre.png
  if (ICON_IDS.has(ICON_ALIASES[id] ?? id)) urls.push(...ICON_EXTENSIONS.map(ext => `${ICON_DIR}${ICON_ALIASES[id] ?? id}.${ext}`))
  if (base !== 'Placeholder') {
    const placeholder = iconFileName('placeholder')
    urls.push(...ICON_EXTENSIONS.map(ext => `${ICON_DIR}${placeholder}.${ext}`))
  }
  return urls
}
