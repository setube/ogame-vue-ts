import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Production logic imports persisted stores. Use isolated storage, never the
// browser's or developer's saves, and restore any host-provided descriptor.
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

const invariants = await server.ssrLoadModule('/src/utils/assert.ts')
const fleetLogic = await server.ssrLoadModule('/src/logic/fleetLogic.ts')
const shipValidation = await server.ssrLoadModule('/src/logic/shipValidation.ts')
const planetLogic = await server.ssrLoadModule('/src/logic/planetLogic.ts')
const gameLogic = await server.ssrLoadModule('/src/logic/gameLogic.ts')
const { migrateGameData } = await server.ssrLoadModule('/src/utils/migration.ts')
const { encryptData, decryptData } = await server.ssrLoadModule('/src/utils/crypto.ts')
const { InvariantError } = invariants
const savePassword = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name

// Fixed CryptoJS 4.2.0 AES password-format fixture, generated independently
// with Node/OpenSSL and salt 0001020304050607. The non-BMP CJK character
// retains UTF-8 and surrogate-pair coverage without depending on production code.
const legacyPayload = { player: { id: 'legacy-player', name: '旧存档𠮷', resources: { metal: 12500.5, crystal: 250, deuterium: 51, darkMatter: 9, energy: -10 } }, optional: null }
const legacyCiphertext = 'U2FsdGVkX18AAQIDBAUGB9H8zM0StFFEbI0fmWZSRgMJK7rbfg2/V6REWYpEl6cIYaTeRrYWoaWY3VWFRCQ2H+Nu/6PTnRslk6FXIn2QaysRcuaF6OFZehCfklwm9JQxQaQgMULug+wfDfQXnxMMXiP9S04ODFVytu8LX14+TCKPzXxavR7S5QK3hW7EGgrd4kpu923KlD0SrfiUtYKq5UCaTts16LPcPHLCzow4Dos='

// Independent Node/OpenSSL implementation of the existing CryptoJS wire
// format: Salted__ + 8-byte salt, EVP_BytesToKey(MD5), AES-256-CBC/PKCS#7.
const legacyKeyAndIv = salt => {
  const parts = []
  let previous = Buffer.alloc(0)
  while (parts.length < 3) {
    previous = createHash('md5').update(previous).update(savePassword, 'utf8').update(salt).digest()
    parts.push(previous)
  }
  const derived = Buffer.concat(parts)
  return { key: derived.subarray(0, 32), iv: derived.subarray(32, 48) }
}
const encryptLegacySave = value => {
  const salt = Buffer.from('0001020304050607', 'hex')
  const { key, iv } = legacyKeyAndIv(salt)
  const cipher = createCipheriv('aes-256-cbc', key, iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return Buffer.concat([Buffer.from('Salted__'), salt, encrypted]).toString('base64')
}
const decryptLegacySave = value => {
  const bytes = Buffer.from(value, 'base64')
  assert.equal(bytes.subarray(0, 8).toString(), 'Salted__')
  const { key, iv } = legacyKeyAndIv(bytes.subarray(8, 16))
  const decipher = createDecipheriv('aes-256-cbc', key, iv)
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(16)), decipher.final()]).toString('utf8'))
}

const resourceKeys = ['metal', 'crystal', 'deuterium', 'darkMatter']
const cargo = (values = {}) => ({ metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0, ...values })
const fundedPlanet = () => {
  const planet = planetLogic.createInitialPlanet('player')
  planet.id = 'home'
  planet.resources = cargo({ metal: 100000, crystal: 100000, deuterium: 100000, darkMatter: 100000 })
  planet.fleet.largeCargo = 3
  return planet
}
const mission = (values = {}) => {
  const args = {
    playerId: 'player',
    originPlanetId: 'home',
    target: { galaxy: 1, system: 2, position: 3 },
    type: 'attack',
    fleet: { largeCargo: 1 },
    resources: cargo(),
    flightTime: 10,
    ...values
  }
  return fleetLogic.createFleetMission(args.playerId, args.originPlanetId, args.target, args.type, args.fleet, args.resources, args.flightTime)
}
const validate = (planet, fleet = { largeCargo: 1 }, resources = cargo(), missionCount = 0) =>
  shipValidation.validateFleetDispatch(planet, fleet, resources, {}, missionCount, {})

