import type { MaterialId, PowerStats } from '@/types/factory'
import type { TickReport } from './engine'

/**
 * 生产/消耗统计历史。
 *
 * 只保存在内存里，按「秒 → 分钟 → 小时」三层归档：
 * - 最近 1 小时保留逐 tick 原始桶，供 5s/1m/10m/1h 使用；
 * - 最近 7 天保留分钟桶，供 10h/50h 使用；
 * - 最近 30 天保留小时桶，供「全部」使用。
 *
 * 不落盘，重载页面后从空开始；统计界面会注明“本次会话”。
 */

export type StatRangeId = '5s' | '1m' | '10m' | '1h' | '10h' | '50h' | 'all'

export const STAT_RANGES: Array<{ id: StatRangeId; label: string; seconds: number }> = [
  { id: '5s', label: '5秒', seconds: 5 },
  { id: '1m', label: '1分', seconds: 60 },
  { id: '10m', label: '10分', seconds: 600 },
  { id: '1h', label: '1时', seconds: 3600 },
  { id: '10h', label: '10时', seconds: 36_000 },
  { id: '50h', label: '50时', seconds: 180_000 },
  { id: 'all', label: '全部', seconds: Infinity }
]

export interface StatBucket {
  /** 游戏时间（秒），桶结束时刻 */
  at: number
  /** 该桶覆盖的游戏秒数 */
  seconds: number
  produced: Record<string, number>
  consumed: Record<string, number>
  powerDemand: number
  powerSupplied: number
  powerInstalled: number
}

export interface StatSummary {
  produced: Record<string, number>
  consumed: Record<string, number>
  seconds: number
  powerDemand: number
  powerSupplied: number
  powerInstalled: number
  buckets: StatBucket[]
}

export interface StatPoint {
  at: number
  /** 每分钟产量/消耗量 */
  value: number
}

const RAW_SPAN = 3600
const MINUTE_SPAN = 7 * 24 * 3600
const HOUR_SPAN = 30 * 24 * 3600
const MAX_GRAPH_POINTS = 72

function addRecord(target: Record<string, number>, source: Record<string, number>): void {
  for (const [id, amount] of Object.entries(source)) {
    if (amount) target[id] = (target[id] ?? 0) + amount
  }
}

function emptyBucket(at: number): StatBucket {
  return {
    at,
    seconds: 0,
    produced: {},
    consumed: {},
    powerDemand: 0,
    powerSupplied: 0,
    powerInstalled: 0
  }
}

function mergeBucket(target: StatBucket, source: StatBucket): void {
  target.at = Math.max(target.at, source.at)
  target.seconds += source.seconds
  addRecord(target.produced, source.produced)
  addRecord(target.consumed, source.consumed)
  target.powerDemand += source.powerDemand
  target.powerSupplied += source.powerSupplied
  target.powerInstalled += source.powerInstalled
}

function powerInstalledOf(stats?: PowerStats): number {
  if (!stats) return 0
  return stats.thermal.installed + stats.solar.installed + stats.nuclear.installed
}

export class StatsHistory {
  private raw: StatBucket[] = []
  private minutes = new Map<number, StatBucket>()
  private hours = new Map<number, StatBucket>()
  private latestAt = 0
  private totalSeconds = 0

  record(at: number, seconds: number, report: TickReport, power?: PowerStats): void {
    if (seconds <= 0) return
    this.latestAt = Math.max(this.latestAt, at)
    this.totalSeconds += seconds

    const bucket = emptyBucket(at)
    bucket.seconds = seconds
    addRecord(bucket.produced, report.produced as Record<string, number>)
    addRecord(bucket.consumed, report.consumed as Record<string, number>)
    bucket.powerDemand = power?.demand ?? 0
    bucket.powerSupplied = power?.supplied ?? 0
    bucket.powerInstalled = powerInstalledOf(power)

    this.raw.push(bucket)
    while (this.raw.length > 0 && this.raw[0]!.at < at - RAW_SPAN) this.raw.shift()

    const minuteKey = Math.floor(at / 60)
    const minute = this.minutes.get(minuteKey) ?? emptyBucket(at)
    mergeBucket(minute, bucket)
    this.minutes.set(minuteKey, minute)
    for (const [key, value] of this.minutes) {
      if (value.at < at - MINUTE_SPAN) this.minutes.delete(key)
    }

