import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Fleet logic also imports persisted stores. Keep these tests independent of a
// browser and of the developer's real save data.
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

// Load the production TypeScript through Vite, with the same alias as the app.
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
const fleetLogic = await server.ssrLoadModule('/src/logic/fleetLogic.ts')
const shipValidation = await server.ssrLoadModule('/src/logic/shipValidation.ts')
const shipLogic = await server.ssrLoadModule('/src/logic/shipLogic.ts')
const fleetStorageLogic = await server.ssrLoadModule('/src/logic/fleetStorageLogic.ts')
const missileLogic = await server.ssrLoadModule('/src/logic/missileLogic.ts')
const { SHIPS } = await server.ssrLoadModule('/src/config/gameConfig.ts')

const resourceKeys = ['metal', 'crystal', 'deuterium', 'darkMatter']
const cargo = (values = {}) => ({ metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0, ...values })
const cargoTotal = value => resourceKeys.reduce((total, key) => total + value[key], 0)
const cargoCapacity = fleet => Object.entries(fleet).reduce((total, [type, count]) => total + SHIPS[type].cargoCapacity * count, 0)
const planet = (id = 'home', ownerId = 'player') => ({ ...planetLogic.createInitialPlanet(ownerId), id, resources: cargo() })
const fundedPlanet = () => {
  const result = planet()
  result.resources = cargo({ metal: 100000, crystal: 100000, deuterium: 100000, darkMatter: 100000 })
  result.fleet.largeCargo = 3
  return result
}
const mission = (fleet, resources = cargo(), missionType = 'deploy') => fleetLogic.createFleetMission(
  'player', 'home', { galaxy: 1, system: 2, position: 3 }, missionType, fleet, resources, 10
)
const colonizer = home => ({ id: 'player', planets: [home], technologies: { astrophysics: 1 }, officers: {} })
const validate = (source, resources, fleet = { largeCargo: 1 }) =>
  shipValidation.validateFleetDispatch(source, fleet, resources, {}, 0, {})
const assertResourcesConserved = (before, added, remaining) => {
  for (const key of resourceKeys) assert.equal(added[key] + remaining[key], before[key], key)
}

test('#52 dispatch rejects non-finite, negative, and non-transportable cargo', () => {
  for (const key of resourceKeys) {
    for (const value of [NaN, Infinity, -1]) {
      assert.deepEqual(validate(fundedPlanet(), cargo({ [key]: value })), { valid: false, reason: 'errors.invalidQuantity' })
    }
  }
  assert.equal(validate(fundedPlanet(), cargo({ energy: 1 })).valid, false)
})

test('#52 dispatch rejects invalid fleet quantities without mutating the source', () => {
  const source = fundedPlanet()
  const before = structuredClone(source)
  for (const count of [-1, NaN, Infinity, 1.5]) assert.equal(validate(source, cargo(), { largeCargo: count }).valid, false)
  assert.equal(validate(source, cargo(), {}).valid, false)
  assert.equal(validate(source, cargo(), { unknownShip: 1 }).valid, false)
  assert.deepEqual(source, before)
})

test('#52 dispatch enforces cargo capacity and available resources', () => {
  const source = fundedPlanet()
  assert.equal(validate(source, cargo({ metal: 25001 })).reason, 'fleetView.cargoExceedsCapacity')
  assert.equal(validate(source, cargo({ metal: 25000 })).valid, true)
  source.resources.metal = 999
  assert.equal(validate(source, cargo({ metal: 1000 })).reason, 'errors.insufficientResources')
  assert.equal(source.resources.metal, 999)
})

test('#52 dispatch reserves deuterium for both cargo and fuel, including cargo weight', () => {
  const source = fundedPlanet()
  const resources = cargo({ deuterium: 1000 })
  const fuel = shipLogic.calculateFleetFuelConsumption({ largeCargo: 1 }, 0, resources)
  assert.equal(fuel, 51)
  source.resources.deuterium = 1000 + fuel - 1
  assert.equal(validate(source, resources).reason, 'errors.insufficientFuel')
  source.resources.deuterium++
  assert.deepEqual(validate(source, resources), { valid: true, fuelNeeded: fuel })
})

