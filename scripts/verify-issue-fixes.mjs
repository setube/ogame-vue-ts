import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Run the actual TypeScript logic through the app's existing Vite dependency.
const root = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } }
})
after(async () => { await server.close() })

const planetLogic = await server.ssrLoadModule('/src/logic/planetLogic.ts')
const buildingLogic = await server.ssrLoadModule('/src/logic/buildingLogic.ts')
const buildingValidation = await server.ssrLoadModule('/src/logic/buildingValidation.ts')
const resourceLogic = await server.ssrLoadModule('/src/logic/resourceLogic.ts')
const planetState = await server.ssrLoadModule('/src/logic/planetStateLogic.ts')
const { BUILDING_TIME_CONFIG } = await server.ssrLoadModule('/src/config/gameConfig.ts')
const { formatNumber } = await server.ssrLoadModule('/src/utils/format.ts')

const planet = (id = 'home', ownerId = 'player') => ({ ...planetLogic.createInitialPlanet(ownerId), id })
const player = planets => ({ id: 'player', planets, technologies: {}, officers: {} })
const cargo = (metal, crystal = 0, deuterium = 0, darkMatter = 0) => ({ metal, crystal, deuterium, darkMatter, energy: 0 })
const bonuses = { resourceProductionBonus: 0, darkMatterProductionBonus: 0, energyProductionBonus: 0, storageCapacityBonus: 0 }

test('#46 high-level construction is bounded and factories/officers still accelerate it', () => {
  const cap = BUILDING_TIME_CONFIG.maxBaseSeconds
  assert.equal(cap, 3 * 86400)
  assert.equal(buildingLogic.calculateBuildingTime('lunarBase', 30), cap)
  assert.equal(buildingLogic.calculateBuildingTime('lunarBase', 30, 20, 5, 2), Math.floor(cap / 10 * 0.8))
  assert.equal(buildingLogic.calculateBuildingTime('lunarBase', 2), 90)
  assert.ok(buildingLogic.calculateBuildingTime('lunarBase', 1, 100, 100) >= 1)
})

test('#46 old multi-year queues keep elapsed time and never extend', () => {
  const p = planet()
  const start = Date.now() - 86400 * 1000
  p.buildQueue = [
    { id: 'old', type: 'building', itemType: 'lunarBase', targetLevel: 30, startTime: start, endTime: start + 365 * 86400 * 1000 },
    { id: 'short', type: 'building', itemType: 'metalMine', targetLevel: 2, startTime: start, endTime: start + 1000 },
    { id: 'demolish', type: 'demolish', itemType: 'lunarBase', targetLevel: 29, startTime: start, endTime: start + 365 * 86400 * 1000 }
  ]
  buildingLogic.rebalanceLongBuildingQueues(p)
  assert.equal(p.buildQueue[0].startTime, start)
  assert.equal(p.buildQueue[0].endTime, start + 3 * 86400 * 1000)
  assert.equal(p.buildQueue[1].endTime, start + 1000)
  assert.equal(p.buildQueue[2].endTime, start + 1.5 * 86400 * 1000)
})

test('#46 moon receives over 10K resources and retains them through ticks and save round-trip', () => {
  const home = planet()
  const moon = planetLogic.createMoon(home, home.position, 'player')
  const incoming = cargo(20000, 20000, 10000, 1500)
  const result = resourceLogic.addResourcesSafely(moon, incoming, 0)
  assert.deepEqual(result.added, incoming)
  assert.deepEqual(result.overflow, cargo(0))
  resourceLogic.updatePlanetResources(moon, moon.lastUpdate + 3600000, bonuses)
  assert.deepEqual(moon.resources, incoming)
  assert.deepEqual(JSON.parse(JSON.stringify(moon)).resources, incoming)
  assert.equal(formatNumber(resourceLogic.calculateResourceCapacity(moon, 0).metal), '∞')
})

test('#46 moon-base level two can actually be queued after transport', () => {
  const home = planet()
  const moon = planetLogic.createMoon(home, home.position, 'player')
  moon.buildings.lunarBase = 1
  moon.maxSpace = planetLogic.calculateMoonMaxSpace(moon)
  resourceLogic.addResourcesSafely(moon, cargo(16000, 16000, 8000), 0)
  assert.equal(buildingValidation.validateBuildingUpgrade(moon, 'lunarBase', {}, {}).valid, true)
  const queued = buildingValidation.executeBuildingUpgrade(moon, 'lunarBase', {})
  assert.equal(queued.targetLevel, 2)
  assert.equal(queued.endTime - queued.startTime, 90000)
  assert.deepEqual(moon.resources, cargo(0))
})