test('assert failures carry a distinct error type and useful message', () => {
  assert.doesNotThrow(() => invariants.assert(true, 'unused'))
  assert.throws(() => invariants.assert(false, 'broken contract'), error => {
    assert.ok(error instanceof Error)
    assert.ok(error instanceof InvariantError)
    assert.equal(error.name, 'InvariantError')
    assert.equal(error.message, 'broken contract')
    return true
  })
})

test('number assertions reject coercion and non-finite values while retaining valid fractions', () => {
  for (const value of [-12.5, 0, 0.125, Number.MAX_VALUE]) {
    assert.doesNotThrow(() => invariants.assertFiniteNumber(value, 'value'))
  }
  for (const value of [NaN, Infinity, -Infinity, '5', null, undefined, true]) {
    assert.throws(() => invariants.assertFiniteNumber(value, 'value'), InvariantError)
  }
  for (const value of [0, 0.125]) assert.doesNotThrow(() => invariants.assertNonNegativeNumber(value, 'amount'))
  assert.throws(() => invariants.assertNonNegativeNumber(-0.01, 'amount'), /amount must not be negative/)
})

test('resource assertions cover all four stored cargo amounts and allow derived negative energy', () => {
  assert.doesNotThrow(() => invariants.assertResourceAmounts(cargo({ metal: 0.5, energy: -100 }), 'resources'))
  for (const key of resourceKeys) {
    for (const value of [undefined, null, NaN, Infinity, -1]) {
      assert.throws(() => invariants.assertResourceAmounts(cargo({ [key]: value }), 'resources'), InvariantError, key)
    }
  }
  for (const value of [null, [], 0]) assert.throws(() => invariants.assertResourceAmounts(value, 'resources'), InvariantError)
})

