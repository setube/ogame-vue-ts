import type { MaterialId } from '@/types/factory'
import type { Player } from '@/types/game'
import type { World } from '@/core/types'
import {
  MARKET_MATCH_INTERVAL,
  MARKET_ORDER_TTL_DAYS,
  MARKET_FACTION_DEPTH,
  factionBuyPrice,
  factionSellPrice,
  marketFeeRate,
  tradableMaterials,
  withinPriceBand
} from '@/config/factory/market'
import type { MarketLogEntry, MarketOrder, OrderSide } from './market'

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
  if (!player) return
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

/** 服务端挂单 */
export function placeGlobalOrder(
  world: World,
  player: Player,
  side: OrderSide,
  material: MaterialId,
  price: number,
  amount: number,
  now: number
): { ok: true } | { ok: false; reason: string } {
  const market = world.globalMarket
  if (!market) return { ok: false, reason: '全局市场未启用' }
  const p = round2(price)
  const n = Math.floor(amount)
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(n) || n <= 0) return { ok: false, reason: '挂单参数无效' }
  if (!tradableMaterials().includes(material)) return { ok: false, reason: '该材料不可交易' }
  if (!withinPriceBand(material, p)) return { ok: false, reason: '价格超出基础价 ±50%' }
  if (side === 'sell') {
    if ((player.factory.factory.stock[material] ?? 0) < n) return { ok: false, reason: '仓库库存不足' }
    player.factory.factory.stock[material] = (player.factory.factory.stock[material] ?? 0) - n
  } else {
    const cost = round2(p * n)
    if (player.factory.market.credit < cost) return { ok: false, reason: '星币不足' }
    player.factory.market.credit = round2(player.factory.market.credit - cost)
  }
  market.orders.push({
    id: nextId(now),
    ownerId: player.id,
    side,
    material,
    price: p,
    amount: n,
    createdAt: now,
    expiresAt: now + ORDER_TTL_SECONDS
  })
  syncGlobalMarketMirror(world)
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
  for (const order of expired) refund(world, order)
  market.orders = market.orders.filter(order => order.expiresAt > now)
}

/** 撮合一次全局订单簿，返回成交笔数 */
export function matchGlobalMarket(world: World, now: number): number {
  const market = world.globalMarket
  if (!market) return 0
  expireGlobalOrders(world, now)

  let fills = 0
  for (const material of tradableMaterials()) {
    const mine = market.orders.filter(order => order.material === material)
    const buys = mine.filter(order => order.side === 'buy').sort((a, b) => b.price - a.price || a.createdAt - b.createdAt)
    const sells = mine.filter(order => order.side === 'sell').sort((a, b) => a.price - b.price || a.createdAt - b.createdAt)
    let bi = 0
    let si = 0
    while (bi < buys.length && si < sells.length) {
      const buy = buys[bi]!
      const sell = sells[si]!
      if (buy.price < sell.price) break
      if (buy.amount <= 0) {
        bi += 1
        continue
      }
      if (sell.amount <= 0) {
        si += 1
        continue
      }
      const buyer = findPlayer(world, buy.ownerId)
      const seller = findPlayer(world, sell.ownerId)
      if (!buyer || !seller) {
        if (!buyer) bi += 1
        if (!seller) si += 1
        continue
      }
      const units = Math.min(buy.amount, sell.amount)
      const tradePrice = sell.price
      const gross = round2(tradePrice * units)
      const fee = round2(gross * marketFeeRate(seller.factory.market.minersGuildRep))
      buy.amount -= units
      sell.amount -= units

      buyer.factory.factory.stock[material] = (buyer.factory.factory.stock[material] ?? 0) + units
      buyer.factory.market.credit = round2(buyer.factory.market.credit + (buy.price - tradePrice) * units)
      seller.factory.market.credit = round2(seller.factory.market.credit + gross - fee)
      buyer.factory.market.minersGuildRep = Math.min(1000, buyer.factory.market.minersGuildRep + units / 10_000)
      seller.factory.market.minersGuildRep = Math.min(1000, seller.factory.market.minersGuildRep + units / 10_000)

      pushLog(buyer, { time: now, material, side: 'buy', units, price: tradePrice, fee: 0, counterparty: 'player' })
      pushLog(seller, { time: now, material, side: 'sell', units, price: tradePrice, fee, counterparty: 'player' })
      fills += 1
      if (buy.amount <= 0) bi += 1
      if (sell.amount <= 0) si += 1
    }
    // 2. 矿业公会常驻盘补足：卖单按公会收购价、买单按公会出售价成交
    const fBuy = factionBuyPrice(material)
    const fSell = factionSellPrice(material)
    let sellDepth = MARKET_FACTION_DEPTH
    for (const sell of sells) {
      if (sell.amount <= 0 || sellDepth <= 0) continue
      if (sell.price > fBuy) continue
      const seller = findPlayer(world, sell.ownerId)
      if (!seller) continue
      const units = Math.min(sell.amount, sellDepth)
      sell.amount -= units
      sellDepth -= units
      const gross = round2(fBuy * units)
      const fee = round2(gross * marketFeeRate(seller.factory.market.minersGuildRep))
      seller.factory.market.credit = round2(seller.factory.market.credit + gross - fee)
      seller.factory.market.minersGuildRep = Math.min(1000, seller.factory.market.minersGuildRep + units / 10_000)
      pushLog(seller, { time: now, material, side: 'sell', units, price: fBuy, fee, counterparty: 'faction' })
      fills += 1
    }
    let buyDepth = MARKET_FACTION_DEPTH
    for (const buy of buys) {
      if (buy.amount <= 0 || buyDepth <= 0) continue
      if (buy.price < fSell) continue
      const buyer = findPlayer(world, buy.ownerId)
      if (!buyer) continue
      const units = Math.min(buy.amount, buyDepth)
      buy.amount -= units
      buyDepth -= units
      buyer.factory.factory.stock[material] = (buyer.factory.factory.stock[material] ?? 0) + units
      buyer.factory.market.credit = round2(buyer.factory.market.credit + (buy.price - fSell) * units)
      buyer.factory.market.minersGuildRep = Math.min(1000, buyer.factory.market.minersGuildRep + units / 10_000)
      pushLog(buyer, { time: now, material, side: 'buy', units, price: fSell, fee: 0, counterparty: 'faction' })
      fills += 1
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
