import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Exercise the actual worker entry point, including browser structured cloning.
// Never share state or messages with a running game or the developer's browser.
const savedSelf = Object.getOwnPropertyDescriptor(globalThis, 'self')
const responses = []
const workerSelf = {
  onmessage: null,
  postMessage: message => responses.push(structuredClone(message))
}
Object.defineProperty(globalThis, 'self', { configurable: true, value: workerSelf })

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
  if (savedSelf) Object.defineProperty(globalThis, 'self', savedSelf)
  else delete globalThis.self
})
await server.ssrLoadModule('/src/workers/battle.worker.ts')
const { ShipType, DefenseType } = await server.ssrLoadModule('/src/types/game.ts')
const { SHIPS, DEFENSES } = await server.ssrLoadModule('/src/config/gameConfig.ts')

const resources = (values = {}) => ({ metal: 0, crystal: 0, deuterium: 0, darkMatter: 0, energy: 0, ...values })
const battle = (payload = {}) => ({
  id: 'battle-test',
  type: 'SIMULATE_BATTLE',
  payload: { attacker: { ships: { lightFighter: 1 } }, defender: { ships: { lightFighter: 1 } }, ...payload }
})
const plunder = (payload = {}) => ({
  id: 'plunder-test',
  type: 'CALCULATE_PLUNDER',
  payload: { defenderResources: resources(), attackerFleet: { largeCargo: 1 }, ...payload }
})
const debris = (payload = {}) => ({
  id: 'debris-test',
  type: 'CALCULATE_DEBRIS',
  payload: { attackerLosses: {}, defenderLosses: { fleet: {}, defense: {} }, ...payload }
})
const dispatch = request => {
  const before = responses.length
  assert.doesNotThrow(() => workerSelf.onmessage({ data: structuredClone(request) }))
  assert.equal(responses.length, before + 1, 'each request must send exactly one response')
  return responses.at(-1)
}
const expectError = (request, message) => {
  const response = dispatch(request)
  assert.equal(response.type, 'ERROR')
  assert.equal(response.success, false)
  assert.equal(response.id, typeof request?.id === 'string' ? request.id : '')
  assert.equal(Object.hasOwn(response, 'data'), false, 'errors must never contain a partial result')
  assert.equal(typeof response.error, 'string')
  assert.ok(response.error.length > 0)
  if (message) assert.match(response.error, message)
  return response
}
const expectSuccess = request => {
  const response = dispatch(request)
  assert.equal(response.type, 'SUCCESS')
  assert.equal(response.success, true)
  assert.equal(response.id, request.id)
  assert.equal(Object.hasOwn(response, 'error'), false)
  return response.data
}
const withRandom = (value, action) => {
  const original = Math.random
  Math.random = () => value
  try { return action() } finally { Math.random = original }
}
const fleetSlots = [
  fleet => battle({ attacker: { ships: fleet } }),
  fleet => battle({ defender: { ships: fleet } }),
  fleet => plunder({ attackerFleet: fleet }),
  fleet => debris({ attackerLosses: fleet }),
  fleet => debris({ defenderLosses: { fleet, defense: {} } })
]
const defenseSlots = [
  defense => battle({ attacker: { ships: {}, defense } }),
  defense => battle({ defender: { ships: {}, defense } }),
  defense => debris({ defenderLosses: { fleet: {}, defense } })
]
const invalidCounts = [NaN, Infinity, -Infinity, -1, 0.5, '1', null, true, Number.MAX_SAFE_INTEGER + 1]

test('malformed envelopes return one error without throwing', () => {
  for (const value of [undefined, null, true, 4, 'request', []]) expectError(value)
})

test('invalid request IDs use only safe strings in their error responses', () => {
  for (const id of [undefined, null, 4, {}, [], '', '   ']) expectError({ ...battle(), id }, /id/)
})

test('unknown and response-only message types are rejected', () => {
  for (const type of [undefined, null, 4, {}, 'unknown', 'SUCCESS', 'ERROR']) {
    expectError({ ...battle(), type }, /type/)
  }
})

test('missing and malformed payloads are rejected for every request type', () => {
  for (const makeRequest of [battle, plunder, debris]) {
    for (const payload of [undefined, null, true, 4, [], 'payload']) {
      expectError({ ...makeRequest(), payload }, /payload/)
    }
    expectError({ ...makeRequest(), payload: {} })
  }
})

test('both combat sides and their ship dictionaries must be objects', () => {
  for (const side of ['attacker', 'defender']) {
    for (const value of [undefined, null, 4, [], 'side', {}]) expectError(battle({ [side]: value }))
  }
  for (const makeRequest of fleetSlots) {
    for (const value of [undefined, null, true, 4, [], 'fleet']) expectError(makeRequest(value))
  }
})

