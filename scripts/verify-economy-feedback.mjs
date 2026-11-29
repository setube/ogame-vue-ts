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
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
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
const buildingLogic = await server.ssrLoadModule('/src/logic/buildingLogic.ts')
const buildingValidation = await server.ssrLoadModule('/src/logic/buildingValidation.ts')
const researchLogic = await server.ssrLoadModule('/src/logic/researchLogic.ts')
const researchValidation = await server.ssrLoadModule('/src/logic/researchValidation.ts')
const waitingLogic = await server.ssrLoadModule('/src/logic/waitingQueueLogic.ts')
const resourceLogic = await server.ssrLoadModule('/src/logic/resourceLogic.ts')
const oreLogic = await server.ssrLoadModule('/src/logic/oreDepositLogic.ts')
const fleetStorageLogic = await server.ssrLoadModule('/src/logic/fleetStorageLogic.ts')
const shipLogic = await server.ssrLoadModule('/src/logic/shipLogic.ts')
const shipValidation = await server.ssrLoadModule('/src/logic/shipValidation.ts')
const officerLogic = await server.ssrLoadModule('/src/logic/officerLogic.ts')

const resources = (metal = 0, crystal = 0, deuterium = 0, darkMatter = 0) => ({ metal, crystal, deuterium, darkMatter, energy: 0 })
const bonuses = { resourceProductionBonus: 0, darkMatterProductionBonus: 0, energyProductionBonus: 0, storageCapacityBonus: 0 }
const planet = (id = 'home') => ({ ...planetLogic.createInitialPlanet('player', id), id, maxSpace: 5000 })
const playerWith = planets => ({ ...gameLogic.initializePlayer('player', 'Player'), planets })
const funded = p => {
  Object.assign(p.buildings, { metalStorage: 25, crystalStorage: 25, deuteriumTank: 25, darkMatterTank: 25 })
  p.resources = resources(1e10, 1e10, 1e10, 1e9)
  return p
}
const darkMatterPlayer = () => {
  const p = funded(planet())
  Object.assign(p.buildings, { researchLab: 12, roboticsFactory: 10, naniteFactory: 2 })
  const player = playerWith([p])
  Object.assign(player.technologies, { darkMatterTechnology: 2, hyperspaceTechnology: 10, energyTechnology: 12 })
  return player
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) <= Math.max(1, Math.abs(expected)) * 1e-10, actual + ' != ' + expected)

test('research waiting respects higher-level requirements and never charges a blocked dark matter upgrade', () => {
  const player = darkMatterPlayer()
  const p = player.planets[0]
  p.buildings.roboticsFactory = 9
  const item = waitingLogic.createResearchWaitingItem('darkMatterTechnology', 3, p.id)
  waitingLogic.addToResearchWaitingQueue(player, item)
  const before = { ...p.resources }
  assert.equal(researchValidation.validateTechnologyResearch(p, 'darkMatterTechnology', player.technologies, []).reason, 'errors.requirementsNotMet')
  assert.equal(waitingLogic.processAllWaitingQueues(player, Date.now()).executed.length, 0)
  assert.deepEqual(p.resources, before)
  assert.equal(player.waitingResearchQueue.length, 1)
  p.buildings.roboticsFactory = 10
  assert.equal(waitingLogic.processAllWaitingQueues(player, Date.now()).executed.length, 1)
  const cost = researchLogic.calculateTechnologyCost('darkMatterTechnology', 3)
  for (const key of ['metal', 'crystal', 'deuterium', 'darkMatter']) assert.equal(p.resources[key], before[key] - cost[key])
  assert.equal(player.researchQueue[0].targetLevel, 3)
  const queued = player.researchQueue[0]
  gameLogic.processGameUpdate(player, queued.endTime + 1)
  assert.equal(player.technologies.darkMatterTechnology, 3)
  assert.equal(player.researchQueue.length, 0)
})

