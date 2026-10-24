import type { MaterialId } from '@/types/factory'
import type { Player } from '@/types/game'
import type { World } from '@/core/types'
import {
  MARKET_MATCH_INTERVAL,
  MARKET_ORDER_TTL_DAYS,
  factionBuyPrice,
  factionSellPrice,
  marketFeeRate,
  tradableMaterials,
  withinPriceBand
} from '@/config/factory/market'
import { MATERIALS } from '@/config/factory/materials'
import type { MarketLogEntry, MarketNotice, MarketOrder, OrderSide } from './market'

/**
 * 服务端全局异步市场（§9.2）。
 *
 * 与单机本地市场的区别：订单簿跨玩家共享，成交时把材料/星币结算到各自账户。
 * 客户端仍然只看到自己的挂单（由 Player.factory.market.orders 镜像）。
 */
export interface GlobalOrder extends MarketOrder {
  ownerId: string
}

export interface GlobalMarketState {
  orders: GlobalOrder[]
  nextMatchAt: number
}

const ORDER_TTL_SECONDS = MARKET_ORDER_TTL_DAYS * 86400
const LOG_LIMIT = 30
let seq = 0

const round2 = (n: number): number => Math.round(n * 100) / 100

export function createGlobalMarketState(now = 0): GlobalMarketState {
  return { orders: [], nextMatchAt: now + MARKET_MATCH_INTERVAL }
}

function nextId(now: number): string {
  seq += 1
  return `gmo${now.toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
}

function findPlayer(world: World, ownerId: string): Player | undefined {
  return world.players?.find(player => player.id === ownerId)
}

function accounts(world: World): Player[] {
  return world.players ?? [world.player]
}

/** 把全局订单簿同步成每个玩家自己的订单镜像 */
export function syncGlobalMarketMirror(world: World): void {
  const market = world.globalMarket
  if (!market) return
  for (const player of accounts(world)) {
    const own = market.orders
      .filter(order => order.ownerId === player.id)
      .map(({ ownerId: _ownerId, ...order }) => order)
    player.factory.market.orders = own
    player.factory.market.book = market.orders.map(order => {
      const { ownerId, ...publicOrder } = order
      return {
        ...publicOrder,
        ownerName: findPlayer(world, ownerId)?.name ?? '未知玩家',
        mine: ownerId === player.id
      }
    })
    player.factory.market.nextMatchAt = market.nextMatchAt
    player.factory.market.global = true
  }
}

function refund(world: World, order: GlobalOrder): void {
  const player = findPlayer(world, order.ownerId)
  if (!player || !order.escrow) return
  if (order.side === 'sell') {
    player.factory.factory.stock[order.material] = (player.factory.factory.stock[order.material] ?? 0) + order.amount
  } else {
    player.factory.market.credit = round2(player.factory.market.credit + order.price * order.amount)
  }
}

function pushLog(player: Player, entry: MarketLogEntry): void {
  player.factory.market.log.push(entry)
  if (player.factory.market.log.length > LOG_LIMIT) {
    player.factory.market.log.splice(0, player.factory.market.log.length - LOG_LIMIT)
  }
}

function pushNotice(player: Player, text: string, kind: MarketNotice['kind'], now: number): void {
  const market = player.factory.market
  if (!Array.isArray(market.notices)) market.notices = []
  market.notices.push({ id: `mn${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, time: now, text, kind })
  if (market.notices.length > LOG_LIMIT) market.notices.splice(0, market.notices.length - LOG_LIMIT)
}