test('unknown ship keys are rejected at every fleet input', () => {
  for (const makeRequest of fleetSlots) {
    for (const name of ['unknownShip', 'rocketLauncher']) expectError(makeRequest({ [name]: 1 }), /unknown ship type/)
  }
})

test('unknown defense keys and malformed defense dictionaries are rejected', () => {
  for (const makeRequest of defenseSlots) {
    for (const name of ['unknownDefense', 'lightFighter']) expectError(makeRequest({ [name]: 1 }), /unknown defense type/)
    for (const value of [null, true, 4, [], 'defense']) expectError(makeRequest(value))
  }
  expectError(debris({ defenderLosses: null }))
  expectError(debris({ defenderLosses: { fleet: {} } }))
})

test('prototype-sensitive own keys cannot enter fleet or defense maps', () => {
  const originalPrototype = Object.getOwnPropertyDescriptors(Object.prototype)
  for (const makeRequest of [...fleetSlots, ...defenseSlots]) {
    for (const key of ['__proto__', 'constructor', 'prototype', 'toString']) {
      // JSON parsing creates an own __proto__ key; an object literal does not.
      const units = JSON.parse(`{"${key}":{"workerPolluted":true}}`)
      const cloned = structuredClone(units)
      assert.equal(Object.hasOwn(cloned, key), true)
      expectError(makeRequest(cloned), /unknown (ship|defense) type/)
    }
  }
  assert.deepEqual(Object.getOwnPropertyDescriptors(Object.prototype), originalPrototype)
  assert.equal({}.workerPolluted, undefined)
})

test('fleet quantities must be finite non-negative safe integers', () => {
  for (const makeRequest of fleetSlots) {
    for (const count of invalidCounts) expectError(makeRequest({ lightFighter: count }), /non-negative safe integer/)
  }
})

test('defense quantities must be finite non-negative safe integers', () => {
  for (const makeRequest of defenseSlots) {
    for (const count of invalidCounts) expectError(makeRequest({ rocketLauncher: count }), /non-negative safe integer/)
  }
})

test('technology levels must be finite non-negative safe integers', () => {
  for (const side of ['attacker', 'defender']) {
    for (const key of ['weaponTech', 'shieldTech', 'armorTech']) {
      for (const level of invalidCounts) {
        expectError(battle({ [side]: { ships: {}, [key]: level } }), /non-negative safe integer/)
      }
    }
  }
})

test('round limits reject non-finite, fractional, non-positive and unsupported values', () => {
  for (const maxRounds of [NaN, Infinity, -Infinity, -1, 0, 0.5, 101, '6', null, true]) {
    expectError(battle({ maxRounds }), /maxRounds/)
  }
})

test('all four resource amounts are required, finite and non-negative', () => {
  for (const key of ['metal', 'crystal', 'deuterium', 'darkMatter']) {
    for (const value of [undefined, NaN, Infinity, -Infinity, -1, '1', null, true]) {
      expectError(plunder({ defenderResources: resources({ [key]: value }) }), new RegExp(key))
    }
  }
})

test('all validation finishes before simulation starts and inputs remain unchanged', () => {
  const request = battle({ defender: { ships: { lightFighter: 1 }, armorTech: NaN } })
  const original = structuredClone(request)
  let randomCalls = 0
  const originalRandom = Math.random
  Math.random = () => { randomCalls++; return 0.5 }
  try { expectError(request, /armorTech/) } finally { Math.random = originalRandom }
  assert.equal(randomCalls, 0)
  assert.deepEqual(request, original)
})

test('empty fleets keep the established zero-round draw result', () => {
  assert.deepEqual(expectSuccess(battle({ attacker: { ships: {} }, defender: { ships: {} } })), {
    winner: 'draw', rounds: 0, attackerLosses: {}, defenderLosses: { fleet: {}, defense: {} },
    attackerRemaining: {}, defenderRemaining: { fleet: {}, defense: {} }, roundDetails: []
  })
})

test('normal combat retains attacker victory and defender fleet losses', () => withRandom(0.5, () => {
  const request = battle({ attacker: { ships: { deathstar: 1 } } })
  const original = structuredClone(request)
  const result = expectSuccess(request)
  assert.equal(result.winner, 'attacker')
  assert.equal(result.rounds, 1)
  assert.deepEqual(result.attackerRemaining, { deathstar: 1 })
  assert.deepEqual(result.defenderLosses, { fleet: { lightFighter: 1 }, defense: {} })
  assert.deepEqual(result.attackerLosses, {})
  assert.deepEqual(request, original)
}))

test('normal combat retains defender victory and attacker fleet losses', () => withRandom(0.5, () => {
  const result = expectSuccess(battle({ defender: { ships: { deathstar: 1 } } }))
  assert.equal(result.winner, 'defender')
  assert.equal(result.rounds, 1)
  assert.deepEqual(result.attackerLosses, { lightFighter: 1 })
  assert.deepEqual(result.attackerRemaining, {})
  assert.deepEqual(result.defenderRemaining, { fleet: { deathstar: 1 }, defense: {} })
}))

