import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const values = new Map()
const storage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  clear: () => values.clear()
}
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: storage
})
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: {
    alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) }
  }
})
after(async () => {
  await server.close()
  if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
  else delete globalThis.localStorage
})
beforeEach(() => values.clear())
const planets = await server.ssrLoadModule('/src/logic/planetLogic.ts')
const game = await server.ssrLoadModule('/src/logic/gameLogic.ts')
const stateLogic = await server.ssrLoadModule('/src/logic/planetStateLogic.ts')
const { migrateGameData } = await server.ssrLoadModule('/src/utils/migration.ts')
const { encryptData, decryptData } = await server.ssrLoadModule('/src/utils/crypto.ts')
const { generateId } = await server.ssrLoadModule('/src/utils/id.ts')
const { createGameClock, repairSavedGameClock } = await server.ssrLoadModule('/src/logic/gameClockLogic.ts')
const { MissionType, ShipType, TechnologyType } = await server.ssrLoadModule('/src/types/game.ts')
const fleetLogic = await server.ssrLoadModule('/src/logic/fleetLogic.ts')
const makeState = () => {
  const home = planets.createInitialPlanet('player')
  return {
    player: { ...game.initializePlayer('player'), planets: [home] },
    currentPlanetId: home.id,
    gameTime: Date.now()
  }
}

for (const [format, encode] of [['encrypted', encryptData], ['plain JSON', JSON.stringify]]) {
  test(`${format}: a legacy cleared universe is marked as generated and stays empty across migration`, () => {
    storage.setItem('ogame-vue-ts', encode(makeState()))
    storage.setItem('ogame-vue-ts-universe', encode({ planets: {}, debrisFields: {} }))
    migrateGameData()
    const saved = storage.getItem('ogame-vue-ts-universe')
    assert.equal(decryptData(saved).npcPlanetsGenerated, true)
    assert.deepEqual(decryptData(saved).planets, {})
    migrateGameData()
    assert.equal(storage.getItem('ogame-vue-ts-universe'), saved)
  })
}

for (const [format, encode] of [
  ['encrypted', encryptData],
  ['plain JSON', JSON.stringify]
]) {
  test(`${format}: partial old moon is repaired before ticking and remains usable after restart`, () => {
    const state = makeState()
    const moon = planets.createMoon(state.player.planets[0], state.player.planets[0].position, 'player')
    moon.resources = {
      metal: 43000,
      crystal: 17000,
      deuterium: 0,
      darkMatter: 0,
      energy: 0
    }
    delete moon.buildings
    delete moon.fleet
    delete moon.defense
    delete moon.buildQueue
    delete moon.waitingBuildQueue
    moon.maxSpace = null
    moon.lastUpdate = null
    delete moon.position
    state.player.planets.push(moon)
    state.currentPlanetId = moon.id
    storage.setItem('ogame-vue-ts', encode(state))
    migrateGameData()
    const restored = decryptData(storage.getItem('ogame-vue-ts'))
    assert.doesNotThrow(() => game.processGameUpdate(restored.player, Date.now()))
    const repairedMoon = stateLogic.getCurrentPlanet(restored.player, moon.id)
    assert.equal(repairedMoon.id, moon.id)
    assert.equal(repairedMoon.resources.metal, 43000)
    assert.equal(repairedMoon.maxSpace, 1)
    assert.deepEqual(repairedMoon.position, state.player.planets[0].position)
    restored.currentPlanetId = state.player.planets[0].id
    storage.setItem('ogame-vue-ts', encryptData(restored))
    const saved = storage.getItem('ogame-vue-ts')
    migrateGameData()
    assert.equal(storage.getItem('ogame-vue-ts'), saved)
    assert.equal(stateLogic.getCurrentPlanet(decryptData(saved).player, restored.currentPlanetId).id, restored.currentPlanetId)
  })
}