/** 服务端玩家挂单：不预扣资产，成交时结算 */
export function placeGlobalOrder(
  world: World,
  player: Player,
  side: OrderSide,
  material: MaterialId,
  price: number,
  amount: number,
  now: number,
  expiresIn = ORDER_TTL_SECONDS
): { ok: true } | { ok: false; reason: string } {
  const market = world.globalMarket
  if (!market) return { ok: false, reason: '全局市场未启用' }
  const p = round2(price)
  const n = Math.floor(amount)
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(n) || n <= 0) return { ok: false, reason: '挂单参数无效' }
  if (!tradableMaterials().includes(material)) return { ok: false, reason: '该材料不可交易' }
  if (!withinPriceBand(material, p)) return { ok: false, reason: '价格超出基础价 ±50%' }
  const ttl = Math.max(60, Math.min(ORDER_TTL_SECONDS, Math.floor(expiresIn)))
  market.orders.push({
    id: nextId(now),
    ownerId: player.id,
    side,
    material,
    price: p,
    amount: n,
    createdAt: now,
    expiresAt: now + ttl,
    escrow: false
  })
  syncGlobalMarketMirror(world)
  return { ok: true }
}

/** 公会即时交易（服务端） */
export function guildTradeGlobal(
  _world: World,
  player: Player,
  side: OrderSide,
  material: MaterialId,
  amount: number,
  now: number
): { ok: true } | { ok: false; reason: string } {
  const n = Math.floor(amount)
  if (!Number.isFinite(n) || n <= 0) return { ok: false, reason: '交易数量无效' }
  if (!tradableMaterials().includes(material)) return { ok: false, reason: '该材料不可交易' }
  const market = player.factory.market
  const price = side === 'buy' ? factionSellPrice(material) : factionBuyPrice(material)
  if (side === 'sell') {
    if ((player.factory.factory.stock[material] ?? 0) < n) return { ok: false, reason: '仓库库存不足' }
    player.factory.factory.stock[material] = (player.factory.factory.stock[material] ?? 0) - n
    const gross = round2(price * n)
    const fee = round2(gross * marketFeeRate(market.minersGuildRep))
    market.credit = round2(market.credit + gross - fee)
    market.minersGuildRep = Math.min(1000, market.minersGuildRep + n / 10_000)
    pushLog(player, { time: now, material, side: 'sell', units: n, price, fee, counterparty: 'faction' })
  } else {
    const gross = round2(price * n)
    if (market.credit < gross) return { ok: false, reason: '星币不足' }
    market.credit = round2(market.credit - gross)
    player.factory.factory.stock[material] = (player.factory.factory.stock[material] ?? 0) + n
    market.minersGuildRep = Math.min(1000, market.minersGuildRep + n / 10_000)
    pushLog(player, { time: now, material, side: 'buy', units: n, price, fee: 0, counterparty: 'faction' })
  }
  return { ok: true }
}

/** 服务端撤单 */
export function cancelGlobalOrder(world: World, player: Player, orderId: string): boolean {
  const market = world.globalMarket
  if (!market) return false
  const index = market.orders.findIndex(order => order.id === orderId && order.ownerId === player.id)
  if (index < 0) return false
  refund(world, market.orders[index]!)
  market.orders.splice(index, 1)
  syncGlobalMarketMirror(world)
  return true
}

/** 服务端撤回某玩家全部挂单 */
export function cancelAllGlobalOrders(world: World, player: Player): number {
  const market = world.globalMarket
  if (!market) return 0
  const mine = market.orders.filter(order => order.ownerId === player.id)
  for (const order of mine) refund(world, order)
  market.orders = market.orders.filter(order => order.ownerId !== player.id)
  syncGlobalMarketMirror(world)
  return mine.length
}

/** 过期撤单 */
function expireGlobalOrders(world: World, now: number): void {
  const market = world.globalMarket
  if (!market) return
  const expired = market.orders.filter(order => order.expiresAt <= now)
  for (const order of expired) {
    const player = findPlayer(world, order.ownerId)
    if (player && !order.escrow) {
      pushNotice(player, `${order.side === 'buy' ? '买入' : '卖出'} ${MATERIALS[order.material]?.name ?? order.material} 挂单已过期`, 'expired', now)
    }
    refund(world, order)
  }
  market.orders = market.orders.filter(order => order.expiresAt > now)
}