test('default combat still stops at six rounds', () => withRandom(0.5, () => {
  const result = expectSuccess(battle({ attacker: { ships: { smallCargo: 1 } }, defender: { ships: { smallCargo: 1 } } }))
  assert.equal(result.winner, 'draw')
  assert.equal(result.rounds, 6)
  assert.equal(result.roundDetails.length, 6)
}))

test('battle-to-finish still accepts the supported 100-round mode', () => withRandom(0.5, () => {
  const result = expectSuccess(battle({ attacker: { ships: { smallCargo: 1 } }, defender: { ships: { smallCargo: 1 } }, maxRounds: 100 }))
  assert.equal(result.winner, 'draw')
  assert.equal(result.rounds, 100)
  assert.equal(result.roundDetails.at(-1).round, 100)
}))

test('defense repair and defense result identity remain compatible', () => withRandom(0.5, () => {
  const result = expectSuccess(battle({ attacker: { ships: { deathstar: 1 } }, defender: { ships: {}, defense: { rocketLauncher: 10 } }, maxRounds: 100 }))
  assert.equal(result.winner, 'attacker')
  assert.equal(result.rounds, 1) // Configured Deathstar rapid fire destroys all launchers in one round.
  assert.deepEqual(result.defenderLosses, { fleet: {}, defense: { rocketLauncher: 3 } })
  assert.deepEqual(result.defenderRemaining, { fleet: {}, defense: { rocketLauncher: 7 } })
}))

test('valid technology levels still change calculated battle power', () => withRandom(0.5, () => {
  const result = expectSuccess(battle({ attacker: { ships: { smallCargo: 1 }, weaponTech: 2, shieldTech: 3, armorTech: 4 }, defender: { ships: { smallCargo: 1 } }, maxRounds: 1 }))
  assert.equal(result.roundDetails[0].attackerRemainingPower, Math.floor(SHIPS.smallCargo.attack * 1.2))
}))

test('all configured unit identities are accepted and cloned as ordinary result dictionaries', () => {
  const ships = Object.fromEntries(Object.values(ShipType).map(type => [type, 1]))
  const defense = Object.fromEntries(Object.values(DefenseType).map(type => [type, 1]))
  const result = expectSuccess(battle({ attacker: { ships: {} }, defender: { ships, defense } }))
  assert.equal(result.winner, 'defender')
  assert.deepEqual(result.defenderRemaining, { fleet: ships, defense })
  assert.equal(Object.getPrototypeOf(result.defenderRemaining.fleet), Object.prototype)
  assert.equal(Object.getPrototypeOf(result.defenderRemaining.defense), Object.prototype)
})

test('plunder keeps half of all stored resources and ignores derived energy balance', () => {
  const request = plunder({ defenderResources: resources({ metal: 1000, crystal: 400, deuterium: 500, darkMatter: 108, energy: -50 }) })
  const original = structuredClone(request)
  assert.deepEqual(expectSuccess(request), resources({ metal: 500, crystal: 200, deuterium: 250, darkMatter: 54 }))
  assert.deepEqual(request, original)
})

test('plunder remains limited by surviving cargo capacity', () => {
  const result = expectSuccess(plunder({ defenderResources: resources({ metal: 20000, crystal: 20000, deuterium: 20000, darkMatter: 20000 }), attackerFleet: { smallCargo: 1 } }))
  assert.deepEqual(result, resources({ metal: 1250, crystal: 1250, deuterium: 1250, darkMatter: 1250 }))
})

test('empty plunder inputs and zero quantities produce finite zero resources', () => {
  assert.deepEqual(expectSuccess(plunder({ attackerFleet: {} })), resources())
  assert.deepEqual(expectSuccess(plunder({ attackerFleet: { largeCargo: 0 } })), resources())
})

test('debris includes attacker ships, defender ships and defense at the existing 30 percent rate', () => {
  const request = debris({ attackerLosses: { lightFighter: 2 }, defenderLosses: { fleet: { largeCargo: 1 }, defense: { rocketLauncher: 3 } } })
  const original = structuredClone(request)
  const result = expectSuccess(request)
  assert.deepEqual(result, resources({ metal: 5400, crystal: 2400 }))
  assert.equal(result.metal, Math.floor((SHIPS.lightFighter.cost.metal * 2 + SHIPS.largeCargo.cost.metal + DEFENSES.rocketLauncher.cost.metal * 3) * 0.3))
  assert.deepEqual(request, original)
})

test('zero loss debris is finite and the worker continues after rejected messages', () => {
  expectError(battle({ maxRounds: Infinity }))
  assert.deepEqual(expectSuccess(debris()), resources())
  assert.deepEqual(expectSuccess(debris({ attackerLosses: { lightFighter: 0 } })), resources())
})
