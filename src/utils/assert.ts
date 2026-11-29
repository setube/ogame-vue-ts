import { ShipType, type Fleet, type Position, type Resources } from '@/types/game'

/** A violated internal contract, rather than an expected game-rule failure. */
export class InvariantError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvariantError'
  }
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvariantError(message)
}

export function assertFiniteNumber(value: unknown, label: string): asserts value is number {
  assert(typeof value === 'number' && Number.isFinite(value), `${label} must be a finite number`)
}

export function assertNonNegativeNumber(value: unknown, label: string): asserts value is number {
  assertFiniteNumber(value, label)
  assert(value >= 0, `${label} must not be negative`)
}

export function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  assert(typeof value === 'object' && value !== null && !Array.isArray(value), `${label} must be an object`)
}

const resourceKeys = ['metal', 'crystal', 'deuterium', 'darkMatter'] as const
type ResourceAmounts = Pick<Resources, typeof resourceKeys[number]>

/** Energy is a derived balance and may be negative; it is not stored cargo. */
export function assertResourceAmounts(value: unknown, label: string): asserts value is ResourceAmounts {
  assertRecord(value, label)
  for (const key of resourceKeys) assertNonNegativeNumber(value[key], `${label}.${key}`)
}

const shipTypes = new Set<string>(Object.values(ShipType))

export function assertFleetQuantities(value: unknown, label: string, requireShips = false): asserts value is Partial<Fleet> {
  assertRecord(value, label)
  let hasShips = false
  for (const [type, count] of Object.entries(value)) {
    assert(shipTypes.has(type), `${label} contains an unknown ship type: ${type}`)
    assert(typeof count === 'number' && Number.isSafeInteger(count) && count >= 0, `${label}.${type} must be a non-negative safe integer`)
    if (count > 0) hasShips = true
  }
  assert(!requireShips || hasShips, `${label} must contain at least one ship`)
}

export function assertPosition(value: unknown, label: string): asserts value is Position {
  assertRecord(value, label)
  for (const key of ['galaxy', 'system', 'position']) {
    const coordinate = value[key]
    assert(typeof coordinate === 'number' && Number.isSafeInteger(coordinate) && coordinate > 0, `${label}.${key} must be a positive safe integer`)
  }
}
