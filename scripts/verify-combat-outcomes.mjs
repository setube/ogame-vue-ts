import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Exercise production combat and mission entry points without real saved data.
const savedStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const savedSelf = Object.getOwnPropertyDescriptor(globalThis, 'self')
const values = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key),
  clear: () => values.clear()
} })
const responses = []
const workerSelf = { postMessage: value => responses.push(structuredClone(value)), onmessage: null }
Object.defineProperty(globalThis, 'self', { configurable: true, value: workerSelf })
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } }
})
after(async () => {
  await server.close()
  if (savedStorage) Object.defineProperty(globalThis, 'localStorage', savedStorage)
  else delete globalThis.localStorage
  if (savedSelf) Object.defineProperty(globalThis, 'self', savedSelf)
  else delete globalThis.self
})
await server.ssrLoadModule('/src/workers/battle.worker.ts')
const simulator = await server.ssrLoadModule('/src/utils/battleSimulator.ts')
const fleetLogic = await server.ssrLoadModule('/src/logic/fleetLogic.ts')
const npcBehavior = await server.ssrLoadModule('/src/logic/npcBehaviorLogic.ts')
const npcGrowth = await server.ssrLoadModule('/src/logic/npcGrowthLogic.ts')
const missileLogic = await server.ssrLoadModule('/src/logic/missileLogic.ts')
const planetLogic = await server.ssrLoadModule('/src/logic/planetLogic.ts')
const diplomaticLogic = await server.ssrLoadModule('/src/logic/diplomaticLogic.ts')
const { SHIPS } = await server.ssrLoadModule('/src/config/gameConfig.ts')
const { workerManager } = await server.ssrLoadModule('/src/workers/workerManager.ts')
const { createPinia } = await server.ssrLoadModule('pinia')
const { useGameStore } = await server.ssrLoadModule('/src/stores/gameStore.ts')
// Supplying the instance to the real store also selects it in the externalized
// Pinia module used by Vite SSR, rather than relying on a second module copy.
useGameStore(createPinia())
const dispatch = (type, payload) => {
  workerSelf.onmessage({ data: structuredClone({ id: 'combat-regression', type, payload }) })
  const response = responses.at(-1)
  assert.equal(response?.success, true, response?.error)
  return response.data
}
// The transport is local; calculations still run through the actual validated
// Worker handler used by both the simulator screen and live combat.
workerManager.simulateBattle = async payload => dispatch('SIMULATE_BATTLE', payload)
workerManager.calculatePlunder = async payload => dispatch('CALCULATE_PLUNDER', payload)
workerManager.calculateDebris = async payload => dispatch('CALCULATE_DEBRIS', payload)
const resources = (extra = {}) => ({ metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0, ...extra })
const planet = (id = 'home', ownerId = 'player', position = { galaxy: 1, system: 1, position: 1 }) => ({
  ...planetLogic.createInitialPlanet(ownerId), id, ownerId, position, resources: resources()
})
const player = home => ({ id: 'player', planets: [home], officers: {}, technologies: {}, fleetMissions: [], points: 100000 })
const npc = (home = planet('npc-home', 'npc', { galaxy: 1, system: 1, position: 2 })) => ({
  id: home.ownerId, name: 'NPC', planets: [home], technologies: { espionageTechnology: 8 },
  aiType: 'aggressive', difficulty: 'medium', fleetMissions: [], playerSpyReports: {},
  relations: { player: { reputation: -80, status: 'hostile' } },
  attackedBy: { player: { count: 10, lastAttackTime: Date.now() - 700000, planetId: 'home' } },
  revengeTarget: 'player'
})
const mission = (fleet, target, type = 'attack', owner = 'player') => fleetLogic.createFleetMission(
  owner, owner === 'player' ? 'home' : 'npc-home', target.position, type, fleet, resources(), 10
)
const report = (target, extra = {}) => ({
  id: 'intel', timestamp: Date.now(), spyId: 'npc', targetPlanetId: target.id,
  targetPlayerId: target.ownerId, targetPosition: { ...target.position },
  resources: { ...target.resources }, fleet: { ...target.fleet }, defense: { ...target.defense },
  ...extra
})
const withRandom = async (value, action) => {
  const saved = Math.random
  Math.random = () => value
  try { return await action() } finally { Math.random = saved }
}
const config = { ...npcBehavior.calculateDynamicBehavior(100000), attackFleetSizeRatio: 1 }
const battle = (attacker, defender, maxRounds = 1) => dispatch('SIMULATE_BATTLE', { attacker, defender, maxRounds })
const launcherLosses = result => result.roundDetails[0].defenderLosses.defense.rocketLauncher || 0
const withDelayedBattle = async action => {
  const simulate = workerManager.simulateBattle
  const releases = []
  workerManager.simulateBattle = async payload => {
    await new Promise(resolve => releases.push(resolve))
    return simulate(payload)
  }
  try { return await action(releases) } finally {
    for (const release of releases) release()
    workerManager.simulateBattle = simulate
  }
}
const raider = id => ({ ...player(planet(`${id}-home`, id)), id })