test('a research wait with a missing predecessor stays pending without purchasing the wrong level', () => {
  const player = darkMatterPlayer()
  const p = player.planets[0]
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', 4, p.id))
  const before = { ...p.resources }
  assert.equal(waitingLogic.processAllWaitingQueues(player, Date.now()).executed.length, 0)
  assert.deepEqual(p.resources, before)
  assert.equal(player.waitingResearchQueue[0].targetLevel, 4)
  player.technologies.darkMatterTechnology = 3
  assert.equal(waitingLogic.processAllWaitingQueues(player, Date.now()).executed.length, 1)
  assert.equal(player.researchQueue[0].targetLevel, 4)
})

test('consecutive dark matter waits complete exactly once through the real game update loop', () => {
  const player = darkMatterPlayer()
  const p = player.planets[0]
  for (const level of [3, 4, 5]) waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', level, p.id))
  waitingLogic.processAllWaitingQueues(player, Date.now())
  assert.equal(player.researchQueue.length, 1)
  for (const level of [3, 4, 5]) {
    assert.equal(player.researchQueue[0].targetLevel, level)
    gameLogic.processGameUpdate(player, player.researchQueue[0].endTime + 1)
    assert.equal(player.technologies.darkMatterTechnology, level)
  }
  assert.equal(player.waitingResearchQueue.length, 0)
  assert.equal(player.researchQueue.length, 0)
})

test('reordered and duplicate dark matter waits retain exact target pricing without a second charge', () => {
  const player = darkMatterPlayer()
  const p = player.planets[0]
  const before = { ...p.resources }
  for (const level of [5, 4, 3, 3]) waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', level, p.id))
  const totalCost = resources()
  for (const level of [3, 4, 5]) {
    waitingLogic.processAllWaitingQueues(player, Date.now())
    const queue = player.researchQueue[0]
    assert.equal(queue.targetLevel, level)
    const cost = researchLogic.calculateTechnologyCost('darkMatterTechnology', level)
    for (const key of ['metal', 'crystal', 'deuterium', 'darkMatter']) totalCost[key] += cost[key]
    const afterCharge = { ...p.resources }
    waitingLogic.processAllWaitingQueues(player, Date.now())
    assert.deepEqual(p.resources, afterCharge)
    player.researchQueue = researchLogic.completeResearchQueue(player.researchQueue, player.technologies, queue.endTime)
  }
  waitingLogic.processAllWaitingQueues(player, Date.now())
  assert.equal(player.waitingResearchQueue.length, 0)
  assert.equal(player.technologies.darkMatterTechnology, 5)
  for (const key of ['metal', 'crystal', 'deuterium', 'darkMatter']) assert.equal(p.resources[key], before[key] - totalCost[key])
})

test('malformed waiting targets and production levels stay blocked without throwing or charging', () => {
  for (const invalid of [NaN, Infinity, -1, 0.5, '3']) {
    const player = darkMatterPlayer()
    const p = player.planets[0]
    const before = { ...p.resources }
    const researchWait = waitingLogic.createResearchWaitingItem('darkMatterTechnology', invalid, p.id)
    const buildingWait = waitingLogic.createBuildingWaitingItem('metalMine', invalid, p.id)
    waitingLogic.addToResearchWaitingQueue(player, researchWait)
    waitingLogic.addToBuildWaitingQueue(p, buildingWait)
    assert.doesNotThrow(() => waitingLogic.processAllWaitingQueues(player, Date.now()))
    assert.deepEqual(p.resources, before)
    assert.equal(player.researchQueue.length, 0)
    assert.equal(p.buildQueue.length, 0)
  }
  const player = darkMatterPlayer()
  const p = player.planets[0]
  const before = { ...p.resources }
  player.technologies.darkMatterTechnology = 2.5
  p.buildings.metalMine = 1.5
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', 3.5, p.id))
  waitingLogic.addToBuildWaitingQueue(p, waitingLogic.createBuildingWaitingItem('metalMine', 2.5, p.id))
  assert.doesNotThrow(() => waitingLogic.processAllWaitingQueues(player, Date.now()))
  assert.deepEqual(p.resources, before)
})

