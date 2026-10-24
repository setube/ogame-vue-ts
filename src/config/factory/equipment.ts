import type { EquipmentId, SuitTier } from '@/types/factory'

/** 工程服网格尺寸（§11.1） */
export const SUIT_GRID: Record<SuitTier, { width: number; height: number }> = {
  basic: { width: 5, height: 5 },
  reinforced: { width: 7, height: 7 },
  modular: { width: 10, height: 10 }
}

export interface EquipmentMeta {
  id: EquipmentId
  name: string
  description: string
  width: number
  height: number
  /** 个人电网：正数为发电 kW，负数为耗电 kW */
  power: number
  /** 储能 MJ（电池） */
  storage?: number
}

/** 装备定义（§11.2） */
export const EQUIPMENT_META: Record<EquipmentId, EquipmentMeta> = {
  personalSolar: {
    id: 'personalSolar',
    name: '太阳能板（个人）',
    description: '个人发电 +30 kW',
    width: 1,
    height: 1,
    power: 30
  },
  personalBattery: {
    id: 'personalBattery',
    name: '电池（个人）',
    description: '个人储能 50 MJ',
    width: 1,
    height: 2,
    power: 0,
    storage: 50
  },
  exoskeleton: {
    id: 'exoskeleton',
    name: '外骨骼',
    description: '全部生产槽位速度 +5%',
    width: 2,
    height: 2,
    power: -20
  },
  personalRobot: {
    id: 'personalRobot',
    name: '个人机器人',
    description: '全部建筑模块槽位 +1',
    width: 3,
    height: 3,
    power: -50
  },
  portableReactor: {
    id: 'portableReactor',
    name: '便携核反应堆',
    description: '个人发电 +750 kW',
    width: 3,
    height: 3,
    power: 750
  }
}

export const EQUIPMENT_IDS: EquipmentId[] = [
  'personalSolar',
  'personalBattery',
  'exoskeleton',
  'personalRobot',
  'portableReactor'
]

/** 工程服等级图标 */
export const SUIT_ICON: Record<SuitTier, string> = {
  basic: 'basicSuit',
  reinforced: 'reinforcedSuit',
  modular: 'modularSuit'
}

/** 装备使用独立图标；找不到的装备会回退到 Placeholder */
export const EQUIPMENT_ICON: Record<EquipmentId, string> = {
  personalSolar: 'portableSolarPanel',
  personalBattery: 'personalBattery',
  exoskeleton: 'exoskeleton',
  personalRobot: 'personalRobot',
  portableReactor: 'portableFissionReactor'
}