/** 撮合一次全局订单簿，返回成交笔数（FIFO，无竞拍） */
export function matchGlobalMarket(world: World, now: number): number {
  const market = world.globalMarket
  if (!market) return 0
  expireGlobalOrders(world, now)

  let fills = 0
  for (const material of tradableMaterials()) {
    const mine = market.orders.filter(order => order.material === material && !order.escrow)
    const buys = mine.filter(order => order.side === 'buy').sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    const sells = mine.filter(order => order.side === 'sell').sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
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

      const buyer = findPlayer(world, buy.ownerId)
      const seller = findPlayer(world, sell.ownerId)
      if (!buyer) {
        buy.amount = 0
        bi += 1
        continue
      }
      if (!seller) {
        sell.amount = 0
        si += 1
        continue
      }

      const units = Math.min(buy.amount, sell.amount)
      const maker = buy.createdAt <= sell.createdAt ? buy : sell
      const tradePrice = maker.price
      const gross = round2(tradePrice * units)
      const fee = round2(gross * marketFeeRate(seller.factory.market.minersGuildRep))

      if (buyer.factory.market.credit < gross) {
        buy.amount = 0
        pushNotice(buyer, `买入 ${MATERIALS[material]?.name ?? material} 失败：星币不足`, 'failed', now)
        bi += 1
        continue
      }
      if ((seller.factory.factory.stock[material] ?? 0) < units) {
        sell.amount = 0
        pushNotice(seller, `卖出 ${MATERIALS[material]?.name ?? material} 失败：库存不足`, 'failed', now)
        si += 1
        continue
      }

      buyer.factory.market.credit = round2(buyer.factory.market.credit - gross)
      buyer.factory.factory.stock[material] = (buyer.factory.factory.stock[material] ?? 0) + units
      seller.factory.factory.stock[material] = (seller.factory.factory.stock[material] ?? 0) - units
      seller.factory.market.credit = round2(seller.factory.market.credit + gross - fee)
      buyer.factory.market.minersGuildRep = Math.min(1000, buyer.factory.market.minersGuildRep + units / 10_000)
      seller.factory.market.minersGuildRep = Math.min(1000, seller.factory.market.minersGuildRep + units / 10_000)

      pushLog(buyer, { time: now, material, side: 'buy', units, price: tradePrice, fee: 0, counterparty: 'player' })
      pushLog(seller, { time: now, material, side: 'sell', units, price: tradePrice, fee, counterparty: 'player' })
      buy.amount -= units
      sell.amount -= units
      filled = true
      lastPrice = tradePrice
      fills += 1
      if (buy.amount <= 0) bi += 1
      if (sell.amount <= 0) si += 1
    }

    if (filled) {
      for (const buy of buys) {
        if (buy.amount <= 0 || buy.price < lastPrice) continue
        const buyer = findPlayer(world, buy.ownerId)
        if (buyer) pushNotice(buyer, `买入 ${MATERIALS[material]?.name ?? material} 失败：已被先到的买家买走`, 'failed', now)
        buy.amount = 0
      }
      for (const sell of sells) {
        if (sell.amount <= 0 || sell.price > lastPrice) continue
        const seller = findPlayer(world, sell.ownerId)
        if (seller) pushNotice(seller, `卖出 ${MATERIALS[material]?.name ?? material} 失败：已被先到的卖家卖出`, 'failed', now)
        sell.amount = 0
      }
    }
  }

  market.orders = market.orders.filter(order => order.amount > 0)
  syncGlobalMarketMirror(world)
  return fills
}

/** 服务端每 tick 调用：到 60 秒撮合点才撮合 */
export function tickGlobalMarket(world: World, now: number): number {
  const market = world.globalMarket
  if (!market || now < market.nextMatchAt) return 0
  const fills = matchGlobalMarket(world, now)
  market.nextMatchAt = now + MARKET_MATCH_INTERVAL
  syncGlobalMarketMirror(world)
  return fills
}