test('new research waits charge their selected colony and use the intergalactic lab network', () => {
  const home = funded(planet())
  home.buildings.researchLab = 1
  const colony = funded(planet('colony'))
  colony.buildings.researchLab = 12
  const player = playerWith([home, colony])
  player.technologies.intergalacticResearchNetwork = 1
  const beforeHome = { ...home.resources }
  const beforeColony = { ...colony.resources }
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('energyTechnology', 1, colony.id))
  waitingLogic.processAllWaitingQueues(player, Date.now())
  assert.deepEqual(home.resources, beforeHome)
  const cost = researchLogic.calculateTechnologyCost('energyTechnology', 1)
  assert.equal(colony.resources.crystal, beforeColony.crystal - cost.crystal)
  const queued = player.researchQueue[0]
  const expected = researchLogic.calculateTechnologyTime('energyTechnology', 0, 0, 13, 0)
  assert.equal(queued.endTime - queued.startTime, expected * 1000)
})

test('legacy research waits can find a qualified funded laboratory without charging an unsuitable first planet', () => {
  const player = darkMatterPlayer()
  const colony = player.planets[0]
  colony.id = 'qualified'
  const first = planet('first')
  first.buildings.researchLab = 1
  player.planets.unshift(first)
  const before = { ...first.resources }
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', 3))
  assert.equal(waitingLogic.processAllWaitingQueues(player, Date.now()).executed.length, 1)
  assert.deepEqual(first.resources, before)
  assert.equal(player.researchQueue[0].targetLevel, 3)
})

test('destroyed source, stale and max-level research waits cannot deduct resources', () => {
  const player = darkMatterPlayer()
  const p = player.planets[0]
  const before = { ...p.resources }
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', 3, 'destroyed'))
  waitingLogic.addToResearchWaitingQueue(player, waitingLogic.createResearchWaitingItem('darkMatterTechnology', 2, p.id))
  player.technologies.planetDestructionTech = 10
  const overMax = waitingLogic.createResearchWaitingItem('planetDestructionTech', 11, p.id)
  assert.equal(waitingLogic.canAddToResearchWaitingQueue(player, overMax).canAdd, false)
  assert.equal(researchValidation.validateTechnologyResearch(p, 'planetDestructionTech', player.technologies, []).reason, 'researchView.maxLevelReached')
  waitingLogic.addToResearchWaitingQueue(player, overMax)
  waitingLogic.processAllWaitingQueues(player, Date.now())
  assert.deepEqual(p.resources, before)
  assert.deepEqual(player.waitingResearchQueue.map(item => item.targetLevel), [3, 11])
  assert.throws(() => researchValidation.executeTechnologyResearch(p, 'darkMatterTechnology', 1, {}, player.technologies))
  assert.deepEqual(p.resources, before)
})

test('building requirement rows expose all later-level gates and agree with executable validation', () => {
  const p = funded(planet())
  Object.assign(p.buildings, { darkMatterTank: 11, darkMatterCollector: 14, roboticsFactory: 6 })
  const tech = { darkMatterTechnology: 3 }
  const rows = buildingLogic.getBuildingUpgradeRequirements(p, 'darkMatterTank', tech)
  assert.deepEqual(rows.find(row => row.itemType === 'darkMatterCollector'), { type: 'building', itemType: 'darkMatterCollector', requiredLevel: 15, currentLevel: 14, met: false })
  assert.equal(rows.find(row => row.itemType === 'roboticsFactory').met, true)
  assert.equal(buildingValidation.validateBuildingUpgrade(p, 'darkMatterTank', tech, {}).reason, 'errors.requirementsNotMet')
  p.resources = resources()
  assert.equal(buildingValidation.validateBuildingUpgrade(p, 'darkMatterTank', tech, {}).reason, 'errors.requirementsNotMet')
  p.buildings.darkMatterCollector = 15
  assert.equal(buildingLogic.getBuildingUpgradeRequirements(p, 'darkMatterTank', tech).every(row => row.met), true)
})