test('Worker and direct simulator share exactly the same rapid-fire calculation', () => withRandom(0.975, () => {
  const attacker = { ships: { deathstar: 1 } }
  const defender = { ships: {}, defense: { rocketLauncher: 30 } }
  const result = battle(attacker, defender)
  assert.deepEqual(result, structuredClone(simulator.simulateBattle(attacker, defender, 1)))
  assert.equal(launcherLosses(result), 30)
}))

test('Deathstar and Bomber rapid fire outperform a Battleship against defense', () => withRandom(0.94, () => {
  const target = { ships: {}, defense: { rocketLauncher: 30 } }
  assert.equal(launcherLosses(battle({ ships: { bomber: 1 } }, target)), 30)
  assert.equal(launcherLosses(battle({ ships: { battleship: 1 } }, target)), 1)
}))

test('rapid-fire continuation honors the configured probability threshold', () => withRandom(0.95, () => {
  // Bomber N=20 continues below .95, not at .95. Deathstar N=200 continues.
  const target = { ships: {}, defense: { rocketLauncher: 30 } }
  assert.equal(launcherLosses(battle({ ships: { bomber: 1 } }, target)), 1)
  assert.equal(launcherLosses(battle({ ships: { deathstar: 1 } }, target)), 30)
}))

test('defending ships also receive their configured rapid fire', () => withRandom(0.5, () => {
  const result = battle({ ships: { lightFighter: 200 } }, { ships: { deathstar: 1 } })
  assert.equal(result.attackerLosses.lightFighter, 200)
  assert.equal(result.winner, 'defender')
  assert.equal(result.rounds, 1)
}))

test('long rapid-fire chains do not recurse or mutate the supplied forces', () => withRandom(0.5, () => {
  const attacker = { ships: { deathstar: 1 } }
  const defender = { ships: { espionageProbe: 15000 } }
  const before = structuredClone({ attacker, defender })
  const result = battle(attacker, defender)
  assert.equal(result.defenderLosses.fleet.espionageProbe, 15000)
  assert.deepEqual({ attacker, defender }, before)
}))

test('live player attack applies reported net defense losses once and snapshots initial forces', () => withRandom(0.5, async () => {
  const home = planet()
  const target = planet('npc-home', 'npc', { galaxy: 1, system: 1, position: 2 })
  target.defense.rocketLauncher = 10
  target.resources.darkMatter = 100
  const sent = mission({ deathstar: 1 }, target)
  const result = await fleetLogic.processAttackArrival(sent, target, player(home), { technologies: {} }, [home, target])
  assert.equal(result.battleResult.defenderLosses.defense.rocketLauncher, 3)
  assert.equal(target.defense.rocketLauncher, 7, '70% repair is applied only by the simulator')
  assert.equal(result.battleResult.defenderDefense.rocketLauncher, 10, 'report must retain pre-battle forces')
  assert.equal(target.resources.darkMatter, 50)
  assert.equal(sent.cargo.darkMatter, 50)
  assert.equal(sent.status, 'returning')
}))

test('live NPC attack applies the same net losses and deducts plundered dark matter', () => withRandom(0.5, async () => {
  const home = planet()
  home.defense.rocketLauncher = 10
  home.resources.darkMatter = 100
  const attacker = npc()
  const sent = mission({ deathstar: 1 }, home, 'attack', 'npc')
  const result = await fleetLogic.processNPCAttackArrival(attacker, sent, home, player(home), [home, ...attacker.planets])
  assert.equal(home.defense.rocketLauncher, 10 - result.battleResult.defenderLosses.defense.rocketLauncher)
  assert.equal(home.defense.rocketLauncher, 7)
  assert.equal(result.battleResult.defenderDefense.rocketLauncher, 10)
  assert.equal(home.resources.darkMatter + sent.cargo.darkMatter, 100)
}))

