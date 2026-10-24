import type { MaterialId, PlanetFactory } from '@/types/factory'
import { MATERIALS } from '@/config/factory/materials'
import {
  MARKET_MATCH_INTERVAL,
  MARKET_ORDER_TTL_DAYS,
  MARKET_PRICE_DEVIATION,
  MARKET_REP_MAX,
  MARKET_REP_PER_TRADE_VOLUME,
  basePrice,
  factionBuyPrice,
  factionSellPrice,
  marketFeeRate,
  tradableMaterials,
  withinPriceBand
} from '@/config/factory/market'

/**
 * 异步市场撮合引擎，对应规划书 §9.2。
 * 卖单占用仓库、买单冻结星币；每 60 秒撮合一次，7 天过期自动撤回。
 * 撮合顺序：价格优先，同价按挂单时间，玩家单优先于派系单。
 * 派系常驻盘每种材料 5000 单位深度，买价 = 基础价 × 0.95，卖价 = 基础价 × 1.05。
 */

/** 挂单方向：买入 / 卖出 */
export type OrderSide = 'buy' | 'sell'

/** 玩家挂单：不预扣星币或材料，成交时原子结算 */
export interface MarketOrder {
  id: string
  side: OrderSide
  material: MaterialId
  /** 挂单单价 */
  price: number
  /** 剩余数量 */
  amount: number
  /** 挂单世界时间（秒） */
  createdAt: number
  /** 过期时间：玩家自选，最长 7 天 */
  expiresAt: number
  /** 旧存档预扣标记；新订单为 false */
  escrow?: boolean
}

/** 市场失败/过期通知 */
export interface MarketNotice {
  id: string
  time: number
  text: string
  kind: 'failed' | 'expired' | 'info'
}

/** 市场公开订单（不含玩家私有字段） */
export interface PublicMarketOrder extends MarketOrder {
  ownerName?: string
  mine?: boolean
}

/** 成交记录 */
export interface MarketLogEntry {
  time: number
  material: MaterialId
  /** 玩家所处方向 */
  side: OrderSide
  units: number
  price: number
  /** 玩家支付的手续费 */
  fee: number
  /** 对手方：矿业公会常驻盘或玩家挂单 */
  counterparty: 'faction' | 'player'
}

/** 市场账户状态，随工厂存档持久化 */
export interface MarketState {
  /** 星币，不占仓库，跨周目保留 */
  credit: number
  /** 矿业公会声望 0~1000，成交额每 10,000 单位 +1 */
  minersGuildRep: number
  /** 玩家挂单 */
  orders: MarketOrder[]
  /** 市场公开订单簿（联机时包含其他玩家） */
  book?: PublicMarketOrder[]
  /** 撮合失败/过期通知 */
  notices?: MarketNotice[]
  /** 下次撮合的世界时间（秒） */
  nextMatchAt: number
  /** 最近成交记录 */
  log: MarketLogEntry[]
  /** 服务端全局市场：订单簿由全局撮合器维护 */
  global?: boolean
}

const ORDER_TTL_SECONDS = MARKET_ORDER_TTL_DAYS * 86400
const NOTICE_LIMIT = 20
const LOG_LIMIT = 30
let orderSeq = 0
let noticeSeq = 0

