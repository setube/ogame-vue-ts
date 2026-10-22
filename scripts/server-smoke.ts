/**
 * 服务端冒烟测试
 *
 * 在同一个进程里拉起服务器，用真实 WebSocket 客户端验证：
 * 1. /health 与 /api/info 可用
 * 2. 两个玩家能登录、拿到快照、互相看见（且看不到对方的敏感数据）
 * 3. 命令经服务端校验后生效，并回推增量补丁
 * 4. 服务端 tick 会推进资源产出
 * 5. 存档落盘 + 重启后玩家与令牌仍然有效
 *
 * 运行：pnpm smoke:server
 */
// 必须先于其它 import：为客户端 store 补 localStorage/location
import './node-shims'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import WebSocket from 'ws'
import { createPinia, setActivePinia } from 'pinia'
import type { ClientMessage, ServerMessage, WorldSnapshot } from '@/core/protocol'
import { PROTOCOL_VERSION } from '@/core/protocol'
import { dispatchCommand } from '@/core/runtime'
import { useGameStore } from '@/stores/gameStore'
import { useUniverseStore } from '@/stores/universeStore'
import { useNetStore } from '@/stores/netStore'
import { BuildingType, DefenseType, ShipType, TechnologyType } from '@/types/game'
import { startServer } from '../server/app'
import type { RunningServer } from '../server/app'
import type { Room } from '../server/room'

const fail = (message: string): never => {
  console.error(`❌ ${message}`)
  process.exit(1)
}

const assert = (condition: unknown, message: string): void => {
  if (!condition) fail(message)
}

/** 简单 WebSocket 测试客户端：按需等待特定消息 */
class TestClient {
  readonly ws: WebSocket
  /** 连接被关闭时解析（用于验证「顶号」行为） */
  readonly closed: Promise<{ code: number; reason: string }>
  private readonly buffered: ServerMessage[] = []
  private readonly waiters: Array<{ predicate: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }> = []

  constructor(url: string) {
    this.ws = new WebSocket(url)
    this.closed = new Promise(resolve => {
      this.ws.on('close', (code: number, reason: Buffer) => resolve({ code, reason: reason.toString() }))
    })
    this.ws.on('message', data => {
      const message = JSON.parse(data.toString()) as ServerMessage
      const index = this.waiters.findIndex(waiter => waiter.predicate(message))
      if (index >= 0) {
        const [waiter] = this.waiters.splice(index, 1)
        waiter.resolve(message)
      } else {
        this.buffered.push(message)
      }
    })
  }

  ready(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve()
    return new Promise((resolveReady, rejectReady) => {
      this.ws.once('open', () => resolveReady())
      this.ws.once('error', rejectReady)
    })
  }

  send(message: ClientMessage): void {
    this.ws.send(JSON.stringify(message))
  }

  /** 等待满足条件的消息（先查已缓冲的消息） */
  next(predicate: (m: ServerMessage) => boolean, timeoutMs = 5000, label = 'message'): Promise<ServerMessage> {
    const index = this.buffered.findIndex(predicate)
    if (index >= 0) {
      const [message] = this.buffered.splice(index, 1)
      return Promise.resolve(message)
    }
    return new Promise((resolveNext, rejectNext) => {
      const timer = setTimeout(() => {
        const at = this.waiters.findIndex(waiter => waiter.resolve === wrappedResolve)
        if (at >= 0) this.waiters.splice(at, 1)
        rejectNext(new Error(`等待 ${label} 超时`))
      }, timeoutMs)

      const wrappedResolve = (message: ServerMessage): void => {
        clearTimeout(timer)
        resolveNext(message)
      }

      this.waiters.push({ predicate, resolve: wrappedResolve })
    })
  }

  close(): void {
    this.ws.close()
  }
}

const DEFAULT_PASSWORD = 'test-pass-1234'

