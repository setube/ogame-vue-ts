/**
 * 满级账号集成测试
 *
 * 直接把工厂账户拉满，然后跑一遍星图链路：发现 → 命名 → 信号领取 → 星门占领。
 */
import assert from 'node:assert/strict'
import { createWorld } from '@/core/world'
import { applyCommand } from '@/core/commands'
import { tickGatePhase } from '@/core/gatePhase'
import { buildCycleLayout } from '@/logic/galaxyGen'
import { signalOf } from '@/logic/signalLogic'
import { DEFAULT_LAYOUT_SEED, regionOfGalaxy } from '@/config/galaxyConfig'
import * as gameLogic from '@/logic/gameLogic'
import * as planetLogic from '@/logic/planetLogic'
import { MissionType } from '@/types/game'
import type { Player } from '@/types/game'
import { MATERIAL_IDS } from '@/config/factory/materials'

const main = async () => {
  const player = gameLogic.initializePlayer('p_max', 'MaxTester')
  const planet = planetLogic.createInitialPlanet('p_max', 'Max Home')
  planet.position = { galaxy: 1, system: 1, position: 1 }
  player.planets = [planet]

  const world = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: DEFAULT_LAYOUT_SEED
  })
  const ctx = { now: () => Date.now(), t: (key: string) => key, emit: () => {} } as never

  // 1) 满级工厂
  for (const material of MATERIAL_IDS) player.factory.factory.stock[material] = 1_000_000
  player.factory.darkMatter = 1_000_000
  player.factory.ships['巡洋舰'] = 200_000
  assert.equal(player.factory.factory.stock.ironPlate, 1_000_000, '工厂材料应拉满')
  assert.equal(player.factory.darkMatter, 1_000_000, '暗物质应拉满')
  console.log('[max] 满级工厂：材料 100 万 / 暗物质 100 万 / 巡洋舰 20 万')

  // 2) 发现 → 命名
  const layout = buildCycleLayout(DEFAULT_LAYOUT_SEED, 1)
  const target = layout.regions[3]!.systems[7]!
  player.discoveredSystems = { [target.id]: { at: Date.now(), scans: 2 } } as NonNullable<Player['discoveredSystems']>
  const renamed = applyCommand(world, ctx, { type: 'galaxy.rename', systemId: target.id, name: 'Test Haven' })
  assert.equal(renamed.ok, true, '命名应成功')
  assert.equal(player.discoveredSystems?.[target.id]?.name, 'Test Haven', '自定义名应写入发现记录')

  // 3) 2D 查找 id 与 3D 一致
  const twoDId = `${player.cycle}:${regionOfGalaxy(target.galaxy)}:${target.index}`
  assert.equal(twoDId, target.id, '2D 查表 id 应与 3D 一致')
  console.log(`[max] 命名同步：${twoDId} → Test Haven`)

  // 4) 信号领取
  const allIds = layout.regions.flatMap(region => region.systems.map(system => system.id))
  const signal = allIds
    .map(id => signalOf(layout.seed, id, allIds))
    .find(item => item && (item.kind === 'derelict' || item.kind === 'ruin'))
  assert.ok(signal, '应存在可领取信号')
  player.discoveredSystems![signal!.systemId] = { at: Date.now(), scans: 1 }
  for (const material of MATERIAL_IDS) player.factory.factory.stock[material] = 0
  const stockBefore = 0
  const collected = applyCommand(world, ctx, { type: 'signal.collect', systemId: signal!.systemId })
  assert.equal(collected.ok, true, '领取信号应成功')
  const stockAfter = Object.values(player.factory.factory.stock).reduce<number>((sum, value) => sum + (value ?? 0), 0)
  assert.ok(stockAfter > stockBefore, '奖励应到账')
  console.log('[max] 信号：奖励到账')

  // 5) 星门占领
  const gateId = layout.gates[0]!.a < layout.gates[0]!.b ? layout.gates[0]!.a : layout.gates[0]!.b
  const [, gateRegion, gateIndex] = gateId.split(':').map(Number)
  player.fleetMissions.push({
    id: 'm_garrison',
    playerId: player.id,
    originPlanetId: planet.id,
    targetPosition: { galaxy: gateRegion!, system: gateIndex!, position: 1 },
    targetPlanetId: 'gate_target',
    missionType: MissionType.Station,
    fleet: { cruiser: 200000 } as never,
    cargo: { metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 },
    departureTime: Date.now(),
    arrivalTime: Date.now(),
    status: 'outbound'
  } as never)

  let captured: { systemId: string; capturedBy: string } | undefined
  for (let minute = 0; minute < 25 && !captured; minute += 1) {
    captured = tickGatePhase(world, 60).find(item => item.systemId === gateId)
  }
  assert.ok(captured, '驻守应完成占领')
  assert.equal(world.gates?.[gateId]?.owner, player.id, '星门归属应切换')
  console.log(`[max] 星门：${gateId} 已占领`)

  console.log('✅ 满级账号集成测试通过：满级 / 命名 / 信号 / 星门 全部正常')
}

void main()