test('#46 moon power totals and detail breakdown agree; planet limits remain enforced', () => {
  const p = planet()
  p.buildings.roboticsFactory = 8
  p.buildings.shipyard = 5
  assert.ok(resourceLogic.calculateEnergyConsumption(p) > 0)
  const moon = planetLogic.createMoon(p, p.position, 'player')
  moon.buildings.roboticsFactory = 8
  moon.buildings.shipyard = 5
  moon.buildings.sensorPhalanx = 5
  moon.buildings.jumpGate = 2
  assert.equal(resourceLogic.calculateEnergyConsumption(moon), 0)
  const breakdown = resourceLogic.calculateConsumptionBreakdown(moon)
  assert.equal(breakdown.total, 0)
  assert.ok(Object.entries(breakdown).every(([key, value]) => key === 'total' || value.consumption === 0))
  p.resources = cargo(0)
  const delivered = resourceLogic.addResourcesSafely(p, cargo(20000), 0)
  assert.equal(p.resources.metal, 10000)
  assert.equal(delivered.overflow.metal, 10000)
})

test('#45 invalid or orphan-moon selection recovers to an owned planet', () => {
  const home = planet()
  const foreign = planet('npc-world', 'npc')
  const orphan = planetLogic.createMoon(foreign, foreign.position, 'npc')
  const p = player([home, orphan])
  assert.equal(planetState.getCurrentPlanet(p, 'deleted-parent').id, home.id)
  assert.equal(planetState.getCurrentPlanet(p, orphan.id).id, home.id)
  assert.equal(planetState.getParentPlanet(orphan, p.planets), undefined)
})

test('#45 new moons keep their parent ownership and never overwrite the planet map entry', () => {
  const home = planet()
  const foreign = planet('npc-world', 'npc')
  foreign.position = { galaxy: 1, system: 3, position: 7 }
  const p = player([home])
  const npcs = [{ id: 'npc', planets: [foreign] }]
  const universe = { '1:3:7': foreign }
  const moon = planetLogic.createMoon(foreign, foreign.position, 'npc')
  assert.equal(planetState.addGeneratedMoon(moon, p, npcs, universe), true)
  assert.deepEqual(p.planets.map(item => item.id), [home.id])
  assert.equal(npcs[0].planets.find(item => item.id === moon.id), moon)
  assert.equal(universe['1:3:7'], foreign)
  assert.equal(universe['1:3:7:moon'], moon)
  assert.equal(planetState.addGeneratedMoon({ ...moon, ownerId: p.id }, p, npcs, universe), false)
  assert.equal(planetState.addGeneratedMoon({ ...moon, parentPlanetId: 'destroyed' }, p, npcs, universe), false)
  const ownedMoon = planetLogic.createMoon(home, home.position, p.id)
  assert.equal(planetState.addGeneratedMoon(ownedMoon, p, npcs, universe), true)
  assert.equal(planetState.getCurrentPlanet(p, ownedMoon.id), ownedMoon)
})

test('#45 colonization resolves planets separately from moons at the same coordinates', () => {
  const parent = planet('npc-world', 'npc')
  const moon = planetLogic.createMoon(parent, parent.position, 'npc')
  const mission = { targetPosition: parent.position, targetPlanetId: moon.id, missionType: 'colonize', targetIsMoon: true }
  assert.equal(planetState.findMissionTargetPlanet(mission, [moon]), undefined)
  assert.equal(planetState.findMissionTargetPlanet(mission, [moon, parent]).id, parent.id)
  assert.equal(planetState.findMissionTargetPlanet({ ...mission, missionType: 'attack' }, [moon, parent]).id, moon.id)
})

test('#45 existing saves move foreign moons to their owner and remove destroyed-parent moons', () => {
  const home = planet()
  const foreign = planet('npc-world', 'npc')
  foreign.position = { galaxy: 1, system: 3, position: 7 }
  const moon = planetLogic.createMoon(foreign, foreign.position, 'npc')
  const orphan = { ...moon, id: 'orphan', parentPlanetId: 'destroyed', position: { galaxy: 1, system: 4, position: 8 } }
  const state = { player: player([home, moon, orphan]), currentPlanetId: orphan.parentPlanetId }
  const npcs = [{ id: 'npc', planets: [foreign] }]
  const universe = { '1:3:7': foreign }
  const result = planetState.repairPlayerPlanetState(state, npcs, universe)
  assert.equal(result.gameChanged, true)
  assert.deepEqual(state.player.planets.map(p => p.id), [home.id])
  assert.equal(npcs[0].planets.some(p => p.id === moon.id), true)
  assert.equal(universe['1:3:7:moon'].id, moon.id)
  assert.equal(state.currentPlanetId, home.id)
  assert.deepEqual(planetState.repairPlayerPlanetState(state, npcs, universe), { gameChanged: false, npcsChanged: false, universeChanged: false })
})
