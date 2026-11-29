/**
 * 战斗模拟 Worker
 * 在独立线程中处理计算密集型的战斗模拟任务
 */
import { DefenseType } from '@/types/game'
import { simulateBattle, calculatePlunder, calculateDebrisField } from '@/utils/battleSimulator'
import type { WorkerRequest, WorkerResponseMessage, BattleSideData } from '@/types/worker'
import { WorkerMessageType } from '@/types/worker'
import { assert, assertFleetQuantities, assertRecord, assertResourceAmounts } from '@/utils/assert'

const defenseTypes = Object.values(DefenseType)
const knownDefenseTypes = new Set<string>(defenseTypes)

function assertDefenseQuantities(value: unknown, label: string): asserts value is Partial<Record<DefenseType, number>> {
  assertRecord(value, label)
  for (const [type, count] of Object.entries(value)) {
    assert(knownDefenseTypes.has(type), `${label} contains an unknown defense type: ${type}`)
    assert(
      typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
      `${label}.${type} must be a non-negative safe integer`
    )
  }
}

function assertBattleSide(value: unknown, label: string): asserts value is BattleSideData {
  assertRecord(value, label)
  assertFleetQuantities(value.ships, `${label}.ships`)
  if (value.defense !== undefined) assertDefenseQuantities(value.defense, `${label}.defense`)
  for (const key of ['weaponTech', 'shieldTech', 'armorTech']) {
    const level = value[key]
    assert(
      level === undefined || (typeof level === 'number' && Number.isSafeInteger(level) && level >= 0),
      `${label}.${key} must be a non-negative safe integer`
    )
  }
}

function assertWorkerRequest(value: unknown): asserts value is WorkerRequest {
  assertRecord(value, 'Worker request')
  assert(typeof value.id === 'string' && value.id.trim().length > 0, 'Worker request.id must be a non-empty string')
  assertRecord(value.payload, 'Worker request.payload')
  const payload = value.payload

  switch (value.type) {
    case WorkerMessageType.SIMULATE_BATTLE:
      assertBattleSide(payload.attacker, 'attacker')
      assertBattleSide(payload.defender, 'defender')
      // The application supports six-round battles and battle-to-finish (100).
      assert(
        payload.maxRounds === undefined || (
          typeof payload.maxRounds === 'number' &&
          Number.isSafeInteger(payload.maxRounds) &&
          payload.maxRounds > 0 &&
          payload.maxRounds <= 100
        ),
        'maxRounds must be an integer between 1 and 100'
      )
      break
    case WorkerMessageType.CALCULATE_PLUNDER:
      assertResourceAmounts(payload.defenderResources, 'defenderResources')
      assertFleetQuantities(payload.attackerFleet, 'attackerFleet')
      break
    case WorkerMessageType.CALCULATE_DEBRIS:
      assertFleetQuantities(payload.attackerLosses, 'attackerLosses')
      assertRecord(payload.defenderLosses, 'defenderLosses')
      assertFleetQuantities(payload.defenderLosses.fleet, 'defenderLosses.fleet')
      assertDefenseQuantities(payload.defenderLosses.defense, 'defenderLosses.defense')
      break
    default:
      throw new Error('Unknown worker request type')
  }
}

// ============================================================================
// Worker 消息处理
// ============================================================================

self.onmessage = (event: MessageEvent<unknown>) => {
  let id = ''
  try {
    // A DedicatedWorker receives messages from its creator, not Window origins.
    // Validate cloned data before reading task fields or starting a calculation.
    const request: unknown = event.data
    assertRecord(request, 'Worker request')
    if (typeof request.id === 'string') id = request.id
    assertWorkerRequest(request)
    let result: unknown

    switch (request.type) {
      case WorkerMessageType.SIMULATE_BATTLE: {
        const { attacker, defender, maxRounds = 6 } = request.payload
        result = simulateBattle(attacker, defender, maxRounds)
        break
      }

      case WorkerMessageType.CALCULATE_PLUNDER: {
        const { defenderResources, attackerFleet } = request.payload
        result = calculatePlunder(defenderResources, attackerFleet)
        break
      }

      case WorkerMessageType.CALCULATE_DEBRIS: {
        const { attackerLosses, defenderLosses } = request.payload
        result = calculateDebrisField(attackerLosses, defenderLosses)
        break
      }
    }

    // 发送成功响应
    const response: WorkerResponseMessage = {
      id,
      type: WorkerMessageType.SUCCESS,
      success: true,
      data: result
    }
    self.postMessage(response)
  } catch (error) {
    // 发送错误响应
    const response: WorkerResponseMessage = {
      id,
      type: WorkerMessageType.ERROR,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }
    self.postMessage(response)
  }
}
