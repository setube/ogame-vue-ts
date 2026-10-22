/**
 * 无头引擎冒烟测试（工厂版）
 *
 * 验证 src/core 在纯 Node 环境推进工厂状态：命令层 → tick → 快照。
 * 旧建筑/研究/舰队阶段已退役，不再在此覆盖。
 */
import { createWorld } from '@/core/world'
import { tick, trimReportArrays } from '@/core/engine'
import { createEngineContext } from '@/core/types'
import { applyCommand } from '@/core/commands'
import { buildSnapshot } from '@/core/protocol'
import * as gameLogic from '@/logic/gameLogic'
import * as planetLogic from '@/logic/planetLogic'
import type { MissionReport } from '@/types/game'

const t = (key: string) => key
const ctx = createEngineContext({ t, emit: () => undefined })

const player = gameLogic.initializePlayer('player1', 'Tester')
const home = planetLogic.createInitialPlanet(player.id, 'Home')
home.id = 'home_player1'
home.position = { galaxy: 1, system: 1, position: 1 }
player.planets = [home]

const world = createWorld({
  player,
  players: [player],
  planets: {},
  debrisFields: {},
  locale: 'zh-CN',
  gameSpeed: 1,
  battleToFinish: true
})

const fail = (msg: string): never => {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

const run = async () => {
  console.log('—— 无头引擎冒烟测试（工厂版） ——')

  const account = player.factory
  const tickBefore = account.lastTickAt
  if (!applyCommand(world, ctx, { type: 'factory.build', buildingType: 'mine', level: 1 }).ok) {
    fail('factory.build 命令失败')
  }
  const mine = account.factory.buildings.find(b => b.type === 'mine')
  if (!mine) fail('矿井未创建')
  const mineId = mine!.id
  if (!applyCommand(world, ctx, { type: 'factory.toggleCoal', instanceId: mineId }).ok) {
    fail('factory.toggleCoal 命令失败')
  }
  if (!applyCommand(world, ctx, { type: 'factory.assignOre', instanceId: mineId, slotIndex: 0, ore: 'ironOre' }).ok) {
    fail('factory.assignOre 命令失败')
  }

  const oreBefore = account.factory.stock.ironOre ?? 0
  const now = tickBefore + 10
  await tick(world, ctx, now, 10)
  if (account.lastTickAt <= tickBefore) fail('工厂 lastTickAt 未推进')
  if ((account.factory.stock.ironOre ?? 0) <= oreBefore) fail('工厂矿井未产出铁矿')
  console.log(`工厂命令层与核心 tick 正常：lastTickAt ${tickBefore} → ${account.lastTickAt}，铁矿 ${oreBefore} → ${account.factory.stock.ironOre}`)

  // 非法命令应被拒绝
  const invalid = applyCommand(world, ctx, { type: 'factory.build', buildingType: 'not-a-building' as never, level: 1 })
  if (invalid.ok) fail('非法工厂建筑命令未被拒绝')
  console.log('非法命令拒绝正常')

  // 报告数组上限（§14.4）
  for (let i = 0; i < 60; i++) {
    player.missionReports.push({
      id: `cap-${i}`,
      timestamp: i,
      missionType: 'transport' as never,
      originPlanetId: home.id,
      originPlanetName: home.name,
      targetPosition: { ...home.position },
      targetPlanetName: home.name,
      success: true,
      message: 'ok',
      read: false
    } as MissionReport)
  }
  trimReportArrays(player)
  if (player.missionReports.length !== 50) fail(`任务报告未裁剪到 50 条（${player.missionReports.length}）`)
  if (player.missionReports[player.missionReports.length - 1]!.id !== 'cap-59') fail('报告裁剪没有保留最新记录')
  console.log('报告数组上限正常：任务报告保留最近 50 条')

  // 快照包含工厂状态
  const snapshot = buildSnapshot(world, player)
  if (!snapshot.self.factory) fail('快照缺少工厂状态')
  if (snapshot.self.factory.factory.buildings.length === 0) fail('快照工厂建筑为空')
  console.log('客户端快照包含工厂状态')

  console.log('✅ 无头引擎冒烟测试通过')
}

void run()