const connectAndJoin = async (
  port: number,
  name: string,
  token?: string,
  protocolVersion: number = PROTOCOL_VERSION,
  locale?: 'zh-CN' | 'en',
  password?: string
): Promise<{ client: TestClient; playerId: string; token: string; snapshot: WorldSnapshot }> => {
  const client = new TestClient(`ws://127.0.0.1:${port}/ws`)
  await client.ready()
  client.send({
    t: 'hello',
    protocolVersion,
    name,
    // 有令牌时默认不带密码；显式传入密码时总是带上（用于「令牌与昵称不匹配」场景）
    password: password ?? (token ? undefined : DEFAULT_PASSWORD),
    token,
    locale
  })
  const welcome = (await client.next(m => m.t === 'welcome', 5000, `${name} 的 welcome`)) as Extract<
    ServerMessage,
    { t: 'welcome' }
  >
  return { client, playerId: welcome.playerId, token: welcome.token, snapshot: welcome.snapshot }
}

const main = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ogame-server-'))
  const staticDir = resolve('docs')
  let carolId = ''

  let server: RunningServer = await startServer({
    port: 0,
    host: '127.0.0.1',
    staticDir,
    dataDir,
    visibility: 'public',
    tickMs: 3_600_000, // 测试中手动推进 tick
    autosaveMs: 3_600_000
  })

  const base = `http://127.0.0.1:${server.port}`

  // 1) 运维接口
  const health = (await (await fetch(`${base}/health`)).json()) as { ok: boolean }
  assert(health.ok === true, '/health 未返回 ok')
  const info = (await (await fetch(`${base}/api/info`)).json()) as { protocolVersion: number; visibility: string }
  assert(info.protocolVersion === PROTOCOL_VERSION, '/api/info 协议版本不正确')
  assert(info.visibility === 'public', '/api/info 可见性模式不正确')

  // 2) 协议版本不匹配必须被拒绝
  {
    const client = new TestClient(`ws://127.0.0.1:${server.port}/ws`)
    await client.ready()
    client.send({ t: 'hello', protocolVersion: 999, name: 'Mismatch' })
    const error = (await client.next(m => m.t === 'error', 3000, '协议不匹配错误')) as Extract<ServerMessage, { t: 'error' }>
    assert(error.message.includes('protocol'), '协议不匹配未返回 protocol 错误')
    client.close()
  }

  // 3) 两个玩家登录（Bob 使用英文，顺带验证服务端按玩家语言生成名称）
  const alice = await connectAndJoin(server.port, 'Alice')
  const bob = await connectAndJoin(server.port, 'Bob', undefined, PROTOCOL_VERSION, 'en')
  assert(alice.snapshot.self.planets.length === 1, '玩家没有初始母星')
  assert(alice.snapshot.self.planets[0].ownerId === alice.playerId, '母星归属错误')
  assert(bob.snapshot.self.planets[0].position !== alice.snapshot.self.planets[0].position, '两个玩家母星坐标冲突')
  assert(alice.snapshot.self.planets[0].name !== 'planet.homePlanet', '中文母星名称未翻译')
  assert(bob.snapshot.self.planets[0].name !== 'planet.homePlanet', '英文母星名称未翻译')
  assert(alice.snapshot.self.planets[0].name !== bob.snapshot.self.planets[0].name, '不同语言的母星名称相同（语言未生效）')
  // Bob 上线后，Alice 必须立刻收到在线状态补丁
  await alice.client.next(
    m => m.t === 'patch' && !!m.players?.some(player => player.id === bob.playerId && player.online === true),
    5000,
    '玩家上线补丁'
  )
  console.log('[players] 玩家上线实时推送正常')

  // 3.5) 账号体系：密码注册 / 密码错误 / 无密码 / 换设备登录
  {
    const carol = await connectAndJoin(server.port, 'Carol', undefined, PROTOCOL_VERSION, undefined, 'carol-pass-1234')
    carolId = carol.playerId

    // 密码错误
    const wrong = new TestClient(`ws://127.0.0.1:${server.port}/ws`)
    await wrong.ready()
    wrong.send({ t: 'hello', protocolVersion: PROTOCOL_VERSION, name: 'Carol', password: 'bad-password' })
    const wrongError = (await wrong.next(m => m.t === 'error', 3000, '密码错误')) as Extract<ServerMessage, { t: 'error' }>
    assert(wrongError.message === 'auth:wrong_password', `密码错误提示不正确：${wrongError.message}`)
    wrong.close()

    // 无密码登录已有账号
    const noPassword = new TestClient(`ws://127.0.0.1:${server.port}/ws`)
    await noPassword.ready()
    noPassword.send({ t: 'hello', protocolVersion: PROTOCOL_VERSION, name: 'Carol' })
    const noPasswordError = (await noPassword.next(m => m.t === 'error', 3000, '缺少密码')) as Extract<
      ServerMessage,
      { t: 'error' }
    >
    assert(noPasswordError.message === 'auth:password_required', '缺少密码没有被拒绝')
    noPassword.close()

    // 换设备登录：用密码回到同一个玩家
    const reLogin = await connectAndJoin(server.port, 'Carol', undefined, PROTOCOL_VERSION, undefined, 'carol-pass-1234')
    assert(reLogin.playerId === carol.playerId, '密码登录没有回到同一个玩家')
    assert(reLogin.token !== carol.token, '密码登录应续发新令牌')

    reLogin.client.close()
    carol.client.close()
    await new Promise(resolveSleep => setTimeout(resolveSleep, 50))
    console.log('[auth] 密码注册 / 错误密码 / 缺少密码 / 换设备登录 全部正常')
  }

  // 在线状态：服务端会话列表必须同步到所有玩家档案
  {
    const onlineIds = server.room.onlinePlayerIds()
    assert(onlineIds.includes(alice.playerId) && onlineIds.includes(bob.playerId), '在线会话列表缺少玩家')
    const profiles = server.room.snapshotFor(alice.playerId)!.players
    const onlineSet = new Set(onlineIds)
    assert(profiles.length >= 3, '玩家档案数量不足')
    assert(
      profiles.every(profile => profile.online === onlineSet.has(profile.id)),
      '玩家档案的在线状态与会话列表不一致'
    )
    console.log('[players] 在线状态快照与会话列表一致')
  }

  // Bob 的初始快照里已经能看到 Alice 的星球
  const aliceHomeKey = Object.keys(bob.snapshot.planets).find(key => bob.snapshot.planets[key].ownerId === alice.playerId)
  assert(!!aliceHomeKey, 'Bob 看不到 Alice 的星球')

  // —— 可见性：别人家的资源/舰队必须是空的 ——
  const visibleAlice = bob.snapshot.planets[aliceHomeKey!]
  assert(visibleAlice.resources.metal === 0, '公开视图泄露了他人资源')
  assert(Object.keys(visibleAlice.fleet).length === 0, '公开视图泄露了他人舰队')
  assert(visibleAlice.name.length > 0 && visibleAlice.position.galaxy > 0, '公开视图缺少基础信息')

  // 4) 命令校验：资源不足时被拒绝
  alice.client.send({ t: 'cmd', seq: 1, command: { type: 'building.upgrade', planetId: alice.snapshot.self.planets[0].id, buildingType: BuildingType.MetalMine } })
  const rejected = (await alice.client.next(m => m.t === 'reject', 5000, '拒绝消息')) as Extract<ServerMessage, { t: 'reject' }>
  assert(rejected.seq === 1, '拒绝消息 seq 不匹配')
  assert(!!rejected.reason, '拒绝消息缺少原因')

  // 5) 给 Alice 资源与前置建筑后，命令成功并下发补丁
  const alicePlayer = server.room.profileOf(alice.playerId)!
  const aliceHome = alicePlayer.planets[0]
  aliceHome.resources.metal = 1_000_000
  aliceHome.resources.crystal = 1_000_000
  aliceHome.resources.deuterium = 1_000_000
  aliceHome.buildings[BuildingType.SolarPlant] = 1

  alice.client.send({ t: 'cmd', seq: 2, command: { type: 'building.upgrade', planetId: aliceHome.id, buildingType: BuildingType.MetalMine } })
  const ack = (await alice.client.next(m => m.t === 'ack', 5000, 'ack')) as Extract<ServerMessage, { t: 'ack' }>
  assert(ack.seq === 2, 'ack seq 不匹配')

  const buildPatch = (await alice.client.next(m => m.t === 'patch' && !!m.self?.planets, 5000, '建筑补丁')) as Extract<
    ServerMessage,
    { t: 'patch' }
  >
  const aliceHomeInPatch = buildPatch.self?.planets?.find(planet => planet.id === aliceHome.id)
  assert(!!aliceHomeInPatch, '补丁中没有自己的母星')
  assert((aliceHomeInPatch!.buildQueue.length ?? 0) === 1, '补丁中没有建造队列项')
  assert((aliceHomeInPatch!.resources.metal ?? Number.MAX_SAFE_INTEGER) < 1_000_000, '补丁中资源没有扣除')
  assert(server.room.profileOf(alice.playerId)!.planets[0].buildQueue.length === 1, '服务端状态未入队')

  // 5.0) 工厂命令：服务端权威状态 + 补丁同步
  {
    const factoryPlayer = server.room.profileOf(alice.playerId)!
    const before = factoryPlayer.factory.factory.buildings.length
    alice.client.send({ t: 'cmd', seq: 90, command: { type: 'factory.build', buildingType: 'mine', level: 1 } })
    await alice.client.next(m => m.t === 'ack' && m.seq === 90, 5000, '工厂建造 ack')
    assert(factoryPlayer.factory.factory.buildings.length === before + 1, '服务端没有应用工厂建造命令')
    await alice.client.next(
      m =>
        m.t === 'patch' &&
        !!m.self?.factory &&
        m.self.factory.factory.buildings.some(instance => instance.type === 'mine'),
      5000,
      '工厂补丁'
    )
    const snapshot = server.room.snapshotFor(alice.playerId)!
    assert(snapshot.self.factory.factory.buildings.length === before + 1, '快照缺少工厂建筑')
    console.log('[factory] 工厂命令与补丁同步正常')
  }

  // 5.1) 等待队列命令：服务端必须真正写入，并通过补丁同步，不能被下一份补丁覆盖
  aliceHome.buildings[BuildingType.Shipyard] = 1
  alicePlayer.technologies[TechnologyType.CombustionDrive] = 1
  aliceHome.resources = { metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 }

  alice.client.send({
    t: 'cmd',
    seq: 3,
    command: {
      type: 'queue.addWaiting',
      kind: 'ship',
      planetId: aliceHome.id,
      itemType: ShipType.LightFighter,
      quantity: 1
    }
  })
  await alice.client.next(m => m.t === 'ack' && m.seq === 3, 5000, '舰船等待队列 ack')
  const shipWaitingPatch = (await alice.client.next(
    m => m.t === 'patch' && !!m.self?.planets?.some(planet => planet.id === aliceHome.id && (planet.waitingBuildQueue?.length ?? 0) > 0),
    5000,
    '舰船等待队列补丁'
  )) as Extract<ServerMessage, { t: 'patch' }>
  const shipWaitingPlanet = shipWaitingPatch.self!.planets!.find(planet => planet.id === aliceHome.id)!
  assert(shipWaitingPlanet.waitingBuildQueue.some(item => item.type === 'ship' && item.quantity === 1), '补丁中没有舰船等待队列项')
  assert(aliceHome.waitingBuildQueue.length === 1, '服务端没有保存舰船等待队列项')

  alice.client.send({
    t: 'cmd',
    seq: 4,
    command: {
      type: 'queue.addWaiting',
      kind: 'defense',
      planetId: aliceHome.id,
      itemType: DefenseType.RocketLauncher,
      quantity: 1
    }
  })
  await alice.client.next(m => m.t === 'ack' && m.seq === 4, 5000, '防御等待队列 ack')
  const defenseWaitingPatch = (await alice.client.next(
    m => m.t === 'patch' && !!m.self?.planets?.some(planet => planet.id === aliceHome.id && (planet.waitingBuildQueue?.length ?? 0) > 1),
    5000,
    '防御等待队列补丁'
  )) as Extract<ServerMessage, { t: 'patch' }>
  const defenseWaitingPlanet = defenseWaitingPatch.self!.planets!.find(planet => planet.id === aliceHome.id)!
  assert(defenseWaitingPlanet.waitingBuildQueue.some(item => item.type === 'defense' && item.quantity === 1), '补丁中没有防御等待队列项')
  assert(aliceHome.waitingBuildQueue.length === 2, '服务端没有保存防御等待队列项')

  // 清理等待项，避免影响后续 tick 场景
  aliceHome.waitingBuildQueue.splice(0, aliceHome.waitingBuildQueue.length)

  // Bob 收到的是 Alice 星球的公开视图变化（公开字段变了才推送）
  const aliceHomeRef = server.room.profileOf(alice.playerId)!.planets[0]
  aliceHomeRef.name = 'Alice Prime'
  await server.room.tickOnce(Date.now() + 1000)
  const bobPatch = (await bob.client.next(
    m => m.t === 'patch' && !!m.planets && Object.values(m.planets).some(planet => planet.name === 'Alice Prime'),
    5000,
    'Bob 的补丁'
  )) as Extract<ServerMessage, { t: 'patch' }>
  const bobSeesAlice = Object.values(bobPatch.planets ?? {}).find(p => p.ownerId === alice.playerId)
  assert(!!bobSeesAlice, 'Bob 的补丁没有包含 Alice 的星球变化')
  assert(bobSeesAlice?.name === 'Alice Prime', 'Bob 没看到星球改名')
  assert((bobSeesAlice?.buildQueue.length ?? -1) === 0, '公开补丁泄露了他人建造队列')
  assert((bobSeesAlice?.resources.metal ?? -1) === 0, '公开补丁泄露了他人资源')

  // 6) 服务端 tick 会推进工厂生产
  {
    const factoryPlayer = server.room.profileOf(alice.playerId)!
    const mine = factoryPlayer.factory.factory.buildings.find(instance => instance.type === 'mine')
    assert(!!mine, '缺少上一节创建的矿井')
    mine!.coalMode = true
    mine!.slots[0]!.recipeId = 'ironOre'
    const oreBefore = factoryPlayer.factory.factory.stock.ironOre ?? 0
    let simNow = Date.now() + 10_000
    for (let i = 0; i < 3; i++) {
      simNow += 1000
      await server.room.tickOnce(simNow)
    }
    assert((factoryPlayer.factory.factory.stock.ironOre ?? 0) > oreBefore, 'tick 后工厂铁矿没有增长')
    assert(server.room.tickCount >= 3, 'tick 计数未增加')
    console.log('[factory] 服务端 tick 推进工厂生产正常')
  }

  // 7.8) 聊天：公共频道 / 防刷屏 / 私聊不泄露
  {
    const bobPlayer = server.room.profileOf(bob.playerId)!
    const carolPlayer = carolId ? server.room.profileOf(carolId) : undefined
    const bobBefore = bobPlayer.chatMessages?.length ?? 0

    alice.client.send({ t: 'cmd', seq: 40, command: { type: 'chat.send', text: 'hello galaxy' } })
    await alice.client.next(m => m.t === 'ack' && m.seq === 40, 5000, '公共聊天 ack')
    await waitFor(() => (bobPlayer.chatMessages?.length ?? 0) === bobBefore + 1, 3000, 'Bob 收到公共聊天')

    const latest = bobPlayer.chatMessages![bobPlayer.chatMessages!.length - 1]!
    assert(latest.text === 'hello galaxy', '公共聊天内容不正确')
    assert(latest.fromId === alice.playerId, '公共聊天发送者 ID 不正确')
    assert(latest.fromName === 'Alice', `公共聊天发送者昵称不正确：${latest.fromName}`)

    // 客户端应当通过补丁的 reports 收到聊天记录
    const chatPatch = (await bob.client.next(
      m => m.t === 'patch' && Array.isArray(m.reports?.chatMessages),
      5000,
      '聊天补丁'
    )) as Extract<ServerMessage, { t: 'patch' }>
    assert(Array.isArray(chatPatch.reports?.chatMessages), '聊天没有随补丁下发')

    // 防刷屏：1 秒内再发一条会被拒绝
    alice.client.send({ t: 'cmd', seq: 41, command: { type: 'chat.send', text: 'spam' } })
    const spamReject = (await alice.client.next(m => m.t === 'reject' && m.seq === 41, 5000, '刷屏拒绝')) as Extract<
      ServerMessage,
      { t: 'reject' }
    >
    assert(!!spamReject, '刷屏没有被拒绝')

    // 私聊：只投递给双方，不会出现在第三方聊天记录里
    await new Promise(resolveSleep => setTimeout(resolveSleep, 1100))
    const bobPrivateBefore = bobPlayer.chatMessages?.length ?? 0
    alice.client.send({
      t: 'cmd',
      seq: 42,
      command: { type: 'chat.send', text: 'secret', toPlayerId: bob.playerId }
    })
    await alice.client.next(m => m.t === 'ack' && m.seq === 42, 5000, '私聊 ack')
    await waitFor(() => (bobPlayer.chatMessages?.length ?? 0) === bobPrivateBefore + 1, 3000, 'Bob 收到私聊')

    if (carolPlayer) {
      assert(
        !(carolPlayer.chatMessages ?? []).some(message => message.text === 'secret'),
        '私聊泄露给了其他玩家'
      )
    }
    console.log('[chat] 公共频道 / 私聊 / 防刷屏 全部正常')
  }

  // 7) 重连：令牌换回同一个玩家
  alice.client.close()
  await new Promise(resolveSleep => setTimeout(resolveSleep, 100))
  const aliceAgain = await connectAndJoin(server.port, 'Alice', alice.token)
  assert(aliceAgain.playerId === alice.playerId, '令牌重连没有回到同一个玩家')
  assert(aliceAgain.snapshot.self.planets[0].id === aliceHome.id, '重连后数据丢失')

  // 8) 存档 + 重启
  bob.client.close()
  aliceAgain.client.close()
  await new Promise(resolveSleep => setTimeout(resolveSleep, 100))
  await server.close()

  const saved = JSON.parse(readFileSync(join(dataDir, 'world.json'), 'utf8')) as {
    players: Record<string, unknown>
  }
  assert(Object.keys(saved.players).length === 3, '存档中的玩家数量不正确')

  server = await startServer({
    port: 0,
    host: '127.0.0.1',
    staticDir,
    dataDir,
    visibility: 'public',
    tickMs: 3_600_000,
    autosaveMs: 3_600_000
  })

  const resumed = await connectAndJoin(server.port, 'Alice', alice.token)
  assert(resumed.playerId === alice.playerId, '重启后令牌失效')
  assert(resumed.snapshot.self.planets.length === 1, '重启后星球丢失')

  // 9) 在线人数统计
  assert(server.room.onlineCount === 1, '在线人数统计不正确')

  // 9.5) 顶号与令牌错配（同一浏览器两个窗口的典型场景）
  {
    const eva1 = await connectAndJoin(server.port, 'Eva', undefined, PROTOCOL_VERSION, undefined, 'eva-pass-1234')

    // 同令牌 + 同名 → 服务端踢掉旧连接，旧连接收到 replaced
    const eva2 = await connectAndJoin(server.port, 'Eva', eva1.token)
    const closed = await eva1.client.closed
    assert(closed.reason === 'replaced', `旧连接未被顶号（reason=${closed.reason}）`)

    // 同令牌 + 不同名 → 当作新账号，不会顶掉 Eva
    const frank = await connectAndJoin(server.port, 'Frank', eva2.token, PROTOCOL_VERSION, undefined, 'frank-pass-1234')
    assert(frank.playerId !== eva2.playerId, '令牌与昵称不匹配时仍然复用了原账号')

    // Eva 依然在线：还能发命令并收到 ack
    eva2.client.send({ t: 'cmd', seq: 90, command: { type: 'chat.send', text: 'still here' } })
    await eva2.client.next(m => m.t === 'ack' && m.seq === 90, 3000, 'Eva 仍在线')

    frank.client.close()
    eva2.client.close()
    await new Promise(resolveSleep => setTimeout(resolveSleep, 50))
    console.log('[auth] 顶号断开与令牌错配处理正常')
  }

  resumed.client.close()
  await new Promise(resolveSleep => setTimeout(resolveSleep, 50))

  // 10) 客户端 store 端到端（真实 Pinia + 真实 WebSocket 客户端）
  await runClientStoreScenario(server.port, server.room)

  await server.close()
  rmSync(dataDir, { recursive: true, force: true })

  console.log('✅ 服务端冒烟测试通过：登录/可见性/命令/补丁/tick/存档/重连/客户端同步 全部正常')
}