    const hourKey = Math.floor(at / 3600)
    const hour = this.hours.get(hourKey) ?? emptyBucket(at)
    mergeBucket(hour, bucket)
    this.hours.set(hourKey, hour)
    for (const [key, value] of this.hours) {
      if (value.at < at - HOUR_SPAN) this.hours.delete(key)
    }
  }

  /** 指定时间范围的实际桶集合 */
  bucketsFor(range: StatRangeId): StatBucket[] {
    const rangeDef = STAT_RANGES.find(item => item.id === range) ?? STAT_RANGES[0]!
    if (rangeDef.seconds === Infinity) {
      const source = this.hours.size > 0 ? [...this.hours.values()] : this.raw
      return [...source].sort((a, b) => a.at - b.at)
    }
    const since = this.latestAt - rangeDef.seconds
    if (rangeDef.seconds <= 3600) return this.raw.filter(bucket => bucket.at >= since)
    if (rangeDef.seconds <= 180_000) {
      return [...this.minutes.values()].filter(bucket => bucket.at >= since).sort((a, b) => a.at - b.at)
    }
    return [...this.hours.values()].filter(bucket => bucket.at >= since).sort((a, b) => a.at - b.at)
  }

  summarize(range: StatRangeId): StatSummary {
    const buckets = this.bucketsFor(range)
    const summary: StatSummary = {
      produced: {},
      consumed: {},
      seconds: 0,
      powerDemand: 0,
      powerSupplied: 0,
      powerInstalled: 0,
      buckets
    }
    for (const bucket of buckets) {
      addRecord(summary.produced, bucket.produced)
      addRecord(summary.consumed, bucket.consumed)
      summary.seconds += bucket.seconds
      summary.powerDemand += bucket.powerDemand
      summary.powerSupplied += bucket.powerSupplied
      summary.powerInstalled += bucket.powerInstalled
    }
    return summary
  }

  /** 图形序列：按每分钟速率返回；自动把桶合并到最多 72 个点 */
  series(range: StatRangeId, side: 'produced' | 'consumed', material?: MaterialId): StatPoint[] {
    const buckets = this.bucketsFor(range)
    if (buckets.length === 0) return []
    const chunkSize = Math.max(1, Math.ceil(buckets.length / MAX_GRAPH_POINTS))
    const points: StatPoint[] = []
    for (let i = 0; i < buckets.length; i += chunkSize) {
      const chunk = buckets.slice(i, i + chunkSize)
      let amount = 0
      let seconds = 0
      for (const bucket of chunk) {
        seconds += bucket.seconds
        if (material) amount += bucket[side][material] ?? 0
        else {
          for (const value of Object.values(bucket[side])) amount += value
        }
      }
      const last = chunk[chunk.length - 1]!
      points.push({ at: last.at, value: seconds > 0 ? (amount / seconds) * 60 : 0 })
    }
    return points
  }

  /** 电力曲线：按每分钟平均 kW 返回 */
  powerSeries(range: StatRangeId, key: 'demand' | 'supplied' | 'installed'): StatPoint[] {
    const buckets = this.bucketsFor(range)
    if (buckets.length === 0) return []
    const field = key === 'demand' ? 'powerDemand' : key === 'supplied' ? 'powerSupplied' : 'powerInstalled'
    const chunkSize = Math.max(1, Math.ceil(buckets.length / MAX_GRAPH_POINTS))
    const points: StatPoint[] = []
    for (let i = 0; i < buckets.length; i += chunkSize) {
      const chunk = buckets.slice(i, i + chunkSize)
      let amount = 0
      let seconds = 0
      for (const bucket of chunk) {
        seconds += bucket.seconds
        amount += bucket[field]
      }
      const last = chunk[chunk.length - 1]!
      points.push({ at: last.at, value: seconds > 0 ? amount / seconds : 0 })
    }
    return points
  }

  /** 本次会话累计游戏秒数 */
  get sessionSeconds(): number {
    return this.totalSeconds
  }

  reset(): void {
    this.raw = []
    this.minutes.clear()
    this.hours.clear()
    this.latestAt = 0
    this.totalSeconds = 0
  }
}

const accountHistories = new WeakMap<object, StatsHistory>()

export function statsHistoryOf(account: object): StatsHistory {
  let history = accountHistories.get(account)
  if (!history) {
    history = new StatsHistory()
    accountHistories.set(account, history)
  }
  return history
}