test('the mission updater uses the owning NPC technologies for both attack and Destroy combat', () => withRandom(0.99, async () => {
  const home = planet()
  const owner = player(home)
  for (const type of ['attack', 'destroy']) {
    const targetNpc = npc()
    const target = targetNpc.planets[0]
    target.fleet = { deathstar: 1 }
    targetNpc.technologies = { weaponsTechnology: 100, shieldingTechnology: 100, armourTechnology: 100 }
    const sent = mission({ deathstar: 2 }, target, type)
    const planets = new Map([['1:1:1', home], ['1:1:2', target]])
    const result = await fleetLogic.updateFleetMissions([sent], planets, new Map(), owner, null, sent.arrivalTime, [targetNpc])
    assert.equal(result.battleReports.length, 1)
    assert.equal(result.battleReports[0].winner, 'defender', `${type} must not treat a developed NPC as zero-tech`)
    assert.equal(sent.fleet.deathstar || 0, 0)
    assert.equal(target.fleet.deathstar, 1)
    assert.deepEqual(result.destroyedPlanetIds, [])
  }
}))

for (const kind of ['player attack', 'NPC attack', 'Destroy']) {
  test(`delayed ${kind} arrivals settle and return a report only once per mission`, () => withRandom(0.5, () => withDelayedBattle(async releases => {
    const target = planet()
    target.defense.rocketLauncher = 10
    target.resources.metal = 1000
    const attacker = raider('raider')
    const defendingPlayer = player(target)
    const attackingNpc = npc()
    const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position,
      kind === 'Destroy' ? 'destroy' : 'attack', { deathstar: 1 }, resources(), 10)
    const invoke = () => kind === 'NPC attack'
      ? fleetLogic.processNPCAttackArrival(attackingNpc, sent, target, defendingPlayer, [target])
      : kind === 'Destroy'
        ? fleetLogic.processDestroyArrival(sent, target, attacker, defendingPlayer, [target])
        : fleetLogic.processAttackArrival(sent, target, attacker, defendingPlayer, [target])
    const first = invoke()
    const duplicate = invoke()
    assert.equal(await duplicate, null)
    assert.equal(releases.length, 1, 'only one Worker request is in flight')
    assert.equal(target.defense.rocketLauncher, 10)
    assert.equal(target.resources.metal, 1000)
    releases[0]()
    assert.ok(await first)
    assert.equal(target.defense.rocketLauncher, 7)
    const after = structuredClone({ target, sent })
    assert.equal(await invoke(), null, 'a completed arrival cannot be settled again')
    assert.deepEqual({ target, sent }, after)
  })))
}

test('concurrent player, NPC and mission-updater attacks at one target conserve all plunder', () => withRandom(0.5, () => withDelayedBattle(async releases => {
  const target = planet()
  target.resources.metal = 1000
  const targetCopy = structuredClone(target)
  const thirdCopy = structuredClone(target)
  const firstOwner = raider('first')
  const thirdOwner = raider('third')
  const defendingPlayer = player(target)
  const attackingNpc = npc()
  const makeMission = owner => fleetLogic.createFleetMission(owner.id, owner.planets[0].id, target.position, 'attack', { deathstar: 1 }, resources(), 10)
  const firstMission = makeMission(firstOwner)
  const secondMission = makeMission(attackingNpc)
  const thirdMission = makeMission(thirdOwner)
  const first = fleetLogic.processAttackArrival(firstMission, target, firstOwner, defendingPlayer, [target])
  const second = fleetLogic.processNPCAttackArrival(attackingNpc, secondMission, targetCopy, defendingPlayer, [targetCopy])
  const planets = new Map([['1:1:1', thirdCopy]])
  const third = fleetLogic.updateFleetMissions([thirdMission], planets, new Map(), thirdOwner, defendingPlayer, thirdMission.arrivalTime)
  const duplicate = await fleetLogic.updateFleetMissions([thirdMission], planets, new Map(), thirdOwner, defendingPlayer, thirdMission.arrivalTime)
  assert.equal(duplicate.battleReports.length, 0)
  assert.equal(releases.length, 1)
  releases[0]()
  assert.ok(await first)
  await Promise.resolve()
  assert.equal(releases.length, 2)
  releases[1]()
  assert.ok(await second)
  await Promise.resolve()
  assert.equal(releases.length, 3)
  releases[2]()
  assert.equal((await third).battleReports.length, 1)
  assert.deepEqual([firstMission.cargo.metal, secondMission.cargo.metal, thirdMission.cargo.metal], [500, 250, 125])
  for (const mirror of [target, targetCopy, thirdCopy]) assert.equal(mirror.resources.metal, 125)
  assert.equal(firstMission.cargo.metal + secondMission.cargo.metal + thirdMission.cargo.metal + target.resources.metal, 1000)
})))