function nextOrderId(now: number): string {
  orderSeq += 1
  return `mo${now.toString(36)}${orderSeq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
}

function pushNotice(market: MarketState, text: string, kind: MarketNotice['kind'], now: number): void {
  if (!Array.isArray(market.notices)) market.notices = []
  noticeSeq += 1
  market.notices.push({ id: `mn${now.toString(36)}${noticeSeq.toString(36)}`, time: now, text, kind })
  if (market.notices.length > NOTICE_LIMIT) market.notices.splice(0, market.notices.length - NOTICE_LIMIT)
}

export function createMarketState(now = 0): MarketState {
  return { credit: 0, minersGuildRep: 0, orders: [], book: [], notices: [], nextMatchAt: now + MARKET_MATCH_INTERVAL, log: [] }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export type PlaceResult = { ok: true } | { ok: false; reason: string }

/**
 * 玩家挂单：不预扣星币或材料，成交时再原子结算。
 * expiresIn 为玩家自选有效期（秒），最长 7 天。
 */
export function placeOrder(
  market: MarketState,
  _factory: PlanetFactory,
  side: OrderSide,
  material: MaterialId,
  price: number,
  amount: number,
  now: number,
  expiresIn = ORDER_TTL_SECONDS
): PlaceResult {
  const p = round2(price)
  const n = Math.floor(amount)
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(n) || n <= 0) return { ok: false, reason: '挂单参数无效' }
  if (!tradableMaterials().includes(material)) return { ok: false, reason: '该材料不可交易' }
  if (!withinPriceBand(material, p)) return { ok: false, reason: '价格超出基础价 ±50%' }
  const ttl = Math.max(60, Math.min(ORDER_TTL_SECONDS, Math.floor(expiresIn)))
  market.orders.push({
    id: nextOrderId(now),
    side,
    material,
    price: p,
    amount: n,
    createdAt: now,
    expiresAt: now + ttl,
    escrow: false
  })
  return { ok: true }
}

/** 公会即时交易：即时结算，不进入订单簿 */
export function guildTrade(
  market: MarketState,
  factory: PlanetFactory,
  side: OrderSide,
  material: MaterialId,
  amount: number,
  now: number
): PlaceResult {
  const n = Math.floor(amount)
  if (!Number.isFinite(n) || n <= 0) return { ok: false, reason: '交易数量无效' }
  if (!tradableMaterials().includes(material)) return { ok: false, reason: '该材料不可交易' }
  const price = side === 'buy' ? factionSellPrice(material) : factionBuyPrice(material)
  if (side === 'sell') {
    if ((factory.stock[material] ?? 0) < n) return { ok: false, reason: '仓库库存不足' }
    factory.stock[material] = (factory.stock[material] ?? 0) - n
    const gross = round2(price * n)
    const fee = round2(gross * marketFeeRate(market.minersGuildRep))
    market.credit = round2(market.credit + gross - fee)
    addRep(market, n)
    pushLog(market, { time: now, material, side: 'sell', units: n, price, fee, counterparty: 'faction' })
  } else {
    const gross = round2(price * n)
    if (market.credit < gross) return { ok: false, reason: '星币不足' }
    market.credit = round2(market.credit - gross)
    factory.stock[material] = (factory.stock[material] ?? 0) + n
    addRep(market, n)
    pushLog(market, { time: now, material, side: 'buy', units: n, price, fee: 0, counterparty: 'faction' })
  }
  return { ok: true }
}

function refundOrder(market: MarketState, factory: PlanetFactory, order: MarketOrder) {
  if (!order.escrow) return
  if (order.side === 'sell') factory.stock[order.material] = (factory.stock[order.material] ?? 0) + order.amount
  else market.credit = round2(market.credit + order.price * order.amount)
}

/** 撤回挂单：仅旧版预扣订单需要返还；新版挂单不占用资产 */
export function cancelOrder(market: MarketState, factory: PlanetFactory, orderId: string): boolean {
  const idx = market.orders.findIndex(o => o.id === orderId)
  if (idx < 0) return false
  const order = market.orders[idx]!
  refundOrder(market, factory, order)
  market.orders.splice(idx, 1)
  return true
}

/** 撤回全部挂单（周目重置时调用），返回撤回数量 */
export function cancelAllOrders(market: MarketState, factory: PlanetFactory): number {
  const count = market.orders.length
  for (const o of market.orders) refundOrder(market, factory, o)
  market.orders = []
  return count
}

/** 过期挂单自动撤回，返回撤回数量 */
export function expireOrders(market: MarketState, factory: PlanetFactory, now: number): number {
  const expired = market.orders.filter(o => o.expiresAt <= now)
  for (const o of expired) {
    refundOrder(market, factory, o)
    if (!o.escrow) {
      pushNotice(market, `${o.side === 'buy' ? '买入' : '卖出'} ${MATERIALS[o.material]?.name ?? o.material} 挂单已过期`, 'expired', now)
    }
  }
  market.orders = market.orders.filter(o => o.expiresAt > now)
  return expired.length
}

/**
 * 市场参考价：基础价 × (1 + 需求/供给 × 0.1)，钳制在 ±50% 带内。
 * 需求/供给取玩家挂单数量（派系常驻盘不计入，否则恒为 1）。
 */
export function marketPrice(market: MarketState, material: MaterialId): number {
  const base = basePrice(material)
  let demand = 0
  let supply = 0
  for (const o of market.orders) {
    if (o.material !== material) continue
    if (o.side === 'buy') demand += o.amount
    else supply += o.amount
  }
  let price = base
  if (demand > 0 && supply === 0) price = base * 1.5
  else if (supply > 0) price = base * (1 + (demand / supply) * 0.1)
  const lo = base * (1 - MARKET_PRICE_DEVIATION)
  const hi = base * (1 + MARKET_PRICE_DEVIATION)
  return round2(Math.max(lo, Math.min(hi, price)))
}

function addRep(market: MarketState, units: number) {
  market.minersGuildRep = Math.min(MARKET_REP_MAX, market.minersGuildRep + units / MARKET_REP_PER_TRADE_VOLUME)
}

/** 记录成交并裁剪长度 */
function pushLog(market: MarketState, entry: MarketLogEntry) {
  market.log.push(entry)
  if (market.log.length > LOG_LIMIT) market.log.splice(0, market.log.length - LOG_LIMIT)
}

/**
 * 玩家挂单撮合（每 60 秒）：
 * - 不使用价格优先/竞拍，严格按挂单时间先进先出；
 * - 成交价采用先挂单一方的价格；
 * - 成交瞬间才校验星币与库存，校验失败的通知对应玩家并移除挂单；
 * - 单线程内完成扣款/入库，避免两个买家同时买到同一批货。
 */
export function matchMarket(market: MarketState, factory: PlanetFactory, now: number): MarketLogEntry[] {
  const entries: MarketLogEntry[] = []
  const feeRate = marketFeeRate(market.minersGuildRep)

  for (const material of tradableMaterials()) {
    const mine = market.orders.filter(o => o.material === material && !o.escrow)
    const buys = mine.filter(o => o.side === 'buy').sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    const sells = mine.filter(o => o.side === 'sell').sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    let bi = 0
    let si = 0
    let filled = false
    let lastPrice = 0

    while (bi < buys.length && si < sells.length) {
      const buy = buys[bi]!
      const sell = sells[si]!
      if (buy.amount <= 0) {
        bi += 1
        continue
      }
      if (sell.amount <= 0) {
        si += 1
        continue
      }
      if (buy.price < sell.price) break

      const units = Math.min(buy.amount, sell.amount)
      const maker = buy.createdAt <= sell.createdAt ? buy : sell
      const tradePrice = maker.price
      const gross = round2(tradePrice * units)
      const fee = round2(gross * feeRate)

      if (market.credit < gross) {
        buy.amount = 0
        pushNotice(market, `买入 ${MATERIALS[material]?.name ?? material} 失败：星币不足`, 'failed', now)
        bi += 1
        continue
      }
      if ((factory.stock[material] ?? 0) < units) {
        sell.amount = 0
        pushNotice(market, `卖出 ${MATERIALS[material]?.name ?? material} 失败：库存不足`, 'failed', now)
        si += 1
        continue
      }

      market.credit = round2(market.credit - gross)
      factory.stock[material] = (factory.stock[material] ?? 0) + units
      factory.stock[material] = (factory.stock[material] ?? 0) - units
      market.credit = round2(market.credit + gross - fee)
      addRep(market, units)

      const entry: MarketLogEntry = { time: now, material, side: 'sell', units, price: tradePrice, fee, counterparty: 'player' }
      entries.push(entry)
      pushLog(market, entry)
      buy.amount -= units
      sell.amount -= units
      filled = true
      lastPrice = tradePrice
      if (buy.amount <= 0) bi += 1
      if (sell.amount <= 0) si += 1
    }

    if (filled) {
      for (const buy of buys) {
        if (buy.amount <= 0 || buy.price < lastPrice) continue
        buy.amount = 0
        pushNotice(market, `买入 ${MATERIALS[material]?.name ?? material} 失败：已被先到的买家买走`, 'failed', now)
      }
      for (const sell of sells) {
        if (sell.amount <= 0 || sell.price > lastPrice) continue
        sell.amount = 0
        pushNotice(market, `卖出 ${MATERIALS[material]?.name ?? material} 失败：已被先到的卖家卖出`, 'failed', now)
      }
    }
  }

  market.orders = market.orders.filter(o => o.amount > 0)
  return entries
}