test('#52 dispatch execution deducts resources and fuel exactly once', () => {
  const source = fundedPlanet()
  const before = structuredClone(source)
  const resources = cargo({ metal: 500, crystal: 500, deuterium: 100, darkMatter: 10 })
  const result = validate(source, resources)
  assert.equal(result.valid, true)
  shipValidation.executeFleetDispatch(source, { largeCargo: 1 }, result.fuelNeeded, true, resources)
  for (const key of resourceKeys) {
    assert.equal(source.resources[key], before.resources[key] - resources[key] - (key === 'deuterium' ? result.fuelNeeded : 0), key)
    assert.ok(source.resources[key] >= 0)
  }
  assert.equal(source.fleet.largeCargo, before.fleet.largeCargo - 1)
})

test('#52 created missions own independent position, fleet, and cargo snapshots', () => {
  const position = { galaxy: 1, system: 2, position: 3 }
  const fleet = { largeCargo: 2 }
  const resources = cargo({ metal: 3000 })
  const result = fleetLogic.createFleetMission('player', 'home', position, 'attack', fleet, resources, 10)
  position.system = 9
  fleet.largeCargo = 0
  resources.metal = 0
  assert.equal(result.targetPosition.system, 2)
  assert.equal(result.fleet.largeCargo, 2)
  assert.equal(result.cargo.metal, 3000)
  result.cargo.crystal = 25
  assert.equal(resources.crystal, 0)
})

test('#52 deployment unloads every cargo resource and completes when all ships fit', () => {
  const target = planet('target')
  const resources = cargo({ metal: 3000, crystal: 2000, deuterium: 1000, darkMatter: 200 })
  const flight = mission({ largeCargo: 1 }, resources)
  const result = fleetLogic.processDeployArrival(flight, target, 'player', {})
  assert.deepEqual(result, { success: true })
  assert.deepEqual(target.resources, resources)
  assert.equal(target.fleet.largeCargo, 1)
  assert.deepEqual(flight.cargo, cargo())
  assert.deepEqual(flight.fleet, {})
  assert.equal(flight.status, 'arrived')
})

test('#52 deployment reserves a carrier for resource overflow and conserves cargo', () => {
  const target = planet('target')
  target.resources.metal = 9900
  const resources = cargo({ metal: 12000 })
  const flight = mission({ largeCargo: 2 }, resources)
  const result = fleetLogic.processDeployArrival(flight, target, 'player', {})
  assert.deepEqual(result.overflow, { largeCargo: 1 })
  assert.equal(target.fleet.largeCargo, 1)
  assert.equal(flight.fleet.largeCargo, 1)
  assert.equal(flight.status, 'returning')
  assert.equal(target.resources.metal, 10000)
  assert.equal(flight.cargo.metal, 11900)
  assert.equal(target.resources.metal - 9900 + flight.cargo.metal, resources.metal)
  assert.ok(cargoTotal(flight.cargo) <= cargoCapacity(flight.fleet))
})

test('#52 deployment returns ships when the target hangar is full but unloads cargo', () => {
  const target = planet('target')
  target.fleet.smallCargo = fleetStorageLogic.calculateMaxFleetStorage(target, {}) / SHIPS.smallCargo.storageUsage
  const occupied = target.fleet.smallCargo
  const flight = mission({ largeCargo: 2 }, cargo({ metal: 5000 }))
  const result = fleetLogic.processDeployArrival(flight, target, 'player', {})
  assert.deepEqual(result.overflow, { largeCargo: 2 })
  assert.equal(target.fleet.smallCargo, occupied)
  assert.equal(target.fleet.largeCargo, 0)
  assert.equal(target.resources.metal, 5000)
  assert.deepEqual(flight.cargo, cargo())
  assert.equal(flight.status, 'returning')
})

test('#52 deployment applies storage bonuses before deciding cargo overflow', () => {
  const target = planet('target')
  target.resources.metal = 19900
  const flight = mission({ smallCargo: 1 }, cargo({ metal: 200 }))
  const result = fleetLogic.processDeployArrival(flight, target, 'player', {}, 100)
  assert.equal(target.resources.metal, 20000)
  assert.equal(flight.cargo.metal, 100)
  assert.deepEqual(result.overflow, { smallCargo: 1 })
})