for (const kind of ['player', 'NPC']) {
  for (const [change, multiplier] of [['spent', 0.1], ['produced', 2]]) {
    test(`${kind} loot remains conserved when resources are ${change} while the battle Worker runs`, () => withRandom(0.5, () => withDelayedBattle(async releases => {
      const target = planet()
      const initial = resources({ metal: 100, crystal: 200, deuterium: 300, darkMatter: 400 })
      target.resources = { ...initial }
      const attacker = raider('raider')
      const attackingNpc = npc()
      const cargo = resources({ metal: 5, darkMatter: 2 })
      const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position, 'attack', { deathstar: 1 }, cargo, 10)
      const arrival = kind === 'NPC'
        ? fleetLogic.processNPCAttackArrival(attackingNpc, sent, target, player(target), [target])
        : fleetLogic.processAttackArrival(sent, target, attacker, player(target), [target])
      await Promise.resolve()
      assert.equal(releases.length, 1)
      const duringBattle = resources(Object.fromEntries(Object.entries(initial).map(([type, value]) => [type, value * multiplier])))
      target.resources = { ...duringBattle }
      releases[0]()
      const result = await arrival
      for (const type of ['metal', 'crystal', 'deuterium', 'darkMatter']) {
        const plunder = Math.min(initial[type] / 2, duringBattle[type])
        assert.equal(result.battleResult.plunder[type], plunder)
        assert.equal(sent.cargo[type], cargo[type] + plunder)
        assert.equal(target.resources[type], duringBattle[type] - plunder)
        assert.equal(target.resources[type] + sent.cargo[type], duringBattle[type] + cargo[type], `${type} is transferred rather than created`)
      }
    })))
  }
}

test('planet and moon IDs at the same coordinates have independent battle queues and inventories', () => withRandom(0.5, () => withDelayedBattle(async releases => {
  const target = planet()
  target.resources.metal = 1000
  const moon = { ...structuredClone(target), id: 'moon', isMoon: true, parentPlanetId: target.id, resources: resources({ metal: 2000 }) }
  const attacker = raider('raider')
  const arrivals = [target, moon].map(body => {
    const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, body.position, 'attack', { deathstar: 1 }, resources(), 10)
    return fleetLogic.processAttackArrival(sent, body, attacker, player(body), [target, moon])
  })
  await Promise.resolve()
  assert.equal(releases.length, 2, 'unrelated body IDs do not block one another')
  releases.forEach(release => release())
  const results = await Promise.all(arrivals)
  assert.deepEqual(results.map(result => result.battleResult.plunder.metal), [500, 1000])
  assert.equal(target.resources.metal, 500)
  assert.equal(moon.resources.metal, 1000)
})))

test('a failed Worker request releases both arrival locks and permits a safe retry', async () => {
  const target = planet()
  target.resources.metal = 1000
  const attacker = raider('retry')
  const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position, 'attack', { deathstar: 1 }, resources(), 10)
  const simulate = workerManager.simulateBattle
  let attempts = 0
  workerManager.simulateBattle = async payload => {
    if (++attempts === 1) throw new Error('deliberate Worker failure')
    return simulate(payload)
  }
  const before = structuredClone({ target, sent })
  try {
    const invoke = () => fleetLogic.processAttackArrival(sent, target, attacker, player(target), [target])
    await assert.rejects(invoke(), /deliberate Worker failure/)
    assert.deepEqual({ target, sent }, before, 'a failed calculation applies no partial result')
    assert.ok(await invoke())
    assert.equal(attempts, 2)
    assert.equal(target.resources.metal, 500)
    assert.equal(sent.cargo.metal, 500)
  } finally { workerManager.simulateBattle = simulate }
})

test('a successful Destroy prevents an already queued attack from fighting or plundering the removed body', () => withRandom(0.5, () => withDelayedBattle(async releases => {
  const target = planet()
  target.defense.rocketLauncher = 10
  target.resources.metal = 1000
  const attacker = raider('destroyer')
  const makeMission = type => fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position, type, { deathstar: 100 }, resources(), 10)
  const destroyMission = makeMission('destroy')
  const attackMission = makeMission('attack')
  const destroy = fleetLogic.processDestroyArrival(destroyMission, target, attacker, player(target), [target])
  const attack = fleetLogic.processAttackArrival(attackMission, target, attacker, player(target), [target])
  const missile = missileLogic.createMissileAttack(attacker.id, attacker.planets[0], target.position, target.id, 1)
  let missileSettled = false
  const missileResult = fleetLogic.processMissileArrival(missile, target, () => { missileSettled = true })
  await Promise.resolve()
  assert.equal(releases.length, 1)
  releases[0]()
  assert.equal((await destroy).success, true)
  assert.equal(await attack, null)
  assert.equal(await missileResult, null)
  assert.equal(missileSettled, false)
  assert.equal(missile.status, 'arrived')
  assert.equal(releases.length, 1)
  assert.equal(attackMission.status, 'returning')
  assert.equal(attackMission.cargo.metal, 0)
  assert.equal(target.resources.metal, 1000)
})))