test('tank 11 through 14 upgrades unlock enough dark matter storage for Deathstar technology 7 without changing its gates', () => {
  const p = funded(planet())
  Object.assign(p.buildings, { darkMatterTank: 11, darkMatterCollector: 15, roboticsFactory: 10, researchLab: 14, naniteFactory: 8, shipyard: 14, planetDestroyerFactory: 3 })
  const player = playerWith([p])
  Object.assign(player.technologies, { darkMatterTechnology: 5, hyperspaceTechnology: 12, hyperspaceDrive: 10, plasmaTechnology: 10, planetDestructionTech: 4 })
  assert.equal(resourceLogic.calculateResourceCapacity(p, 0).darkMatter, 2048000)
  for (const tankLevel of [12, 13, 14]) {
    p.resources = { ...resourceLogic.calculateResourceCapacity(p, 0), energy: 0 }
    assert.equal(buildingValidation.validateBuildingUpgrade(p, 'darkMatterTank', player.technologies, {}).valid, true)
    const building = buildingValidation.executeBuildingUpgrade(p, 'darkMatterTank', {})
    p.buildQueue.push(building)
    buildingLogic.completeBuildQueue(p, building.endTime)
    assert.equal(p.buildings.darkMatterTank, tankLevel)
    p.resources = { ...resourceLogic.calculateResourceCapacity(p, 0), energy: 0 }
    const targetTech = tankLevel - 7
    const cost = researchLogic.calculateTechnologyCost('planetDestructionTech', targetTech)
    assert.ok(p.resources.darkMatter >= cost.darkMatter)
    assert.equal(researchValidation.validateTechnologyResearch(p, 'planetDestructionTech', player.technologies, []).valid, true)
    const { queueItem } = researchValidation.executeTechnologyResearch(p, 'planetDestructionTech', targetTech - 1, {}, player.technologies)
    researchLogic.completeResearchQueue([queueItem], player.technologies, queueItem.endTime)
    assert.equal(player.technologies.planetDestructionTech, targetTech)
  }
  assert.equal(resourceLogic.calculateResourceCapacity(p, 0).darkMatter, 16384000)
  assert.equal(shipValidation.validateShipBuild(p, 'deathstar', 1, player.technologies).valid, true)
})

test('zero-space moon base remains upgradeable on an old overfull moon and normal construction stays blocked', () => {
  const home = planet()
  const moon = planetLogic.createMoon(home, home.position, 'player')
  moon.maxSpace = 1
  moon.buildings.roboticsFactory = 1
  moon.resources = resources(20000, 20000, 10000)
  assert.ok(buildingLogic.calculateUsedSpace(moon) > moon.maxSpace)
  assert.equal(buildingValidation.validateBuildingUpgrade(moon, 'lunarBase', {}, {}).valid, true)
  assert.equal(buildingValidation.validateBuildingUpgrade(moon, 'roboticsFactory', {}, {}).reason, 'errors.insufficientSpace')
  const item = buildingValidation.executeBuildingUpgrade(moon, 'lunarBase', {})
  moon.buildQueue.push(item)
  buildingLogic.completeBuildQueue(moon, item.endTime)
  assert.equal(moon.buildings.lunarBase, 1)
  for (const type of ['metal', 'crystal', 'deuterium', 'darkMatter']) assert.equal(resourceLogic.calculateResourceCapacity(moon, 0)[type], Infinity)
})

test('capped buildings cannot enter a paid or waiting upgrade above their configured limit', () => {
  const p = funded(planet())
  p.buildings.naniteFactory = 10
  assert.equal(buildingValidation.validateBuildingUpgrade(p, 'naniteFactory', {}, {}).reason, 'buildingsView.maxLevelReached')
  assert.equal(waitingLogic.canAddToBuildWaitingQueue(p, waitingLogic.createBuildingWaitingItem('naniteFactory', 11, p.id), {}).canAdd, false)
})

