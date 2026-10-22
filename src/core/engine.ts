/**
 * 游戏主循环（无头引擎）
 *
 * 工厂版 §14.1：旧建筑/研究/舰队/导弹/军官阶段已退役，玩家阶段只推进工厂。
 * 单机模式用 `tick()` 执行「工厂 → 星门 → 报告裁剪」；服务端对每个玩家执行工厂阶段。
 */
import type { EngineContext, World } from './types'
import { tickGatePhase } from './gatePhase'
import { tickFactoryAccount } from '@/logic/factory/account'

/**
 * 阶段 1：玩家自身的推进（每个玩家执行一次）
 *
 * 唯一权威状态在 Player.factory；旧队列、舰队任务与导弹不再推进。
 */
export const tickPlayerPhase = async (
  world: World,
  _ctx: EngineContext,
  _now: number,
  deltaSeconds: number = 1
): Promise<void> => {
  tickFactoryAccount(world.player.factory, deltaSeconds)
}

/**
 * 报告类数组上限（§14.4）：只保留最近 N 条，避免存档无界增长。
 */
export const trimReportArrays = (player: World['player']): void => {
  const trim = <T>(list: T[] | undefined, max: number): void => {
    if (!list || list.length <= max) return
    list.splice(0, list.length - max)
  }
  trim(player.battleReports, 30)
  trim(player.spyReports, 30)
  trim(player.missionReports, 50)
  trim(player.incomingFleetAlerts, 20)
  trim(player.chatMessages, 100)
}

/**
 * 阶段 2：玩家相关的收尾（每个玩家执行一次）
 *
 * 旧玩家成就已退役；工厂成就由 tickFactoryAccount 内部结算。
 */
export const tickPlayerPostPhase = (
  world: World,
  _ctx: EngineContext,
  _deltaSeconds: number = 1
): void => {
  // 报告上限（消息中心仍保留）
  trimReportArrays(world.player)
}

/**
 * 推进一个 tick（单机模式：完整的两个阶段）
 *
 * @param world 世界状态（就地修改）
 * @param ctx 引擎上下文（翻译 / 事件出口 / 随机源）
 * @param now 当前时间戳（毫秒）
 * @param deltaSeconds 距离上次 tick 的秒数（默认 1）
 */
export const tick = async (world: World, ctx: EngineContext, now: number, deltaSeconds: number = 1): Promise<void> => {
  await tickPlayerPhase(world, ctx, now, deltaSeconds)
  tickGatePhase(world, deltaSeconds)
  tickPlayerPostPhase(world, ctx, deltaSeconds)
}

/** 重新导出常用工具，方便调用方从单一入口引入 */
export { positionKey } from './world'