test('Destroy battle reports describe zero plunder and preserve both loaded cargo and target resources', () => withRandom(0.5, async () => {
  const target = planet()
  target.defense.rocketLauncher = 10
  target.resources = resources({ metal: 1000, darkMatter: 100 })
  const attacker = raider('destroyer')
  const cargo = resources({ metal: 200, darkMatter: 10 })
  const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position, 'destroy', { deathstar: 1 }, cargo, 10)
  const before = { ...target.resources }
  const result = await fleetLogic.processDestroyArrival(sent, target, attacker, player(target), [target])
  assert.equal(result.success, false)
  assert.equal(result.battleResult.winner, 'attacker')
  assert.deepEqual(result.battleResult.plunder, resources())
  assert.deepEqual(target.resources, before)
  assert.deepEqual(sent.cargo, cargo)
}))

for (const order of ['battle first', 'missile first']) {
  test(`${order}: queued missiles and fleet battles preserve final defense and only settle each missile once`, () => withRandom(0.5, () => withDelayedBattle(async releases => {
    const target = planet()
    target.defense.rocketLauncher = 10
    target.resources.metal = 1000
    const mirror = structuredClone(target)
    const attacker = raider('attacker')
    const sent = fleetLogic.createFleetMission(attacker.id, attacker.planets[0].id, target.position, 'attack', { deathstar: 1 }, resources(), 10)
    const missile = missileLogic.createMissileAttack(attacker.id, attacker.planets[0], target.position, target.id, 1)
    let settlements = 0
    const settleMissile = () => {
      settlements++
      const impact = missileLogic.calculateMissileImpact(1, mirror)
      missileLogic.applyMissileAttackResult(mirror, impact.defenseLosses)
      return impact
    }
    const startBattle = () => fleetLogic.processAttackArrival(sent, target, attacker, player(target), [target])
    const startMissile = () => fleetLogic.processMissileArrival(missile, mirror, settleMissile)
    let battleArrival
    let missileArrival
    if (order === 'battle first') {
      battleArrival = startBattle()
      missileArrival = startMissile()
    } else {
      missileArrival = startMissile()
      battleArrival = startBattle()
    }
    assert.equal(await startMissile(), null, 'a second game tick does not duplicate an in-flight settlement')
    if (order === 'missile first') {
      assert.equal((await missileArrival).defenseLosses.rocketLauncher, 10)
      await Promise.resolve()
    }
    assert.equal(releases.length, 1)
    releases[0]()
    const result = await battleArrival
    const impact = await missileArrival
    assert.equal(impact.defenseLosses.rocketLauncher, order === 'battle first' ? 7 : 10)
    assert.equal(result.battleResult.defenderDefense.rocketLauncher, order === 'battle first' ? 10 : 0)
    assert.equal(target.defense.rocketLauncher, 0)
    assert.equal(mirror.defense.rocketLauncher, 0)
    assert.equal(target.resources.metal + sent.cargo.metal, 1000)
    assert.deepEqual(mirror.resources, target.resources)
    assert.equal(missile.status, 'arrived')
    assert.equal(await startMissile(), null)
    assert.equal(settlements, 1)
  })))
}

test('a rejected missile settlement releases the queue and remains retryable', async () => {
  const target = planet()
  target.defense.rocketLauncher = 10
  const missile = missileLogic.createMissileAttack('player', planet('source'), target.position, target.id, 1)
  await assert.rejects(fleetLogic.processMissileArrival(missile, target, () => { throw new Error('missile failure') }), /missile failure/)
  assert.equal(missile.status, 'flying')
  assert.equal(target.defense.rocketLauncher, 10)
  const result = await fleetLogic.processMissileArrival(missile, target, () => {
    const impact = missileLogic.calculateMissileImpact(1, target)
    missileLogic.applyMissileAttackResult(target, impact.defenseLosses)
    return impact
  })
  assert.equal(result.defenseLosses.rocketLauncher, 10)
  assert.equal(target.defense.rocketLauncher, 0)
  assert.equal(missile.status, 'arrived')
})