test('fleet storage keeps its initial balance, grows monotonically and supports an 800k fleet in the low twenties', () => {
  const p = planet()
  const tech = {}
  assert.equal(fleetStorageLogic.calculateMaxFleetStorage(p, tech), 1000)
  assert.equal(fleetStorageLogic.calculateBuildingFleetStorageBonus('shipyard', 1), 1000)
  assert.equal(fleetStorageLogic.calculateBuildingFleetStorageBonus('hangar', 1), 1500)
  let previous = 1000
  for (let level = 1; level <= 30; level++) {
    Object.assign(p.buildings, { shipyard: level, hangar: level })
    tech.computerTechnology = level
    const actual = fleetStorageLogic.calculateMaxFleetStorage(p, tech)
    assert.ok(actual > previous)
    assert.ok(actual >= 1000 + 3000 * level)
    if (level === 10) assert.equal(actual, 70897)
    if (level === 20) assert.equal(actual, 477720)
    if (level === 23) assert.equal(actual, 828092)
    previous = actual
  }
})

test('maximum ship count reserves official construction population and agrees with build validation', () => {
  const p = planet()
  p.fleet.lightFighter = 10
  p.buildQueue = [{ type: 'ship', itemType: 'largeCargo', quantity: 40 }]
  assert.equal(fleetStorageLogic.getMaxBuildableShips(p, 'lightFighter', {}), 30)
  assert.equal(fleetStorageLogic.hasEnoughFleetStorage(p, 'lightFighter', 30, {}), true)
  assert.equal(fleetStorageLogic.hasEnoughFleetStorage(p, 'lightFighter', 31, {}), false)
})

test('depleted mines still gain production when upgraded and breakdown matches actual output', () => {
  const p = funded(planet())
  Object.assign(p.buildings, { solarPlant: 30, metalMine: 10, crystalMine: 10, deuteriumSynthesizer: 10, darkMatterCollector: 3 })
  Object.assign(p.oreDeposits, { metal: 0, crystal: 0, deuterium: 0 })
  const before = resourceLogic.calculateResourceProduction(p, bonuses)
  for (const type of ['metal', 'crystal', 'deuterium']) assert.equal(oreLogic.calculateDepositEfficiency(p.oreDeposits, type), 0.2)
  for (const type of ['metalMine', 'crystalMine', 'deuteriumSynthesizer']) p.buildings[type]++
  const after = resourceLogic.calculateResourceProduction(p, bonuses)
  const breakdown = resourceLogic.calculateProductionBreakdown(p, {}, Date.now())
  for (const type of ['metal', 'crystal', 'deuterium']) {
    close(after[type] / before[type], 1.65)
    close(breakdown[type].finalProduction, after[type])
    assert.equal(breakdown[type].bonuses.find(bonus => bonus.name === 'resources.depositEfficiency').percentage, -80)
    close(breakdown[type].baseProduction + breakdown[type].bonuses.reduce((sum, bonus) => sum + bonus.value, 0), after[type])
  }
  close(breakdown.darkMatter.finalProduction, after.darkMatter)
  p.resources = resources()
  resourceLogic.updatePlanetResources(p, p.lastUpdate + 1000, bonuses)
  for (const type of ['metal', 'crystal', 'deuterium']) close(p.resources[type], after[type] / 3600)
})

test('depleted production breakdown also agrees with research bonuses, energy officers and game speed', () => {
  const p = funded(planet())
  Object.assign(p.buildings, { solarPlant: 12, metalMine: 10, crystalMine: 10, deuteriumSynthesizer: 10, darkMatterCollector: 3 })
  const deposits = oreLogic.calculateInitialDeposits(p.position)
  Object.assign(p.oreDeposits, { metal: 0, crystal: deposits.crystal * 0.01, deuterium: deposits.deuterium * 0.02 })
  const now = Date.now()
  const officers = { engineer: officerLogic.createActiveOfficer('engineer', 7), geologist: officerLogic.createActiveOfficer('geologist', 7), darkMatterSpecialist: officerLogic.createActiveOfficer('darkMatterSpecialist', 7) }
  const active = officerLogic.calculateActiveBonuses(officers, now)
  const tech = { mineralResearchLevel: 5, crystalResearchLevel: 7, fuelResearchLevel: 9 }
  const actual = resourceLogic.calculateResourceProduction(p, active, tech)
  const breakdown = resourceLogic.calculateProductionBreakdown(p, officers, now, 3, tech)
  for (const type of ['metal', 'crystal', 'deuterium', 'darkMatter', 'energy']) {
    close(breakdown[type].finalProduction, actual[type] * 3)
    close(breakdown[type].baseProduction + breakdown[type].bonuses.reduce((sum, bonus) => sum + bonus.value, 0), actual[type] * 3)
  }
})

