/**
 * 市场规则冒烟：公会即时交易、玩家 FIFO 挂单、无预扣、失败通知与过期。
 * 运行：pnpm run smoke:factory-market
 */
import assert from 'node:assert/strict'
import { basePrice, factionBuyPrice, factionSellPrice, marketFeeRate, tradableMaterials } from '@/config/factory/market'
import { createFactoryState } from '@/logic/factory/engine'
import {
  cancelOrder,
  createMarketState,
  expireOrders,
  guildTrade,
  matchMarket,
  placeOrder
} from '@/logic/factory/market'

const near = (a: number, b: number, msg: string) => {
  assert.ok(Math.abs(a - b) < 0.02, `${msg}：期望 ${b}，实际 ${a}`)
}

// ---------- 基础价/可交易集合 ----------
near(basePrice('ironOre'), 1.0, '铁矿石锚点')
near(basePrice('ironPlate'), 1.2, '铁板锚点')
assert.ok(tradableMaterials().includes('ironPlate'))
assert.ok(!tradableMaterials().includes('water'))

// ---------- 玩家挂单不预扣资产 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 100
  assert.ok(placeOrder(market, factory, 'sell', 'ironPlate', 1.2, 50, 10, 3600).ok)
  assert.equal(factory.stock.ironPlate, 100, '玩家挂卖单不应预扣库存')
  assert.ok(placeOrder(market, factory, 'buy', 'ironPlate', 1.2, 20, 10, 3600).ok)
  assert.equal(market.credit, 0, '玩家挂买单不应预扣星币')
  assert.ok(cancelOrder(market, factory, market.orders[0]!.id), '取消挂单')
  assert.equal(factory.stock.ironPlate, 100, '取消挂单不应重复返还库存')
}

// ---------- 公会即时交易 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 100
  const result = guildTrade(market, factory, 'sell', 'ironPlate', 100, 10)
  assert.ok(result.ok)
  assert.equal(factory.stock.ironPlate, 0, '公会卖出即时扣库存')
  near(market.credit, factionBuyPrice('ironPlate') * 100 * (1 - marketFeeRate(0)), '公会收购即时入账')
  assert.equal(market.orders.length, 0, '公会交易不进入订单簿')

  const before = market.credit
  const buy = guildTrade(market, factory, 'buy', 'ironPlate', 10, 20)
  assert.ok(buy.ok)
  assert.equal(factory.stock.ironPlate, 10, '公会买入即时入仓')
  near(market.credit, before - factionSellPrice('ironPlate') * 10, '公会买入即时扣款')
}

// ---------- 玩家挂单 FIFO，先到先成交 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 100
  market.credit = 1000
  // 先挂买单，后挂卖单；成交价取先挂单一方的价格
  assert.ok(placeOrder(market, factory, 'buy', 'ironPlate', 1.3, 10, 0, 3600).ok)
  assert.ok(placeOrder(market, factory, 'sell', 'ironPlate', 1.0, 10, 1, 3600).ok)
  const entries = matchMarket(market, factory, 60)
  assert.equal(entries.length, 1, '应成交一笔')
  near(entries[0]!.price, 1.3, '成交价取先挂单价格')
  assert.equal(market.orders.length, 0, '全部成交后清空挂单')
}

// ---------- 后挂单不抢跑；资产不足只通知并移除自己 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 0
  market.credit = 0
  assert.ok(placeOrder(market, factory, 'buy', 'ironPlate', 1.2, 10, 0, 3600).ok)
  assert.ok(placeOrder(market, factory, 'sell', 'ironPlate', 1.0, 10, 1, 3600).ok)
  matchMarket(market, factory, 60)
  assert.equal(market.orders.length, 1, '失败一方被移除，另一方保留')
  assert.equal(market.notices?.length, 1, '失败应写入通知')
  assert.match(market.notices![0]!.text, /失败/)
}

// ---------- 后出价/后出售者失败通知 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 100
  market.credit = 1000
  assert.ok(placeOrder(market, factory, 'buy', 'ironPlate', 1.2, 5, 0, 3600).ok)
  assert.ok(placeOrder(market, factory, 'buy', 'ironPlate', 1.2, 5, 1, 3600).ok)
  assert.ok(placeOrder(market, factory, 'sell', 'ironPlate', 1.0, 5, 2, 3600).ok)
  matchMarket(market, factory, 60)
  assert.equal(market.orders.length, 0, '后到买单应被移除')
  assert.ok(market.notices?.some(notice => notice.text.includes('先到的买家')), '后到买家应收到失败通知')
}

// ---------- 过期自动撤回，并通知 ----------
{
  const market = createMarketState(0)
  const factory = createFactoryState('standard')
  factory.stock.ironPlate = 100
  assert.ok(placeOrder(market, factory, 'sell', 'ironPlate', 1.2, 10, 0, 60).ok)
  assert.equal(factory.stock.ironPlate, 100)
  assert.equal(expireOrders(market, factory, 61), 1)
  assert.equal(market.orders.length, 0)
  assert.equal(factory.stock.ironPlate, 100, '过期不应重复返还')
  assert.ok(market.notices?.some(notice => notice.kind === 'expired'))
}

console.log('市场冒烟通过：公会即时、FIFO 挂单、无预扣、失败通知、过期')