test('duplicate colony IDs recover independently even with a frozen random source', () => {
  const state = makeState()
  const home = state.player.planets[0]
  for (let i = 2; i <= 5; i++) {
    const colony = structuredClone(home)
    colony.id = 'legacy-colony'
    colony.name = `Colony ${i}`
    colony.position.position = i
    colony.resources.metal = i * 1000
    state.player.planets.push(colony)
  }
  const existing = structuredClone(home)
  existing.id = 'legacy-colony_'
  existing.position.position = 6
  state.player.planets.push(existing)
  const colonyMoon = planets.createMoon(state.player.planets[3], state.player.planets[3].position, 'player')
  state.player.planets.push(colonyMoon)
  storage.setItem('ogame-vue-ts', JSON.stringify(state))
  const random = Math.random
  Math.random = () => 0
  try {
    migrateGameData()
  } finally {
    Math.random = random
  }
  const restored = decryptData(storage.getItem('ogame-vue-ts'))
  assert.equal(new Set(restored.player.planets.map(p => p.id)).size, restored.player.planets.length)
  assert.deepEqual(
    restored.player.planets.slice(1, 5).map(p => p.resources.metal),
    [2000, 3000, 4000, 5000]
  )
  assert.equal(restored.player.planets.at(-1).parentPlanetId, restored.player.planets[3].id)
  const saved = storage.getItem('ogame-vue-ts')
  migrateGameData()
  assert.equal(storage.getItem('ogame-vue-ts'), saved)
})

test('new IDs remain unique when the phone clock and random source repeat', () => {
  const now = Date.now
  const random = Math.random
  Date.now = () => 1790000000000
  Math.random = () => 0
  try {
    assert.equal(new Set(Array.from({ length: 1000 }, () => generateId('planet'))).size, 1000)
  } finally {
    Date.now = now
    Math.random = random
  }
})

const clockState = base => {
  const state = makeState()
  state.gameTime = base
  state.player.planets[0].lastUpdate = base
  state.player.planets[0].buildQueue = [
    {
      id: 'build',
      type: 'building',
      itemType: 'metalMine',
      targetLevel: 1,
      startTime: base - 1000,
      endTime: base + 60000
    }
  ]
  state.player.researchQueue = [
    {
      id: 'research',
      type: 'technology',
      itemType: 'energyTechnology',
      targetLevel: 1,
      startTime: base - 1000,
      endTime: base + 60000
    }
  ]
  state.player.fleetMissions = [
    {
      id: 'flight',
      playerId: 'player',
      originPlanetId: 'planet1',
      targetPosition: { galaxy: 1, system: 2, position: 3 },
      missionType: MissionType.Transport,
      fleet: {},
      cargo: { metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 },
      departureTime: base - 1000,
      arrivalTime: base + 60000,
      status: 'outbound'
    }
  ]
  state.player.missionReports = [{ id: 'history', timestamp: base - 90000 }]
  return state
}

for (const delta of [86400000 * 365, -86400000 * 365]) {
  test(`running clock ${delta > 0 ? 'forward' : 'backward'} jump preserves remaining construction/flight time`, () => {
    const base = 1790000000000
    const state = clockState(base)
    const clock = createGameClock()
    clock.read(state, [], {}, base, 1000)
    const now = clock.read(state, [], {}, base + delta + 1000, 2000)
    assert.equal(state.player.planets[0].buildQueue[0].endTime - now, 59000)
    assert.equal(state.player.researchQueue[0].endTime - now, 59000)
    assert.equal(state.player.fleetMissions[0].arrivalTime - now, 59000)
    assert.equal(now - state.player.planets[0].lastUpdate, 1000)
    assert.equal(state.player.missionReports[0].timestamp, base - 90000)
    assert.doesNotThrow(() => game.processGameUpdate(state.player, now))
    assert.doesNotThrow(() => encryptData(state))
    clock.dispose()
  })
}

test('restart after clock rollback rebases active timers once and never rewrites history', () => {
  const now = 1790000000000
  const base = now + 86400000
  const state = clockState(base)
  assert.equal(repairSavedGameClock(state, [], {}, now), true)
  assert.equal(state.player.planets[0].buildQueue[0].endTime - now, 60000)
  assert.equal(state.player.fleetMissions[0].arrivalTime - now, 60000)
  assert.equal(state.player.planets[0].lastUpdate, now)
  assert.equal(state.player.missionReports[0].timestamp, base - 90000)
  const snapshot = structuredClone(state)
  assert.equal(repairSavedGameClock(state, [], {}, now), false)
  assert.deepEqual(state, snapshot)
})

