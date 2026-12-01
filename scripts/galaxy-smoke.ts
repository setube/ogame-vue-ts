/**
 * 星图生成器冒烟测试（P0）
 *
 * 验证：确定性、布局质量、连通性、路径规划、性能。
 */
import './node-shims'
import assert from 'node:assert/strict'

import { GALAXY_CONFIG, LAYOUT_CONFIG } from '@/config/galaxyConfig'
import { buildCycleLayout, clearLayoutCache, cycleLayoutSeed, getPlanetProfile } from '@/logic/galaxyGen'
import { distance, laneHops, planRoute } from '@/logic/hyperlaneLogic'
import { depthAlpha, nodeRadius, projectPoint, regionDepth } from '@/logic/starMapCamera'
import { buildGateInfos, gatewaySystemOf } from '@/logic/gateLogic'
import { advanceGateControl, controlRateOf, createGateState } from '@/logic/gateCaptureLogic'
import { tickGatePhase } from '@/core/gatePhase'
import { SIGNAL_CHANCE, signalOf } from '@/logic/signalLogic'
import { buildCycleRankings } from '@/logic/cycleRankingLogic'
import { buildSnapshot } from '@/core/protocol'
import { MissionType } from '@/types/game'
import { diskDepth, fogAlpha, movedCamera, projectInView, spiralWarp } from '@/logic/galaxyFlight'
import { applyCommand, GALAXY_SCAN_COOLDOWN_MS } from '@/core/commands'
import { createWorld } from '@/core/world'
import * as gameLogic from '@/logic/gameLogic'
import * as planetLogic from '@/logic/planetLogic'
import { ShipType } from '@/types/game'
import type { EngineContext } from '@/core/types'
import type { CycleLayout } from '@/types/galaxy'

const SEED = 20261018

const allSystems = (layout: CycleLayout) => layout.regions.flatMap(region => region.systems)