test('missile losses remain destroyed in subsequent spy reports and NPC growth', () => withRandom(0.5, () => {
  const target = planet('npc-home', 'npc', { galaxy: 1, system: 1, position: 2 })
  target.defense.rocketLauncher = 10
  const targetNpc = npc(target)
  targetNpc.distanceToHomeworld = 1
  const impact = missileLogic.calculateMissileImpact(1, target)
  assert.equal(impact.defenseLosses.rocketLauncher, 10)
  missileLogic.applyMissileAttackResult(target, impact.defenseLosses)
  npcGrowth.initializeNPCByDistance(targetNpc, { galaxy: 1, system: 1, position: 1 })
  npcGrowth.updateNPCGrowthByDistance(targetNpc, { galaxy: 1, system: 1, position: 1 }, 1801)
  const scout = player(planet())
  scout.technologies.espionageTechnology = 20
  const spy = mission({ espionageProbe: 10 }, target, 'spy')
  const result = fleetLogic.processSpyArrival(spy, target, scout, null, [targetNpc])
  assert.equal(result.success, true)
  assert.equal(target.defense.rocketLauncher, 0)
  assert.equal(result.report.defense.rocketLauncher, 0)
}))

test('initialized and migrated NPCs are not reset by distance initialization', () => {
  const targetNpc = npc()
  npcGrowth.initializeNPCByDistance(targetNpc, { galaxy: 1, system: 1, position: 1 })
  assert.ok(targetNpc.planets[0].defense.rocketLauncher > 0, 'fresh NPC is initialized')
  targetNpc.planets[0].fleet = { espionageProbe: 0, lightFighter: 0 }
  targetNpc.planets[0].defense = { rocketLauncher: 0 }
  targetNpc.planets[0].resources = resources()
  const before = structuredClone(targetNpc.planets)
  npcGrowth.initializeNPCByDistance(targetNpc, { galaxy: 1, system: 1, position: 1 })
  assert.deepEqual(targetNpc.planets, before)
})

test('probe inventory normalization never grants ships for missing or explicit-zero counts', () => {
  const targetNpc = npc()
  targetNpc.planets[0].fleet.espionageProbe = 0
  targetNpc.fleetMissions.push({ fleet: { espionageProbe: 5 }, status: 'outbound' })
  npcGrowth.ensureNPCSpyProbes([targetNpc])
  assert.equal(targetNpc.planets[0].fleet.espionageProbe, 0)
  delete targetNpc.planets[0].fleet.espionageProbe
  npcGrowth.ensureNPCSpyProbes([targetNpc])
  assert.equal(targetNpc.planets[0].fleet.espionageProbe, 0)
  delete targetNpc.planets[0].fleet
  npcGrowth.ensureNPCSpyProbes([targetNpc])
  assert.deepEqual(targetNpc.planets[0].fleet, { espionageProbe: 0 })
})

test('NPC replacement ships require prerequisites and deduct their exact resource cost', () => {
  const targetNpc = npc()
  const home = targetNpc.planets[0]
  home.fleet = { lightFighter: 0 }
  home.buildings = {}
  targetNpc.technologies = {}
  const ship = SHIPS.lightFighter
  const quantity = 3
  const budget = resources(Object.fromEntries(Object.entries(ship.cost).map(([key, value]) => [key, value * quantity])))
  home.resources = { ...budget }
  npcGrowth.autoBuildNPCFleet(targetNpc)
  assert.equal(home.fleet.lightFighter, 0, 'resources alone do not unlock a ship')
  assert.deepEqual(home.resources, budget)
  for (const [key, level] of Object.entries(ship.requirements)) {
    home.buildings[key] = level
    targetNpc.technologies[key] = level
  }
  home.resources = resources()
  npcGrowth.autoBuildNPCFleet(targetNpc)
  assert.equal(home.fleet.lightFighter, 0, 'destroyed forces do not respawn without resources')
  home.resources = { ...budget }
  npcGrowth.autoBuildNPCFleet(targetNpc)
  assert.equal(home.fleet.lightFighter, quantity)
  assert.deepEqual(home.resources, resources())
})

test('Destroy permanently removes only the target and its moon from NPC ownership and future lookup', () => withRandom(0, async () => {
  const home = planet()
  const owner = player(home)
  const targetNpc = npc()
  const target = targetNpc.planets[0]
  target.fleet = {}
  target.defense = {}
  const moon = { ...planetLogic.createMoon(target, target.position, targetNpc.id), id: 'npc-moon', fleet: {}, defense: {} }
  const colony = planet('npc-colony', 'npc', { galaxy: 1, system: 1, position: 3 })
  targetNpc.planets.push(moon, colony)
  targetNpc.distanceToHomeworld = 1
  const planets = new Map([['1:1:1', home], ['1:1:2', target], ['1:1:2:moon', moon], ['1:1:3', colony]])
  const sent = mission({ deathstar: 100 }, target, 'destroy')
  const result = await fleetLogic.updateFleetMissions([sent], planets, new Map(), owner, null, sent.arrivalTime, [targetNpc])
  assert.deepEqual(new Set(result.destroyedPlanetIds), new Set([target.id, moon.id]))
  assert.deepEqual(targetNpc.planets.map(item => item.id), [colony.id])
  assert.deepEqual([...planets.values()].map(item => item.id), [home.id, colony.id])
  npcGrowth.initializeNPCByDistance(targetNpc, home.position)
  npcGrowth.updateNPCGrowthByDistance(targetNpc, home.position, 0)
  const retry = mission({ deathstar: 1 }, target, 'destroy')
  const later = await fleetLogic.updateFleetMissions([retry], planets, new Map(), owner, null, retry.arrivalTime, [targetNpc])
  assert.deepEqual(later.destroyedPlanetIds, [])
  assert.deepEqual(targetNpc.planets.map(item => item.id), [colony.id])
}))

