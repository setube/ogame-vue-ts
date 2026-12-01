import { SHIP_COSTS, SOLAR_SATELLITE_MAX_COUNT, SOLAR_SATELLITE_POWER } from './balance'

export type ShipRole = 'combat' | 'cargo' | 'colony' | 'utility' | 'flagship'

export interface ShipMeta {
  role: ShipRole
  roleLabel: string
  description: string
  effect: string
}

export const SHIP_ROLE_LABELS: Record<ShipRole, string> = {
  combat: '战斗舰',
  cargo: '运输舰',
  colony: '殖民舰',
  utility: '特种舰',
  flagship: '旗舰'
}

const COMBAT_DESCRIPTION = '编入前哨舰队，参与派系委托与巢穴清剿；提供舰队战斗力。'

export const SHIP_META: Record<string, ShipMeta> = {
  轻型战斗机: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '廉价快速的主力护航舰，适合早期清剿和商队护航。',
    effect: '舰队战斗力 +10'
  },
  重型战斗机: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '装甲与火力均衡的中坚战斗舰。',
    effect: '舰队战斗力 +10'
  },
  巡洋舰: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '兼顾火力与续航的中型战舰，适合长期巡逻。',
    effect: '舰队战斗力 +10'
  },
  战列舰: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '重型主炮平台，舰队决战的核心战力。',
    effect: '舰队战斗力 +10'
  },
  战列巡洋舰: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '高速战列舰，兼具重火力与机动性。',
    effect: '舰队战斗力 +10'
  },
  轰炸机: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '专门压制大型目标的重型攻击舰。',
    effect: '舰队战斗力 +10'
  },
  驱逐舰: {
    role: 'combat',
    roleLabel: SHIP_ROLE_LABELS.combat,
    description: '反轻型舰与护航多面手。',
    effect: '舰队战斗力 +10'
  },
  小型货船: {
    role: 'cargo',
    roleLabel: SHIP_ROLE_LABELS.cargo,
    description: '前哨运输的起点货船，负责把矿石运回母星。',
    effect: '运输容量 +600'
  },
  大型货船: {
    role: 'cargo',
    roleLabel: SHIP_ROLE_LABELS.cargo,
    description: '大容量远洋货船，是高吞吐前哨的主力。',
    effect: '运输容量 +2,500'
  },
  殖民船: {
    role: 'colony',
    roleLabel: SHIP_ROLE_LABELS.colony,
    description: '建立新前哨所必需的一次性殖民舰。',
    effect: '建立前哨；运输容量 +5,000'
  },
  回收船: {
    role: 'cargo',
    roleLabel: SHIP_ROLE_LABELS.cargo,
    description: '兼顾回收与运输的工程船，能承担前哨物流。',
    effect: '运输容量 +800'
  },
  间谍卫星: {
    role: 'utility',
    roleLabel: SHIP_ROLE_LABELS.utility,
    description: '为星图扫描提供情报支援，缩短同一恒星系的扫描冷却。',
    effect: '每颗扫描冷却 -5%（最低 60% 冷却）'
  },
  太阳能卫星: {
    role: 'utility',
    roleLabel: SHIP_ROLE_LABELS.utility,
    description: '展开太阳能板，为母星电网补充光电装机；卫星群越大，阵列联动增幅越高。',
    effect: `母星光电 +${SOLAR_SATELLITE_POWER}kW/颗 · 每 10 颗 +5%，增幅无上限（最多 ${SOLAR_SATELLITE_MAX_COUNT} 颗）`
  },
  暗物质采集船: {
    role: 'utility',
    roleLabel: SHIP_ROLE_LABELS.utility,
    description: '在深空收集暗物质，为蓝图和特殊工程提供燃料。',
    effect: '暗物质 +1/小时'
  },
  死星: {
    role: 'flagship',
    roleLabel: SHIP_ROLE_LABELS.flagship,
    description: '帝国级旗舰，提供强大战斗力，但建造成本极高。',
    effect: '旗舰战斗力 +10；可参与巢穴清剿'
  }
}

export const SHIP_NAMES = Object.keys(SHIP_COSTS)

export function shipMeta(name: string): ShipMeta {
  return (
    SHIP_META[name] ?? {
      role: 'combat',
      roleLabel: '舰船',
      description: COMBAT_DESCRIPTION,
      effect: '舰队战力'
    }
  )
}