const connectivity = (layout: CycleLayout): number => {
  const ids = allSystems(layout).map(system => system.id)
  const parent = new Map(ids.map(id => [id, id]))
  const find = (id: string): string => {
    let current = id
    while (parent.get(current) !== current) {
      parent.set(current, parent.get(parent.get(current)!)!)
      current = parent.get(current)!
    }
    return current
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  for (const lane of [...layout.lanes, ...layout.gates]) union(lane.a, lane.b)
  return new Set(ids.map(find)).size
}

const main = async () => {
  clearLayoutCache()
  const layout = buildCycleLayout(cycleLayoutSeed(SEED, 1), 1)

  // 1) 规模
  assert.equal(layout.regions.length, GALAXY_CONFIG.REGIONS_PER_CYCLE, '星区数量不正确')
  for (const region of layout.regions) {
    assert.equal(region.systems.length, GALAXY_CONFIG.SYSTEMS_PER_REGION, `星区 ${region.region} 恒星系数量不正确`)
  }
  assert.equal(allSystems(layout).length, 1024)
  console.log(`[galaxy] 16 星区 × 64 恒星系 = 1024`)

  // 2) 确定性：同一 seed 两次构建完全一致
  const again = buildCycleLayout(cycleLayoutSeed(SEED, 1), 1, { noCache: true })
  const fingerprint = (value: CycleLayout) =>
    value.regions
      .map(region => region.systems.map(system => `${system.id}|${system.name}|${Math.round(system.coords.x)}|${Math.round(system.coords.y)}`).join(','))
      .join(';')
  assert.equal(fingerprint(layout), fingerprint(again), '同一 seed 两次构建结果不一致')
  const layout2 = buildCycleLayout(cycleLayoutSeed(SEED, 2), 2)
  assert.notEqual(fingerprint(layout), fingerprint(layout2), '不同周目应得到不同星图')
  console.log('[galaxy] 确定性：同 seed 一致，不同周目不同图')

  // 3) 布局质量：最小间距、区域边界、星区互不重叠
  let minSpacing = Infinity
  for (const region of layout.regions) {
    for (const system of region.systems) {
      assert.ok(distance(system.coords, region.center) <= LAYOUT_CONFIG.REGION_RADIUS, '恒星系越出星区边界')
      for (const other of region.systems) {
        if (other.id === system.id) continue
        minSpacing = Math.min(minSpacing, distance(system.coords, other.coords))
      }
    }
  }
  assert.ok(
    minSpacing >= LAYOUT_CONFIG.SYSTEM_MIN_SPACING * 0.85,
    `恒星系最小间距过小：${minSpacing.toFixed(1)}`
  )
  let minCenterGap = Infinity
  for (let i = 0; i < layout.regions.length; i += 1) {
    for (let j = i + 1; j < layout.regions.length; j += 1) {
      minCenterGap = Math.min(minCenterGap, distance(layout.regions[i]!.center, layout.regions[j]!.center))
    }
  }
  assert.ok(minCenterGap >= LAYOUT_CONFIG.REGION_RADIUS * 1.6, `星区中心过近：${minCenterGap.toFixed(0)}`)
  console.log(
    `[galaxy] 布局：最小间距 ${minSpacing.toFixed(0)}（下限 ${LAYOUT_CONFIG.SYSTEM_MIN_SPACING}）/ 星区最小中心距 ${minCenterGap.toFixed(0)}`
  )

  // 4) 连通性：全图一个连通分量
  assert.equal(connectivity(layout), 1, '星图存在不连通的孤岛')
  assert.ok(layout.lanes.length > 1024, `区内航道过少：${layout.lanes.length}`)
  assert.ok(layout.gates.length >= 15, `跨区星门过少：${layout.gates.length}`)
  console.log(`[galaxy] 连通：区内航道 ${layout.lanes.length} 条 / 星门 ${layout.gates.length} 座，连通分量 1`)

  // 5) 属性分布：经济与恒星类型都要覆盖全
  const economies = new Set(allSystems(layout).map(system => system.economy))
  const starClasses = new Set(allSystems(layout).map(system => system.starClass))
  assert.equal(economies.size, 6, '经济类型没有覆盖全')
  assert.equal(starClasses.size, 5, '恒星类型没有覆盖全')
  const withStation = allSystems(layout).filter(system => system.hasStation).length
  console.log(
    `[galaxy] 属性：经济 ${economies.size}/6 · 恒星 ${starClasses.size}/5 · 有空间站 ${withStation}/1024`
  )

  // 6) 路径规划：跨图可达 + 射程限制生效
  const start = layout.regions[0]!.systems[0]!
  const goal = layout.regions[15]!.systems[0]!
  const route = planRoute(layout.adjacency, start.id, goal.id)
  assert.ok(route && route.length > 0, '跨图路径规划失败')
  const totalLength = route!.reduce((sum, lane) => sum + lane.length, 0)
  const constrained = planRoute(layout.adjacency, start.id, goal.id, 1500)
  assert.ok(
    constrained === null || constrained.length >= route!.length,
    '射程限制没有生效'
  )
  console.log(
    `[galaxy] 路径：${start.id} → ${goal.id} 共 ${route!.length} 段 / ${(totalLength / 1024).toFixed(1)} 光年` +
      (constrained ? `，限射程后 ${constrained.length} 段` : '，限射程后不可达')
  )

  // 7) 行星档案：确定性 + 取值合法
  const profile = getPlanetProfile(layout.seed, 1, 3, 7, 2)
  const profileAgain = getPlanetProfile(layout.seed, 1, 3, 7, 2)
  assert.deepEqual(profile, profileAgain, '行星档案不确定')
  assert.ok(profile.orbitDistance > 0, '轨道距离不合法')
  console.log(`[galaxy] 行星档案示例：${profile.biome} / ${profile.resourceBias} / ${profile.hazard}`)

  // 8) 性能：4 个周目全量构建
  clearLayoutCache()
  const startedAt = performance.now()
  for (let cycle = 1; cycle <= 4; cycle += 1) {
    buildCycleLayout(cycleLayoutSeed(SEED, cycle), cycle, { noCache: true })
  }
  const elapsed = performance.now() - startedAt
  assert.ok(elapsed < 400, `构建 4 个周目耗时过长：${elapsed.toFixed(1)}ms`)
  console.log(`[galaxy] 性能：4 个周目 × 1024 恒星系 = ${elapsed.toFixed(1)}ms`)

  // 10) 航道跳数（传感器阵列射程）
  const sampleLane = layout.lanes[0]!
  assert.equal(laneHops(layout.adjacency, sampleLane.a, sampleLane.b, 1), 1, '相邻恒星系跳数应为 1')
  assert.equal(laneHops(layout.adjacency, sampleLane.a, sampleLane.a, 0), 0)
  const farHops = laneHops(layout.adjacency, sampleLane.a, goal.id, 2)
  assert.ok(farHops === Infinity || farHops <= 2, '跳数上限没有生效')
  console.log(`[galaxy] 跳数：相邻=1，跨图限 2 跳 → ${farHops === Infinity ? '不可达' : `${farHops} 跳`}`)

  // 11) 扫描 / 发现 / 命名
  const ctx = { t: Date.now(), emit: () => {} } as unknown as EngineContext
  const player = gameLogic.initializePlayer('p_scan', 'Scanner')
  const home = planetLogic.createInitialPlanet('p_scan', 'Test Home')
  home.position = { galaxy: 1, system: 1, position: 1 }
  player.planets = [home]

  const scanWorld = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: layout.seed
  })

  const homeSystemId = '1:1:1'
  const firstScan = applyCommand(scanWorld, ctx, { type: 'galaxy.scan', planetId: home.id, targetSystemId: homeSystemId })
  assert.equal(firstScan.ok, true, '扫描自己的恒星系应该成功')
  assert.ok(player.discoveredSystems?.[homeSystemId], '扫描后应记录发现')
  assert.equal(player.discoveredSystems![homeSystemId]!.scans, 1)

  const cooldownScan = applyCommand(scanWorld, ctx, { type: 'galaxy.scan', planetId: home.id, targetSystemId: homeSystemId })
  assert.equal(cooldownScan.ok === false && cooldownScan.reason === 'errors.scanCooldown', true, '冷却没有生效')

  // 跳过冷却后二次扫描 → 解锁行星明细
  player.discoveredSystems![homeSystemId]!.at = Date.now() - GALAXY_SCAN_COOLDOWN_MS - 1
  const secondScan = applyCommand(scanWorld, ctx, { type: 'galaxy.scan', planetId: home.id, targetSystemId: homeSystemId })
  assert.equal(secondScan.ok, true)
  assert.equal(secondScan.ok && secondScan.galaxyScan?.tier, 2, '二次扫描应解锁 tier 2')

  // 超出射程
  const farSystem = layout.regions[15]!.systems[0]!
  const farScan = applyCommand(scanWorld, ctx, { type: 'galaxy.scan', planetId: home.id, targetSystemId: farSystem.id })
  assert.equal(farScan.ok === false && farScan.reason === 'errors.scanOutOfRange', true, '超射程没有被拒绝')

  // 命名：首个发现者可命名
  const rename = applyCommand(scanWorld, ctx, { type: 'galaxy.rename', systemId: homeSystemId, name: 'My Haven' })
  assert.equal(rename.ok, true, '命名失败')
  assert.equal(player.discoveredSystems?.[homeSystemId]?.name, 'My Haven')
  assert.equal(player.discoveredSystems?.[homeSystemId]?.namedBy, 'p_scan')

  const tooShort = applyCommand(scanWorld, ctx, { type: 'galaxy.rename', systemId: homeSystemId, name: 'A' })
  assert.equal(tooShort.ok === false && tooShort.reason === 'errors.renameTooShort', true, '过短名称没有被拒绝')

  // 别人不能改这个名字
  const intruder = gameLogic.initializePlayer('p_other', 'Intruder')
  intruder.planets = [planetLogic.createInitialPlanet('p_other', 'Other Home')]
  intruder.discoveredSystems = { [homeSystemId]: { at: Date.now(), scans: 1 } }
  scanWorld.players = [player, intruder]
  scanWorld.player = intruder
  const stolen = applyCommand(scanWorld, ctx, { type: 'galaxy.rename', systemId: homeSystemId, name: 'Stolen' })
  assert.equal(stolen.ok === false && stolen.reason === 'errors.renameAlreadyNamed', true, '他人改名没有被拒绝')
  scanWorld.player = player

  console.log(`[galaxy] 扫描/命名：tier ${secondScan.ok ? secondScan.galaxyScan?.tier : '?'}，命名「${player.discoveredSystems?.[homeSystemId]?.name}」`)

  // 12) 3D 相机数学（V1 星图）
  const viewport = { width: 1000, height: 800, space: LAYOUT_CONFIG.SPACE }
  const camera = { yaw: 0.62, pitch: 0.34, distance: 3, focal: 2.6 }
  const screenCenter = projectPoint({ x: LAYOUT_CONFIG.SPACE / 2, y: LAYOUT_CONFIG.SPACE / 2, z: 0 }, camera, viewport)
  assert.ok(Math.abs(screenCenter.x - 500) < 1 && Math.abs(screenCenter.y - 400) < 1, '中心点没有投影到屏幕中心')

  const samplePoint = { x: LAYOUT_CONFIG.SPACE / 2 + 18000, y: LAYOUT_CONFIG.SPACE / 2 - 9000, z: 3000 }
  const viewA = projectPoint(samplePoint, camera, viewport)
  const viewB = projectPoint(samplePoint, { ...camera, yaw: 2.2 }, viewport)
  assert.ok(Number.isFinite(viewA.x) && Number.isFinite(viewA.y), '投影出现 NaN')
  assert.notEqual(viewA.x, viewB.x, '旋转后屏幕位置应改变（说明是真 3D）')
  assert.ok(nodeRadius(4, 3) < nodeRadius(3, 3), '远处节点应更小')
  assert.ok(depthAlpha(4, 3) < depthAlpha(3, 3), '远处节点应更暗')
  assert.equal(regionDepth(layout.seed, 3, 6000), regionDepth(layout.seed, 3, 6000), '区域深度不确定')
  console.log(`[galaxy] 3D：中心投影 (${screenCenter.x.toFixed(0)}, ${screenCenter.y.toFixed(0)})，旋转视差 Δx=${Math.abs(viewA.x - viewB.x).toFixed(0)}px`)

  // 13) 飞行相机（第一人称视图）
  const flightCam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }
  const flightView = { width: 1000, height: 800 }
  const frontPoint = projectInView({ x: 1000, y: 0, z: 0 }, flightCam, flightView)
  assert.ok(frontPoint && Math.abs(frontPoint.x - 500) < 1 && Math.abs(frontPoint.y - 400) < 1, '正前方应投影到屏幕中心')
  assert.equal(projectInView({ x: -1000, y: 0, z: 0 }, flightCam, flightView), null, '相机后方的点应被剔除')
  assert.ok(fogAlpha(0, 1000) > fogAlpha(500, 1000), '雾化应随距离递减')
  assert.equal(fogAlpha(1000, 1000), 0, '超出视距应完全不可见')

  const warped = spiralWarp(100, 0, 1000, 6)
  const before = Math.hypot(100 - 500, 0 - 500)
  const after = Math.hypot(warped.x - 500, warped.y - 500)
  assert.ok(Math.abs(before - after) < 1e-6, '旋臂扭曲不应改变半径')
  assert.equal(diskDepth(1, 'x', 5000), diskDepth(1, 'x', 5000), '盘面厚度不确定')
  const moved = movedCamera(flightCam, 100, 0, 0)
  assert.ok(moved.x > flightCam.x, '前进应改变位置')
  console.log(`[galaxy] 飞行：前方投影 (${frontPoint!.x.toFixed(0)}, ${frontPoint!.y.toFixed(0)})，雾化与剔除正常`)

  // 15) 星门归属（P5 只读模型）
  const gateInfos = buildGateInfos(layout)
  const gatewayIds = new Set(layout.gates.map(lane => gatewaySystemOf(lane)))
  assert.equal(Object.keys(gateInfos).length, gatewayIds.size, '星门归属表数量应等于星门恒星系数')
  for (const info of Object.values(gateInfos)) {
    assert.ok(gatewayIds.has(info.systemId), '星门归属表包含非星门恒星系')
    assert.ok(['neutral', 'miners_guild', 'deep_council', 'free_fleet', 'swarm'].includes(info.owner), '归属非法')
  }
  const neutral = Object.values(gateInfos).filter(info => info.owner === 'neutral').length
  const owned = Object.values(gateInfos).length - neutral
  assert.ok(neutral > 0 && owned > 0, '星门归属应有中立也有派系')
  assert.deepEqual(buildGateInfos(layout), gateInfos, '星门归属应确定性')
  console.log(`[gate] ${Object.keys(gateInfos).length} 座星门：中立 ${neutral} / 派系 ${owned}`)

  // 16) 星门占领：控制点推进与换手
  assert.equal(controlRateOf(10000), 1, '1 万战力应为 1 点/分钟')
  assert.equal(controlRateOf(0), 0)
  assert.equal(controlRateOf(999999), 6, '速率应封顶 6')

  const contested = createGateState('1:1:1')
  const attacker = [{ ownerId: 'p_attacker', power: 60000 }]
  let capturedBy: string | undefined
  for (let minute = 0; minute < 20 && !capturedBy; minute += 1) {
    capturedBy = advanceGateControl(contested, attacker, 60).capturedBy
  }
  assert.equal(capturedBy, 'p_attacker', '持续驻守应完成占领')
  assert.equal(contested.owner, 'p_attacker')
  assert.equal(contested.control, 0, '占领后控制点应清零')

  // 防守方更强时不会被推进
  const defended = createGateState('1:1:2', 'p_defender')
  const weak = [{ ownerId: 'p_weak', power: 5000 }, { ownerId: 'p_defender', power: 80000 }]
  for (let i = 0; i < 10; i += 1) advanceGateControl(defended, weak, 60)
  assert.equal(defended.owner, 'p_defender', '防守方优势时不应丢门')

  // 无人驻守衰减
  const idle = createGateState('1:1:3')
  idle.control = 20
  advanceGateControl(idle, [], 600)
  assert.ok(idle.control < 20, '无人驻守应衰减')
  console.log('[gate] 占领：6 点/分钟 → 约 17 分钟拿下；防守方优势时不丢门；闲置衰减正常')

  // 17) 星门相位：驻守舰队推进控制点并换手（接入 tick）
  const gateWorld = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: layout.seed
  })
  const gateLane = layout.gates[0]!
  const gateSystemId = gatewaySystemOf(gateLane)
  const [gateCycle, gateRegion, gateIndex] = gateSystemId.split(':').map(Number)

  player.fleetMissions.push({
    id: 'mission_garrison',
    playerId: player.id,
    originPlanetId: home.id,
    targetPosition: { galaxy: gateRegion!, system: gateIndex!, position: 1 },
    targetPlanetId: 'gate_target',
    missionType: MissionType.Station,
    fleet: { [ShipType.Cruiser]: 80000 } as never,
    cargo: { metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 },
    departureTime: Date.now(),
    arrivalTime: Date.now(),
    status: 'outbound'
  } as never)

  let captured: { systemId: string; capturedBy: string } | undefined
  for (let minute = 0; minute < 25 && !captured; minute += 1) {
    captured = tickGatePhase(gateWorld, 60).find(item => item.systemId === gateSystemId)
  }
  assert.ok(captured, '驻守 25 分钟应完成占领')
  assert.equal(captured!.capturedBy, player.id)
  assert.equal(gateWorld.gates![gateSystemId]!.owner, player.id, '星门归属应切换给玩家')
  assert.equal((gateCycle ?? 1) >= 1, true)
  console.log(`[gate] 相位：驻守 ${gateSystemId} 约 25 分钟内完成占领`)

  // 23) 未知信号：确定性、稀有度、奖励与虫洞目标
  const allSystemIds = layout.regions.flatMap(region => region.systems.map(system => system.id))
  const signals = allSystemIds
    .map(systemId => signalOf(layout.seed, systemId, allSystemIds))
    .filter((signal): signal is NonNullable<typeof signal> => Boolean(signal))

  assert.ok(signals.length > 20, '信号数量过少')
  assert.ok(signals.length < allSystemIds.length * (SIGNAL_CHANCE + 0.05), '信号数量过多')
  assert.equal(
    signalOf(layout.seed, allSystemIds[0]!, allSystemIds)?.kind,
    signalOf(layout.seed, allSystemIds[0]!, allSystemIds)?.kind,
    '信号应确定性'
  )
  for (const signal of signals) {
    if (signal.kind === 'wormhole') {
      assert.ok(signal.targetSystemId && signal.targetSystemId !== signal.systemId, '虫洞目标非法')
    } else if (signal.kind === 'tradingPost') {
      assert.equal(signal.goods?.length, 3, '贸易站应有 3 个商品位')
      assert.ok(
        (signal.goods ?? []).every(good => good.amount > 0 && good.price > 0),
        '贸易站商品数值应为正'
      )
    } else {
      assert.ok(Object.values(signal.reward).reduce<number>((sum, value) => sum + (value ?? 0), 0) > 0, '奖励应为正')
      if (signal.kind === 'lair') {
        assert.ok((signal.lairPower ?? 0) > 0, '巢穴战力应为正')
      }
    }
  }
  console.log(`[signal] ${signals.length}/${allSystemIds.length} 个恒星系存在未知信号`)

  // 24) signal.collect：发现后领取奖励、不可重复
  const collectible = signals.find(signal => signal.kind === 'derelict' || signal.kind === 'ruin')
  assert.ok(collectible, '应存在可领取的残骸/遗迹信号')

  const signalWorld = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: layout.seed
  })
  player.discoveredSystems = { [collectible!.systemId]: { at: Date.now(), scans: 1 } } as never
  const stockBefore = Object.values(player.factory.factory.stock).reduce<number>((sum, value) => sum + (value ?? 0), 0)
  const signalCtx = { now: () => Date.now(), t: (key: string) => key, emit: () => {} } as never

  const collectResult = applyCommand(signalWorld, signalCtx, { type: 'signal.collect', systemId: collectible!.systemId })
  assert.equal(collectResult.ok, true, '领取信号应成功')
  const stockAfter = Object.values(player.factory.factory.stock).reduce<number>((sum, value) => sum + (value ?? 0), 0)
  assert.ok(stockAfter > stockBefore, '奖励应到账')

  const againResult = applyCommand(signalWorld, signalCtx, { type: 'signal.collect', systemId: collectible!.systemId })
  assert.equal(againResult.ok, false, '信号不可重复领取')

  const unknown = applyCommand(signalWorld, signalCtx, { type: 'signal.collect', systemId: '1:1:999' })
  assert.equal(unknown.ok, false, '未发现的恒星系不可领取')
  console.log(`[signal] 领取：${collectible!.systemId} 奖励到账，重复领取被拒绝`)

  // 25) 周目排行榜：按周目分组、按积分排序
  const rankPlayers = [
    { ...player, id: 'r1', name: 'A', cycle: 1, points: 100 },
    { ...player, id: 'r2', name: 'B', cycle: 1, points: 300 },
    { ...player, id: 'r3', name: 'C', cycle: 2, points: 50 }
  ] as never[]
  const rankings = buildCycleRankings(rankPlayers)
  assert.deepEqual(Object.keys(rankings).sort(), ['1', '2'])
  assert.equal(rankings[1]![0]!.playerId, 'r2', '第 1 周目榜首应为 B')
  assert.equal(rankings[1]![1]!.rank, 2)
  assert.equal(rankings[2]![0]!.playerId, 'r3', '第 2 周目应独立排名')
  console.log(`[cycle] 排行榜：第 1 周目 ${rankings[1]!.length} 人、第 2 周目 ${rankings[2]!.length} 人，互不影响`)

  // 26) signal.warp：虫洞侦察，发现目标星系并扣重氢
  const wormhole = signals.find(signal => signal.kind === 'wormhole' && signal.targetSystemId)
  assert.ok(wormhole, '应存在虫洞信号')

  const warpWorld = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: layout.seed
  })
  player.discoveredSystems = { [wormhole!.systemId]: { at: Date.now(), scans: 1 } } as never
  player.factory.darkMatter = 5000
  const warpCtx = { now: () => Date.now(), t: (key: string) => key, emit: () => {} } as never

  const warpResult = applyCommand(warpWorld, warpCtx, { type: 'signal.warp', systemId: wormhole!.systemId })
  assert.equal(warpResult.ok, true, '虫洞穿越应成功')
  assert.equal(player.factory.darkMatter, 4900, '应扣除 100 暗物质')
  assert.ok(player.discoveredSystems?.[wormhole!.targetSystemId!], '应发现虫洞目标星系')

  const warpAgain = applyCommand(warpWorld, warpCtx, { type: 'signal.warp', systemId: wormhole!.systemId })
  assert.equal(warpAgain.ok, false, '虫洞不可重复使用')
  console.log(`[signal] 虫洞：穿越消耗暗物质，发现目标 ${wormhole!.targetSystemId}`)

  // 27) 商队快照：协议层暴露给客户端
  const snapWorld = createWorld({
    player,
    players: [player],
    planets: {},
    debrisFields: {},
    locale: 'zh-CN',
    cycle: 1,
    layoutSeed: layout.seed
  })
  snapWorld.caravans = [{ id: 'c_snap', laneA: '1:1:1', laneB: '1:1:2', departAt: 1, arriveAt: 2 }]
  const snapshot = buildSnapshot(snapWorld, player)
  assert.equal(snapshot.caravans?.[0]?.fromSystemId, '1:1:1', '快照应包含商队起点')
  assert.equal(snapshot.caravans?.[0]?.toSystemId, '1:1:2', '快照应包含商队终点')
  console.log('[gate] 快照：商队已暴露给客户端')

  console.log('✅ 星图冒烟通过：规模 / 确定性 / 布局 / 连通 / 属性 / 路径 / 性能 / 经济 / 跳数 / 扫描命名 / 3D / 飞行 全部正常')
}

void main()