test('Destroying the final NPC planet permits elimination and growth cannot recreate its territory', () => withRandom(0, async () => {
  const home = planet()
  const owner = player(home)
  const targetNpc = npc()
  const target = targetNpc.planets[0]
  target.fleet = {}
  target.defense = {}
  const ally = npc(planet('ally-home', 'ally', { galaxy: 1, system: 1, position: 3 }))
  ally.allies = [targetNpc.id]
  const npcs = [targetNpc, ally]
  const planets = new Map([['1:1:1', home], ['1:1:2', target], ['1:1:3', ally.planets[0]]])
  const sent = mission({ deathstar: 100 }, target, 'destroy')
  await fleetLogic.updateFleetMissions([sent], planets, new Map(), owner, null, sent.arrivalTime, npcs)
  assert.deepEqual(targetNpc.planets, [])
  npcGrowth.initializeNPCByDistance(targetNpc, home.position)
  npcGrowth.ensureNPCSpyProbes([targetNpc])
  npcGrowth.updateNPCGrowthByDistance(targetNpc, home.position, 3600)
  npcGrowth.autoBuildNPCFleet(targetNpc)
  assert.deepEqual(targetNpc.planets, [])
  assert.deepEqual(diplomaticLogic.checkAndHandleEliminatedNPCs(npcs, owner, 'en'), [targetNpc.id])
  assert.deepEqual(ally.allies, [])
  assert.equal(planets.has('1:1:2'), false)
}))

test('a recycler can collect and return debris at its own planet coordinates', async () => {
  const home = planet()
  const owner = player(home)
  const sent = mission({ recycler: 1 }, home, 'recycle')
  const field = { id: 'debris_1_1_1', position: { ...home.position }, resources: { metal: 6000, crystal: 4000 }, createdAt: Date.now() }
  const fields = new Map([[field.id, field]])
  const planets = new Map([['1:1:1', home]])
  const arrival = await fleetLogic.updateFleetMissions([sent], planets, fields, owner, null, sent.arrivalTime)
  assert.deepEqual(arrival.removedDebrisFieldIds, [field.id])
  assert.equal(fields.size, 0)
  assert.equal(sent.cargo.metal, 6000)
  assert.equal(sent.status, 'returning')
  const returned = await fleetLogic.updateFleetMissions([sent], planets, fields, owner, null, sent.returnTime)
  assert.deepEqual(returned.completedMissions, [sent.id])
  assert.equal(home.fleet.recycler, 1)
  assert.equal(home.resources.metal, 6000)
  assert.equal(home.resources.crystal, 4000)
})

test('NPC recyclers avoid armed fleets even when no turrets are present', () => {
  const home = planet()
  home.fleet.battleship = 1
  const recycler = npc()
  recycler.planets[0].fleet.recycler = 5
  const field = { id: 'debris', position: home.position, resources: { metal: 10000, crystal: 0 } }
  assert.equal(npcBehavior.createNPCRecycleMission(recycler, field, player(home), [home]), null)
  assert.equal(recycler.planets[0].fleet.recycler, 5)
  assert.equal(recycler.fleetMissions.length, 0)
})

test('NPC recycling chooses an available source and never dispatches an empty field', () => {
  const home = planet()
  const recycler = npc()
  const second = planet('second', 'npc', { galaxy: 1, system: 1, position: 3 })
  second.fleet.recycler = 2
  recycler.planets.push(second)
  const field = { id: 'debris', position: { galaxy: 1, system: 1, position: 2 }, resources: { metal: 10000, crystal: 0 } }
  const sent = npcBehavior.createNPCRecycleMission(recycler, field, player(home), [home])
  assert.equal(sent.originPlanetId, 'second')
  assert.equal(sent.fleet.recycler, 1)
  assert.equal(npcBehavior.createNPCRecycleMission(recycler, { ...field, resources: { metal: 0, crystal: 0 } }, player(home), [home]), null)
})