test('#46/#52 deployment delivers moon cargo above the old 10K limit', () => {
  const home = planet()
  const moon = planetLogic.createMoon(home, home.position, 'player')
  const resources = cargo({ metal: 50000, crystal: 40000, deuterium: 30000, darkMatter: 2000 })
  const flight = mission({ largeCargo: 5 }, resources)
  assert.ok(cargoTotal(resources) <= cargoCapacity(flight.fleet))
  assert.equal(fleetLogic.processDeployArrival(flight, moon, 'player', {}).success, true)
  assert.deepEqual(moon.resources, resources)
  assert.deepEqual(flight.cargo, cargo())
  assert.equal(moon.fleet.largeCargo, 5)
  assert.equal(flight.status, 'arrived')
})

test('#52 missing and foreign deployment targets return the original cargo and fleet', () => {
  for (const target of [undefined, planet('foreign', 'npc')]) {
    const flight = mission({ largeCargo: 1 }, cargo({ metal: 20000 }))
    const before = structuredClone(flight)
    const result = fleetLogic.processDeployArrival(flight, target, 'player', {})
    assert.equal(result.success, false)
    assert.deepEqual(flight.cargo, before.cargo)
    assert.deepEqual(flight.fleet, before.fleet)
    assert.equal(flight.status, 'returning')
  }
})

test('#52 ordinary colonization consumes the colony ship and unloads resources', () => {
  const home = planet()
  const resources = cargo({ metal: 7500 })
  const flight = mission({ colonyShip: 1 }, resources, 'colonize')
  const result = fleetLogic.processColonizeArrival(flight, undefined, colonizer(home))
  assert.equal(result.success, true)
  assert.equal(result.planet.resources.metal, 8000)
  assert.equal(flight.fleet.colonyShip, 0)
  assert.deepEqual(flight.cargo, cargo())
  assert.equal(flight.status, 'returning')
})

test('#52 colonization returns overflow in the accompanying cargo ship without losing resources', () => {
  const resources = cargo({ metal: 1000, darkMatter: 7500 })
  const flight = mission({ colonyShip: 1, largeCargo: 1 }, resources, 'colonize')
  const result = fleetLogic.processColonizeArrival(flight, undefined, colonizer(planet()))
  assert.equal(result.success, true)
  assert.equal(result.planet.resources.darkMatter, 1000)
  assert.equal(flight.cargo.darkMatter, 6500)
  const delivered = { ...result.planet.resources, metal: result.planet.resources.metal - 500, crystal: result.planet.resources.crystal - 500 }
  assertResourcesConserved(resources, delivered, flight.cargo)
  assert.equal(flight.fleet.colonyShip, 0)
  assert.equal(flight.fleet.largeCargo, 1)
  assert.ok(cargoTotal(flight.cargo) <= cargoCapacity(flight.fleet))
})

test('#52 colonization safely aborts if consuming the colony ship would strand cargo', () => {
  const flight = mission({ colonyShip: 1 }, cargo({ darkMatter: 7500 }), 'colonize')
  const before = structuredClone(flight)
  const result = fleetLogic.processColonizeArrival(flight, undefined, colonizer(planet()))
  assert.deepEqual(result, { success: false, planet: null, failReason: 'insufficientReturnCapacity' })
  assert.deepEqual(flight.fleet, before.fleet)
  assert.deepEqual(flight.cargo, before.cargo)
  assert.equal(flight.status, 'returning')
})

const debris = () => ({ id: 'debris', position: { galaxy: 1, system: 2, position: 3 }, resources: { metal: 25000, crystal: 25000 }, createdAt: 0 })

test('#52 recycling uses free mixed-fleet cargo space without a negative collection', () => {
  const flight = mission({ recycler: 1, largeCargo: 1 }, cargo({ metal: 30000 }), 'recycle')
  const result = fleetLogic.processRecycleArrival(flight, debris())
  assert.deepEqual(result.collectedResources, { metal: 7500, crystal: 7500 })
  assert.deepEqual(result.remainingDebris, { metal: 17500, crystal: 17500 })
  assert.equal(cargoTotal(flight.cargo), 45000)
})

test('#52 recycling counts dark matter as occupied cargo space', () => {
  const flight = mission({ recycler: 1, largeCargo: 1 }, cargo({ darkMatter: 40000 }), 'recycle')
  const result = fleetLogic.processRecycleArrival(flight, debris())
  assert.deepEqual(result.collectedResources, { metal: 2500, crystal: 2500 })
  assert.equal(flight.cargo.darkMatter, 40000)
  assert.equal(cargoTotal(flight.cargo), 45000)
})

