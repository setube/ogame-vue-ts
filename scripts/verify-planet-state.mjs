import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const savedStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const storedValues = new Map()
const storage = {
  get length() { return storedValues.size },
  getItem: key => storedValues.get(String(key)) ?? null,
  setItem: (key, value) => storedValues.set(String(key), String(value)),
  removeItem: key => storedValues.delete(String(key)),
  clear: () => storedValues.clear(),
  key: index => [...storedValues.keys()][index] ?? null
}
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })

const root = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } }
})
after(async () => {
  await server.close()
  if (savedStorageDescriptor) Object.defineProperty(globalThis, 'localStorage', savedStorageDescriptor)
  else delete globalThis.localStorage
})
beforeEach(() => storage.clear())

const planetLogic = await server.ssrLoadModule('/src/logic/planetLogic.ts')
const gameLogic = await server.ssrLoadModule('/src/logic/gameLogic.ts')
const fleetLogic = await server.ssrLoadModule('/src/logic/fleetLogic.ts')
const { migrateGameData } = await server.ssrLoadModule('/src/utils/migration.ts')
const { encryptData, decryptData } = await server.ssrLoadModule('/src/utils/crypto.ts')

const emptyCargo = () => ({ metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0 })
const homePlanet = () => ({ ...planetLogic.createInitialPlanet('player', 'Home'), id: 'home' })
const playerWith = planets => ({ ...gameLogic.initializePlayer('player', 'Player'), planets })

for (const [format, serialize] of [['encrypted', encryptData], ['plain JSON', JSON.stringify]]) {
  test(`#45 ${format} persisted saves repair moon ownership and invalid selection before hydration`, () => {
    const home = homePlanet()
    const parent = planetLogic.createNPCPlanet(0, { galaxy: 1, system: 3, position: 7 })
    const foreignMoon = planetLogic.createMoon(parent, parent.position, parent.ownerId)
    const orphanMoon = {
      ...structuredClone(foreignMoon),
      id: 'orphan',
      parentPlanetId: 'destroyed-parent',
      position: { galaxy: 1, system: 4, position: 7 }
    }
    const state = { player: playerWith([home, foreignMoon, orphanMoon]), currentPlanetId: orphanMoon.parentPlanetId }
    storage.setItem('ogame-vue-ts', serialize(state))
    storage.setItem('ogame-vue-ts-npcs', serialize({ npcs: [{ id: parent.ownerId, planets: [parent] }] }))
    storage.setItem('ogame-vue-ts-universe', serialize({ planets: { '1:3:7': parent }, debrisFields: {} }))

    migrateGameData()

    const game = decryptData(storage.getItem('ogame-vue-ts'))
    const npcs = decryptData(storage.getItem('ogame-vue-ts-npcs'))
    const universe = decryptData(storage.getItem('ogame-vue-ts-universe'))
    assert.deepEqual(game.player.planets.map(planet => planet.id), [home.id])
    assert.equal(game.currentPlanetId, home.id)
    assert.deepEqual(npcs.npcs[0].planets.map(planet => planet.id), [parent.id, foreignMoon.id])
    assert.equal(universe.planets['1:3:7'].id, parent.id)
    assert.equal(universe.planets['1:3:7:moon'].id, foreignMoon.id)
    assert.equal(Object.values(universe.planets).some(planet => planet.id === orphanMoon.id), false)

    // A second startup must not duplicate moons or modify already repaired storage.
    const repairedStorage = new Map(storedValues)
    migrateGameData()
    assert.deepEqual(storedValues, repairedStorage)
  })
}

for (const targetIsMoon of [true, false]) {
  test(`#45 real fleet updater destroys ${targetIsMoon ? 'only the targeted moon' : 'the planet and its moon'}`, async () => {
    const home = homePlanet()
    const player = playerWith([home])
    const parent = planetLogic.createNPCPlanet(0, { galaxy: 1, system: 3, position: 7 })
    parent.fleet = {}
    parent.defense = {}
    const moon = planetLogic.createMoon(parent, parent.position, parent.ownerId)
    moon.fleet = {}
    moon.defense = {}
    moon.diameter = 1000
    const planets = new Map([['1:3:7', parent], ['1:3:7:moon', moon]])
    const now = Date.now()
    const mission = fleetLogic.createFleetMission(
      player.id, home.id, parent.position, 'destroy', { deathstar: 10000 }, emptyCargo(), 100
    )
    mission.targetIsMoon = targetIsMoon
    mission.arrivalTime = now - 1
    mission.returnTime = now + 100000

    // Empty defenders avoid worker simulation; zero consistently succeeds at destruction.
    const originalRandom = Math.random
    let result
    try {
      Math.random = () => 0
      result = await fleetLogic.updateFleetMissions([mission], planets, new Map(), player, null, now)
    } finally {
      Math.random = originalRandom
    }

    assert.equal(mission.status, 'returning')
    assert.equal(planets.has('1:3:7:moon'), false)
    assert.equal(planets.has('1:3:7'), targetIsMoon)
    assert.deepEqual(new Set(result.destroyedPlanetIds), new Set(targetIsMoon ? [moon.id] : [parent.id, moon.id]))
    assert.equal(result.newMoons.length, 0)
    if (targetIsMoon) assert.equal(planets.get('1:3:7').id, parent.id)
  })
}