test('unknown, stale or mismatched scouting does not produce an attack or deduct ships', () => {
  const home = planet()
  const attacker = npc()
  attacker.planets[0].fleet.battleship = 10
  const before = structuredClone(attacker.planets[0].fleet)
  for (const intel of [report(home, { fleet: undefined }), report(home, { defense: undefined }),
    report(home, { timestamp: Date.now() - 16 * 60000 }), report(home, { targetPlanetId: 'wrong' }),
    report(home, { targetPlayerId: 'wrong' })]) {
    assert.equal(npcBehavior.createNPCAttackMission(attacker, home, intel, config), null)
  }
  assert.deepEqual(attacker.planets[0].fleet, before)
  assert.equal(attacker.fleetMissions.length, 0)
})

test('real scouting changes attack decisions and strong defenders stop revenge and raids', () => withRandom(0.5, () => {
  const home = planet()
  home.fleet.deathstar = 100
  const defender = player(home)
  const attacker = npc()
  attacker.planets[0].fleet.lightFighter = 100
  const spy = mission({ espionageProbe: 5 }, home, 'spy', 'npc')
  npcBehavior.processNPCSpyArrival(attacker, spy, home, defender)
  const before = structuredClone(attacker.planets[0].fleet)
  assert.equal(npcBehavior.createNPCAttackMission(attacker, home, attacker.playerSpyReports.home, config), null)
  assert.equal(npcBehavior.createNPCRevengeMission(attacker, [home], config), null)
  assert.equal(npcBehavior.executeEscalatedRevenge(attacker, defender, [home], config), null)
  assert.equal(npcBehavior.createHarassmentMission(attacker, defender, [home], 'raid'), null)
  assert.deepEqual(attacker.planets[0].fleet, before)
  home.fleet.deathstar = 0
  npcBehavior.processNPCSpyArrival(attacker, mission({ espionageProbe: 5 }, home, 'spy', 'npc'), home, defender)
  assert.ok(npcBehavior.createNPCAttackMission(attacker, home, attacker.playerSpyReports.home, config))
}))

test('known defensive technologies participate in NPC victory estimates', () => {
  const home = planet()
  home.fleet.battleship = 1
  const attacker = npc()
  attacker.planets[0].fleet.battleship = 2
  const intel = report(home, { technologies: { weaponsTechnology: 50, shieldingTechnology: 50, armourTechnology: 50 } })
  assert.ok(npcBehavior.evaluateWinProbability({ battleship: 2 }, intel, {}) < 1)
  assert.equal(npcBehavior.createNPCAttackMission(attacker, home, intel, config), null)
})

test('failed siege preflight leaves every NPC fleet and mission list unchanged', () => withRandom(0.5, () => {
  const home = planet()
  home.fleet.deathstar = 1
  const first = npc()
  first.planets[0].fleet.deathstar = 100
  first.playerSpyReports.home = report(home)
  const second = npc(planet('other', 'other', { galaxy: 1, system: 1, position: 3 }))
  second.planets[0].fleet.lightFighter = 1
  second.playerSpyReports.home = report(home)
  const before = structuredClone([first, second])
  assert.equal(npcBehavior.initiateSiege([first, second], player(home), [home]), null)
  assert.deepEqual([first, second], before)
}))

test('allied counterattacks share recent scouting and reject unknown or overwhelming defenders before deduction', () => withRandom(0, () => {
  const home = planet()
  const attacked = npc()
  const ally = npc(planet('ally-home', 'ally', { galaxy: 1, system: 1, position: 3 }))
  ally.planets[0].fleet.battleship = 100
  attacked.allies = [ally.id]
  const before = structuredClone(ally.planets[0].fleet)
  const respond = () => npcBehavior.checkAllyMutualDefense(attacked, 'player', [attacked, ally], [home], Date.now())
  assert.deepEqual(respond(), [], 'a mutual-defense trigger is not reconnaissance')
  home.fleet.deathstar = 100
  attacked.playerSpyReports.home = report(home)
  assert.deepEqual(respond(), [], 'a known unwinnable counterattack is skipped')
  assert.deepEqual(ally.planets[0].fleet, before)
  assert.deepEqual(ally.fleetMissions, [])
  assert.equal(ally.lastMutualDefenseTime, undefined)
  home.fleet.deathstar = 0
  attacked.playerSpyReports.home = report(home)
  const sent = respond()
  assert.equal(sent.length, 1, 'allies can share usable reconnaissance')
  assert.equal(sent[0].fleet.battleship, 20)
  assert.equal(ally.planets[0].fleet.battleship, 80)
  assert.equal(ally.fleetMissions[0], sent[0])
}))
