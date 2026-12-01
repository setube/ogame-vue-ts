/** 区域颜色：同时兼顾浅色/深色背景下的可读性，遮罩用低透明度。 */
export interface ZoneColorOption {
  id: string
  name: string
  color: string
}

export const ZONE_COLORS: ZoneColorOption[] = [
  { id: 'blue', name: '科技蓝', color: '#3b82f6' },
  { id: 'emerald', name: '生产绿', color: '#10b981' },
  { id: 'amber', name: '警戒黄', color: '#f59e0b' },
  { id: 'violet', name: '研究紫', color: '#8b5cf6' },
  { id: 'rose', name: '动力红', color: '#f43f5e' },
  { id: 'cyan', name: '流体青', color: '#06b6d4' },
  { id: 'orange', name: '冶炼橙', color: '#f97316' },
  { id: 'lime', name: '物流绿', color: '#84cc16' },
  { id: 'fuchsia', name: '特殊品红', color: '#d946ef' },
  { id: 'slate', name: '仓储灰蓝', color: '#64748b' }
]

export const DEFAULT_ZONE_COLOR = ZONE_COLORS[0]!.color

export function zoneColorName(color: string): string {
  return ZONE_COLORS.find(item => item.color.toLowerCase() === color.toLowerCase())?.name ?? color
}