test('clock rebases NPC cooldowns, pending invitations and debris expiry with active missions', () => {
  const base = 1790000000000
  const delta = 86400000
  const state = clockState(base)
  state.player.jointAttackInvites = [
    {
      id: 'invite',
      timestamp: base - 1000,
      status: 'pending',
      expiresAt: base + 60000
    }
  ]
  const npc = {
    id: 'npc',
    planets: [],
    fleetMissions: [],
    lastSpyTime: base - 1000,
    lastGrowthCheck: base - 1000,
    lastAidTime: base - 1000,
    attackedBy: { player: { count: 1, lastAttackTime: base - 1000 } }
  }
  const growthClocks = { npc: base - 1000 }
  const debrisFields = {
    field: { id: 'debris', createdAt: base - 1000, expiresAt: base + 60000 }
  }
  const clock = createGameClock(() => ({ growthClocks, debrisFields }))
  clock.read(state, [npc], {}, base, 1000)
  clock.read(state, [npc], {}, base + delta + 1000, 2000)
  assert.equal(state.player.jointAttackInvites[0].expiresAt, base + delta + 60000)
  assert.equal(state.player.jointAttackInvites[0].timestamp, base - 1000)
  assert.equal(npc.lastGrowthCheck, base + delta - 1000)
  assert.equal(npc.lastAidTime, base + delta - 1000)
  assert.equal(npc.attackedBy.player.lastAttackTime, base + delta - 1000)
  assert.equal(growthClocks.npc, base + delta - 1000)
  assert.equal(debrisFields.field.expiresAt, base + delta + 60000)
  assert.equal(debrisFields.field.createdAt, base - 1000)
  clock.dispose()
})

test('legitimate offline progress is retained without a short time cap', () => {
  const now = 1790000000000
  const elapsed = 7 * 86400000
  const state = clockState(now - elapsed)
  state.player.planets[0].buildings.metalMine = 1
  state.player.planets[0].buildQueue[0].itemType = 'solarPlant'
  const clock = createGameClock()
  clock.read(state, [], {}, now, 1)
  assert.equal(state.player.planets[0].lastUpdate, now - elapsed)
  assert.equal(state.player.planets[0].buildQueue[0].endTime, now - elapsed + 60000)
  const before = state.player.planets[0].resources.metal
  game.processGameUpdate(state.player, now)
  assert.ok(state.player.planets[0].resources.metal > before)
  assert.equal(state.player.planets[0].buildings.solarPlant, 1)
  clock.dispose()
})

test('invalid/future planet clocks recover without granting epoch-sized production', () => {
  const now = Date.now()
  const state = makeState()
  state.player.planets[0].lastUpdate = null
  state.gameTime = now + 86400000
  storage.setItem('ogame-vue-ts', JSON.stringify(state))
  migrateGameData()
  const restored = decryptData(storage.getItem('ogame-vue-ts'))
  assert.ok(Math.abs(restored.player.planets[0].lastUpdate - Date.now()) < 1000)
  assert.doesNotThrow(() => game.processGameUpdate(restored.player, Date.now()))
  assert.ok(restored.player.planets[0].resources.metal < 501)
  const clock = createGameClock()
  const result = clock.read(restored, [], {}, NaN, 1)
  assert.ok(Number.isFinite(result))
  assert.doesNotThrow(() => encryptData(restored))
  clock.dispose()
})

test('two real simultaneous colonization arrivals create independent colonies and coordinate objects', () => {
  const state = makeState()
  state.player.technologies[TechnologyType.Astrophysics] = 10
  const random = Math.random
  const now = Date.now
  Date.now = () => 1790000000000
  Math.random = () => 0
  try {
    for (let position = 2; position <= 3; position++) {
      const target = { galaxy: 1, system: 1, position }
      const mission = {
        id: `colonize${position}`,
        playerId: 'player',
        originPlanetId: 'planet1',
        targetPosition: target,
        missionType: MissionType.Colonize,
        fleet: { [ShipType.ColonyShip]: 1 },
        cargo: {
          metal: position * 100,
          crystal: 0,
          deuterium: 0,
          darkMatter: 0,
          energy: 0
        },
        departureTime: 1,
        arrivalTime: 2,
        status: 'outbound'
      }
      const result = fleetLogic.processColonizeArrival(mission, undefined, state.player, 'Colony', 0)
      assert.equal(result.success, true)
      assert.notEqual(result.planet.position, target)
      state.player.planets.push(result.planet)
    }
  } finally {
    Math.random = random
    Date.now = now
  }
  assert.equal(new Set(state.player.planets.map(p => p.id)).size, 3)
  const secondBalance = state.player.planets[2].resources.metal
  state.player.planets[1].resources.metal = 1
  assert.equal(state.player.planets[2].resources.metal, secondBalance)
})