test('#52 a full or legacy-overfull recycling fleet never loses cargo or increases debris', () => {
  for (const darkMatter of [15000, 16000]) {
    const flight = mission({ recycler: 1, largeCargo: 1 }, cargo(), 'recycle')
    // A previous version could persist an overfull mission. New missions reject
    // that state, while arrival handling still tolerates the legacy snapshot.
    flight.cargo = cargo({ metal: 30000, darkMatter })
    const before = structuredClone(flight.cargo)
    const result = fleetLogic.processRecycleArrival(flight, debris())
    assert.deepEqual(result.collectedResources, { metal: 0, crystal: 0 })
    assert.deepEqual(result.remainingDebris, debris().resources)
    assert.deepEqual(flight.cargo, before)
  }
})

test('#52 recycling is capped by recycler capacity even with extra empty cargo ships', () => {
  const flight = mission({ recycler: 1, largeCargo: 4 }, cargo(), 'recycle')
  const result = fleetLogic.processRecycleArrival(flight, debris())
  assert.deepEqual(result.collectedResources, { metal: 10000, crystal: 10000 })
  assert.equal(cargoTotal(flight.cargo), 20000)
})

test('#57 a missile deals attack-versus-armour damage rather than destroying one defense', () => {
  const target = planet('target', 'npc')
  target.defense.rocketLauncher = 200
  const before = structuredClone(target.defense)
  const result = missileLogic.calculateMissileImpact(1, target)
  assert.equal(result.missileHits, 1)
  assert.equal(result.missileIntercepted, 0)
  assert.deepEqual(result.defenseLosses, { rocketLauncher: 60 })
  assert.deepEqual(target.defense, before)
  missileLogic.applyMissileAttackResult(target, result.defenseLosses)
  assert.equal(target.defense.rocketLauncher, 140)
})

test('#57 missile damage uses attacker weapons and defender armour technology', () => {
  const target = planet('target', 'npc')
  target.defense.rocketLauncher = 200
  assert.equal(missileLogic.calculateMissileImpact(1, target, 10, 0).defenseLosses.rocketLauncher, 120)
  assert.equal(missileLogic.calculateMissileImpact(1, target, 0, 10).defenseLosses.rocketLauncher, 30)
  assert.equal(missileLogic.calculateMissileImpact(1, target, 10, 10).defenseLosses.rocketLauncher, 60)
})

test('#57 interception consumes one anti-ballistic missile per intercepted missile', () => {
  const target = planet('target', 'npc')
  target.defense.rocketLauncher = 200
  target.defense.antiBallisticMissile = 2
  const result = missileLogic.calculateMissileImpact(3, target)
  assert.equal(result.missileIntercepted, 2)
  assert.equal(result.missileHits, 1)
  assert.deepEqual(result.defenseLosses, { antiBallisticMissile: 2, rocketLauncher: 60 })
  missileLogic.applyMissileAttackResult(target, result.defenseLosses)
  assert.equal(target.defense.antiBallisticMissile, 0)
  assert.equal(target.defense.rocketLauncher, 140)
})

test('#57 fully intercepted attacks do no damage and unused interceptors remain', () => {
  const target = planet('target', 'npc')
  target.defense.rocketLauncher = 200
  target.defense.antiBallisticMissile = 5
  const result = missileLogic.calculateMissileImpact(3, target)
  assert.deepEqual(result, { missileHits: 0, missileIntercepted: 3, defenseLosses: { antiBallisticMissile: 3 } })
  missileLogic.applyMissileAttackResult(target, result.defenseLosses)
  assert.equal(target.defense.antiBallisticMissile, 2)
  assert.equal(target.defense.rocketLauncher, 200)
})

test('#57 missile hits do not target stored missiles or protected shield structures', () => {
  const target = planet('target', 'npc')
  target.defense.rocketLauncher = 5
  target.defense.interplanetaryMissile = 7
  target.defense.smallShieldDome = 1
  target.defense.largeShieldDome = 1
  target.defense.planetaryShield = 1
  const result = missileLogic.calculateMissileImpact(10, target)
  assert.deepEqual(result.defenseLosses, { rocketLauncher: 5 })
  missileLogic.applyMissileAttackResult(target, result.defenseLosses)
  assert.equal(target.defense.rocketLauncher, 0)
  assert.equal(target.defense.interplanetaryMissile, 7)
  assert.equal(target.defense.smallShieldDome, 1)
  assert.equal(target.defense.largeShieldDome, 1)
  assert.equal(target.defense.planetaryShield, 1)
})