test('energy officer crossing the power threshold enables the same production shown in the breakdown', () => {
  const p = planet()
  p.buildings.solarPlant = 1
  p.buildings.metalMine = 4
  // 55 energy < 58.564 consumption, but engineer supplies 60.5.
  const now = Date.now()
  const officers = { engineer: officerLogic.createActiveOfficer('engineer', 7) }
  assert.equal(resourceLogic.calculateResourceProduction(p, bonuses).metal, 0)
  const active = officerLogic.calculateActiveBonuses(officers, now)
  const production = resourceLogic.calculateResourceProduction(p, active)
  assert.ok(production.metal > 0)
  close(resourceLogic.calculateProductionBreakdown(p, officers, now).metal.finalProduction, production.metal)
})

test('ship scrap rejects malformed counts at validation and mutation boundaries without changing anything', () => {
  const p = planet()
  p.fleet.largeCargo = 10
  for (const quantity of [NaN, Infinity, -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1, 11]) {
    const before = structuredClone(p)
    assert.equal(shipValidation.validateShipScrap(p, 'largeCargo', quantity).valid, false)
    assert.throws(() => shipValidation.executeShipScrap(p, 'largeCargo', quantity, {}))
    assert.deepEqual(p, before)
  }
})

test('ship scrap preview equals the bounded actual refund and only removes stationed ships', () => {
  const p = planet()
  p.resources = resources(9900, 9990, 0, 0)
  p.fleet.largeCargo = 3
  p.buildQueue = [{ id: 'building-cargo', type: 'ship', itemType: 'largeCargo', quantity: 7 }]
  const preview = shipLogic.getShipScrapRefundPreview(p, 'largeCargo', 2)
  assert.deepEqual(preview.refund, resources(6000, 6000))
  assert.deepEqual(preview.added, resources(100, 10))
  assert.deepEqual(preview.overflow, resources(5900, 5990))
  const queueBefore = structuredClone(p.buildQueue)
  const queued = shipValidation.executeShipScrap(p, 'largeCargo', 2, {})
  assert.deepEqual(p.resources, resources(10000, 10000))
  assert.equal(p.fleet.largeCargo, 1)
  assert.deepEqual(p.buildQueue, queueBefore)
  p.buildQueue.push(queued)
  buildingLogic.completeBuildQueue(p, queued.endTime)
  assert.equal(p.fleet.largeCargo, 1)
  assert.ok(queued.endTime > queued.startTime)
  resourceLogic.updatePlanetResources(p, p.lastUpdate + 1000, bonuses)
  assert.deepEqual(p.resources, resources(10000, 10000))
})

test('scrap preview and execution share officer capacity bonuses and unlimited moon storage', () => {
  const p = planet()
  p.resources = resources(9990, 9990)
  p.fleet.largeCargo = 1
  const officers = { commander: officerLogic.createActiveOfficer('commander', 7) }
  const preview = shipLogic.getShipScrapRefundPreview(p, 'largeCargo', 1, 10)
  assert.deepEqual(preview.added, resources(1010, 1010))
  shipValidation.executeShipScrap(p, 'largeCargo', 1, officers)
  assert.deepEqual(p.resources, resources(11000, 11000))
  const moon = planetLogic.createMoon(p, p.position, 'player')
  moon.resources = resources(1e9, 1e9)
  moon.fleet.largeCargo = 1
  const moonPreview = shipLogic.getShipScrapRefundPreview(moon, 'largeCargo', 1)
  assert.deepEqual(moonPreview.overflow, resources())
  shipValidation.executeShipScrap(moon, 'largeCargo', 1, {})
  assert.deepEqual(moon.resources, resources(1e9 + 3000, 1e9 + 3000))
})