test('fleet assertions require known ship types and non-negative safe integer counts', () => {
  assert.doesNotThrow(() => invariants.assertFleetQuantities({}, 'fleet'))
  assert.doesNotThrow(() => invariants.assertFleetQuantities({ largeCargo: 1, recycler: 0 }, 'fleet', true))
  for (const value of [null, [], { unknown: 1 }, { largeCargo: undefined }, { largeCargo: -1 }, { largeCargo: 0.5 }, { largeCargo: NaN }, { largeCargo: Infinity }, { largeCargo: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => invariants.assertFleetQuantities(value, 'fleet'), InvariantError)
  }
  for (const value of [{}, { largeCargo: 0 }]) {
    assert.throws(() => invariants.assertFleetQuantities(value, 'fleet', true), /at least one ship/)
  }
})

test('coordinate assertions require positive integral positions without hardcoding universe limits', () => {
  assert.doesNotThrow(() => invariants.assertPosition({ galaxy: 1, system: 600, position: 16 }, 'target'))
  for (const key of ['galaxy', 'system', 'position']) {
    for (const value of [undefined, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => invariants.assertPosition({ galaxy: 1, system: 2, position: 3, [key]: value }, 'target'), InvariantError)
    }
  }
})

test('valid mission construction preserves independent input snapshots and ordered timestamps', () => {
  const target = { galaxy: 1, system: 2, position: 3 }
  const fleet = { largeCargo: 1 }
  const resources = cargo({ metal: 123.5, darkMatter: 1 })
  const result = mission({ target, fleet, resources })
  assert.notEqual(result.targetPosition, target)
  assert.notEqual(result.fleet, fleet)
  assert.notEqual(result.cargo, resources)
  assert.deepEqual(result.cargo, resources)
  assert.equal(result.arrivalTime - result.departureTime, 10000)
  assert.equal(result.returnTime - result.departureTime, 20000)
  assert.equal(result.status, 'outbound')
  target.system = 9
  fleet.largeCargo = 0
  resources.metal = 0
  assert.equal(result.targetPosition.system, 2)
  assert.equal(result.fleet.largeCargo, 1)
  assert.equal(result.cargo.metal, 123.5)
})

test('mission construction rejects invalid identity, mission type, and coordinates', () => {
  for (const values of [{ playerId: '' }, { playerId: '  ' }, { originPlanetId: null }, { type: 'unknown' }, { target: { galaxy: 1, system: NaN, position: 3 } }]) {
    assert.throws(() => mission(values), InvariantError)
  }
})

test('mission construction refuses empty fleets, invalid cargo, energy, and overcapacity', () => {
  for (const values of [{ fleet: {} }, { fleet: { largeCargo: -1 } }, { fleet: { unknown: 1 } }, { resources: cargo({ metal: NaN }) }, { resources: cargo({ darkMatter: -1 }) }, { resources: cargo({ energy: 1 }) }, { resources: cargo({ metal: 25001 }) }]) {
    assert.throws(() => mission(values), InvariantError)
  }
})

test('mission construction refuses invalid or unrepresentable flight times', () => {
  for (const flightTime of [0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_VALUE]) {
    assert.throws(() => mission({ flightTime }), InvariantError)
  }
  assert.doesNotThrow(() => mission({ flightTime: 0.001 }))
})

test('dispatch validation reports corrupt inputs as normal errors without mutating the source', () => {
  const invalid = { valid: false, reason: 'errors.invalidQuantity' }
  const planet = fundedPlanet()
  const before = structuredClone(planet)
  assert.deepEqual(validate(planet, { largeCargo: NaN }), invalid)
  assert.deepEqual(validate(planet, { largeCargo: 1 }, cargo({ crystal: -1 })), invalid)
  assert.deepEqual(validate(planet, { largeCargo: 1 }, cargo({ energy: 1 })), invalid)
  for (const count of [-1, NaN, Infinity, 1.5]) assert.deepEqual(validate(planet, { largeCargo: 1 }, cargo(), count), invalid)
  assert.deepEqual(planet, before)

  for (const mutate of [source => { source.fleet.largeCargo = NaN }, source => { source.resources.metal = null }, source => { delete source.resources.darkMatter }]) {
    const source = fundedPlanet()
    mutate(source)
    const snapshot = structuredClone(source)
    assert.deepEqual(validate(source), invalid)
    assert.deepEqual(source, snapshot)
  }
})

test('expected dispatch capacity, resource, and fleet failures keep their existing error keys', () => {
  assert.equal(validate(fundedPlanet(), { largeCargo: 1 }, cargo({ metal: 25001 })).reason, 'fleetView.cargoExceedsCapacity')
  const source = fundedPlanet()
  source.resources.crystal = 1
  assert.equal(validate(source, { largeCargo: 1 }, cargo({ crystal: 2 })).reason, 'errors.insufficientResources')
  assert.equal(validate(source, { largeCargo: 4 }).reason, 'errors.insufficientFleet')
  assert.equal(validate(source, { largeCargo: 1 }, cargo(), 100).reason, 'errors.fleetMissionsFull')
})

test('direct dispatch rejects malformed inputs before the first fleet or resource mutation', () => {
  const cases = [
    { fleet: {} },
    { fleet: { largeCargo: 1.5 } },
    { fleet: { unknown: 1 } },
    { resources: cargo({ metal: NaN }) },
    { resources: cargo({ darkMatter: -1 }) },
    { resources: cargo({ energy: 10 }) },
    { fuel: NaN },
    { fuel: Infinity },
    { fuel: -1 },
    { mutate: source => { source.fleet.largeCargo = Infinity } },
    { mutate: source => { source.resources.metal = -1 } }
  ]
  for (const entry of cases) {
    const source = fundedPlanet()
    entry.mutate?.(source)
    const before = structuredClone(source)
    assert.throws(() => shipValidation.executeFleetDispatch(source, entry.fleet ?? { largeCargo: 1 }, entry.fuel ?? 50, true, entry.resources ?? cargo()), InvariantError)
    assert.deepEqual(source, before)
  }
})

test('direct dispatch rejects inconsistent cargo, carriers, and fuel atomically', () => {
  const cases = [
    { resources: cargo({ metal: 25001 }) },
    { fleet: { largeCargo: 4 } },
    { resources: cargo({ metal: 1 }), deduct: false },
    { resources: cargo({ crystal: 2 }), mutate: source => { source.resources.crystal = 1 } },
    { resources: cargo({ deuterium: 1000 }), mutate: source => { source.resources.deuterium = 1049 } }
  ]
  for (const entry of cases) {
    const source = fundedPlanet()
    entry.mutate?.(source)
    const before = structuredClone(source)
    assert.throws(() => shipValidation.executeFleetDispatch(source, entry.fleet ?? { largeCargo: 1 }, 50, entry.deduct ?? true, entry.resources ?? cargo()), InvariantError)
    assert.deepEqual(source, before)
  }
})

test('valid direct dispatch deducts cargo and fuel exactly once, including exact deuterium balance', () => {
  const source = fundedPlanet()
  source.resources.deuterium = 1051
  const resources = cargo({ metal: 10.5, crystal: 3, deuterium: 1000, darkMatter: 4 })
  const before = structuredClone(source)
  const validation = validate(source, { largeCargo: 1 }, resources)
  assert.deepEqual(validation, { valid: true, fuelNeeded: 51 })
  shipValidation.executeFleetDispatch(source, { largeCargo: 1 }, validation.fuelNeeded, true, resources)
  assert.equal(source.resources.deuterium, 0)
  for (const key of resourceKeys) {
    assert.equal(source.resources[key], before.resources[key] - resources[key] - (key === 'deuterium' ? 51 : 0))
  }
  assert.equal(source.fleet.largeCargo, 2)
})

test('empty-cargo callers can still request fuel-only dispatch', () => {
  const source = fundedPlanet()
  const before = structuredClone(source.resources)
  shipValidation.executeFleetDispatch(source, { largeCargo: 1 }, 50, false, cargo())
  assert.deepEqual(source.resources, { ...before, deuterium: before.deuterium - 50 })
  assert.equal(source.fleet.largeCargo, 2)
})

test('non-finite nested save values cannot replace the previous valid encrypted save', () => {
  const valid = { player: { resources: cargo({ metal: 123 }) } }
  storage.setItem('save', encryptData(valid))
  const previous = storage.getItem('save')
  for (const value of [NaN, Infinity, -Infinity]) {
    for (const invalid of [{ player: { resources: cargo({ metal: value }) } }, { reports: [{ amount: value }] }, value]) {
      assert.throws(() => storage.setItem('save', encryptData(invalid)), InvariantError)
      assert.equal(storage.getItem('save'), previous)
      assert.deepEqual(decryptData(storage.getItem('save')), valid)
    }
  }
})

test('save writes retain valid negative gameplay balances, null legacy fields, and optional omissions', () => {
  const legacy = { player: { reputation: -80, energyBalance: -250, oldNullableField: null, optionalField: undefined, resources: { metal: 0.25 } } }
  const expected = JSON.parse(JSON.stringify(legacy))
  assert.deepEqual(decryptData(encryptData(legacy)), expected)
  // Decoding is deliberately schema-tolerant; migration/hydration remains
  // responsible for old fields instead of assertions crashing startup.
  assert.deepEqual(decryptData(encryptData({ player: { planets: [], fleetMissions: null } })), { player: { planets: [], fleetMissions: null } })
})

test('non-JSON root values and circular saves fail before replacing valid stored data', () => {
  storage.setItem('save', encryptData({ valid: true }))
  const previous = storage.getItem('save')
  for (const value of [undefined, () => {}, Symbol('invalid')]) {
    assert.throws(() => storage.setItem('save', encryptData(value)), InvariantError)
    assert.equal(storage.getItem('save'), previous)
  }
  const circular = {}
  circular.self = circular
  assert.throws(() => storage.setItem('save', encryptData(circular)), TypeError)
  assert.equal(storage.getItem('save'), previous)
})

test('the new save implementation reads a fixed CryptoJS 4.2.0 ciphertext', () => {
  assert.equal(encryptLegacySave(legacyPayload), legacyCiphertext)
  assert.deepEqual(decryptData(legacyCiphertext), legacyPayload)
})

test('new encrypted saves retain the legacy OpenSSL format and can be independently decoded', () => {
  const encrypted = encryptData(legacyPayload)
  assert.deepEqual(decryptLegacySave(encrypted), legacyPayload)
})

for (const [format, serialize] of [['legacy encrypted', encryptLegacySave], ['plain JSON', JSON.stringify]]) {
  test(`${format} saves still migrate through the real startup migration`, () => {
    const home = fundedPlanet()
    home.resources.energy = -10
    const player = gameLogic.initializePlayer('player', '旧存档𠮷')
    player.planets = [home]
    // A legacy combined debris map makes migration perform and persist work.
    const oldState = { player, currentPlanetId: home.id, debrisFields: {} }
    storage.setItem(savePassword, serialize(oldState))
    assert.doesNotThrow(() => migrateGameData())
    const restored = decryptData(storage.getItem(savePassword))
    assert.equal(restored.player.name, player.name)
    assert.equal(restored.currentPlanetId, home.id)
    assert.deepEqual(restored.player.planets[0].resources, home.resources)
    assert.deepEqual(decryptData(storage.getItem(`${savePassword}-universe`)).debrisFields, {})
    assert.equal('debrisFields' in restored, false)
  })
}