const waitFor = async (predicate: () => boolean, timeoutMs: number, label: string): Promise<void> => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return
    await new Promise(resolveSleep => setTimeout(resolveSleep, 25))
  }
  fail(`等待超时：${label}`)
}

/**
 * 用真实的客户端 store 连服务器：
 * `useNetStore().connect()` → `handleWelcome` 写入 Pinia → `dispatchCommand` 走 WS → `handlePatch` 回写 Pinia
 */
const runClientStoreScenario = async (port: number, room: Room): Promise<void> => {
  setActivePinia(createPinia())

  const gameStore = useGameStore()
  const universeStore = useUniverseStore()
  const netStore = useNetStore()

  let lastReject: string | undefined
  netStore.setHandlers({ onReject: reason => (lastReject = reason) })

  netStore.serverUrl = `ws://127.0.0.1:${port}/ws`
  netStore.name = 'ClientTester'
  netStore.password = 'client-pass-1234'
  netStore.connect()

  await waitFor(() => netStore.status === 'online', 5000, '客户端连接')
  await waitFor(() => gameStore.player.planets.length > 0, 5000, '快照写入 Pinia')

  assert(netStore.playerId === gameStore.player.id, '客户端玩家 ID 与服务端不一致')
  assert(Object.keys(universeStore.planets).length > 0, '客户端没有收到可见星球')

  // 工厂命令：客户端 → 服务端 → 补丁回写
  const serverPlayer = room.profileOf(netStore.playerId)!
  const before = serverPlayer.factory.factory.buildings.length
  const buildResult = dispatchCommand({ type: 'factory.build', buildingType: 'mine', level: 1 })
  assert(buildResult.ok, '联机模式下工厂建造命令未提交')
  await waitFor(
    () => gameStore.player.factory.factory.buildings.length === before + 1,
    5000,
    '工厂建造补丁回写'
  )
  assert(
    gameStore.player.factory.factory.buildings.some(instance => instance.type === 'mine'),
    '客户端没有收到工厂矿井'
  )

  // 拒绝路径：非法建筑类型
  dispatchCommand({ type: 'factory.build', buildingType: 'not-a-building' as never, level: 1 })
  await waitFor(() => !!lastReject, 5000, '服务端拒绝工厂命令')
  assert(lastReject === 'errors.requirementsNotMet', `拒绝原因不正确：${lastReject}`)

  netStore.disconnect()
  await waitFor(() => netStore.status === 'idle', 3000, '断开连接')
}

main().catch(error => {
  console.error('❌ 服务端冒烟测试异常：', error)
  process.exit(1)
})
