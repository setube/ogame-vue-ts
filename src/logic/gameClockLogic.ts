import type { BuildQueueItem, DebrisField, FleetMission, NPC, Planet, Player } from '@/types/game'

interface ClockState {
  gameTime?: number
  player?: Player
}
interface CompanionTimers {
  growthClocks?: Record<string, number>
  debrisFields?: Record<string, DebrisField>
}
const validTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 8640000000000000
const CLOCK_JUMP_TOLERANCE = 60_000

/** Rebase operational clocks only. Reports/messages retain their original historical timestamps. */
const shiftActiveTimers = (
  state: ClockState,
  npcs: NPC[],
  universe: Record<string, Planet>,
  delta: number,
  companions: CompanionTimers
): void => {
  const visited = new Set<object>()
  const shift = <T extends object>(record: T, keys: (keyof T)[]) => {
    if (visited.has(record)) return
    visited.add(record)
    for (const key of keys) {
      const value = record[key]
      if (validTime(value) && Number.isFinite(value + delta)) Object.assign(record, { [key]: Math.max(1, value + delta) })
    }
  }
  const queues = (queue?: BuildQueueItem[]) => queue?.forEach(item => shift(item, ['startTime', 'endTime']))
  const missions = (fleet?: FleetMission[]) =>
    fleet?.forEach(mission => {
      if (mission.status === 'outbound' || mission.status === 'returning') shift(mission, ['departureTime', 'arrivalTime', 'returnTime'])
    })
  const planetTimers = (planet: Planet) => {
    shift(planet, ['lastUpdate', 'jumpGateLastUsed'])
    queues(planet.buildQueue)
  }
  state.player?.planets.forEach(planetTimers)
  Object.values(universe).forEach(planetTimers)
  if (state.player) {
    const player = state.player
    queues(player.researchQueue)
    missions(player.fleetMissions)
    player.missileAttacks?.forEach(attack => {
      if (attack.status === 'flying') shift(attack, ['launchTime', 'arrivalTime'])
    })
    Object.values(player.officers || {}).forEach(officer => {
      if (officer.active) shift(officer, ['hiredAt', 'expiresAt'])
    })
    player.incomingFleetAlerts?.forEach(alert => shift(alert, ['arrivalTime']))
    player.giftNotifications?.forEach(gift => shift(gift, ['expiresAt']))
    player.tradeOffers?.forEach(offer => {
      if (offer.status === 'pending') shift(offer, ['expiresAt'])
    })
    player.jointAttackInvites?.forEach(invite => {
      if (invite.status === 'pending') shift(invite, ['expiresAt'])
    })
  }
  npcs.forEach(npc => {
    shift(npc, ['lastSpyTime', 'lastAttackTime', 'alertUntil'])
    // These optional cooldowns are written by the NPC behavior module.
    for (const key of [
      'lastGiftTime',
      'lastDefendTime',
      'lastGrowthCheck',
      'lastHarassTime',
      'lastSiegeTime',
      'lastTradeOfferTime',
      'lastSwingCheck',
      'lastIntelShareTime',
      'lastJointAttackInvite',
      'lastAidTime',
      'lastMutualDefenseTime',
      'lastResourceShareTime'
    ]) {
      const record = npc as unknown as Record<string, unknown>
      const value = record[key]
      if (validTime(value)) record[key] = Math.max(1, value + delta)
    }
    Object.values(npc.attackedBy || {}).forEach(record => shift(record, ['lastAttackTime']))
    npc.planets?.forEach(planetTimers)
    missions(npc.fleetMissions)
  })
  for (const [key, value] of Object.entries(companions.growthClocks || {})) {
    if (validTime(value)) companions.growthClocks![key] = Math.max(1, value + delta)
  }
  Object.values(companions.debrisFields || {}).forEach(field => shift(field, ['expiresAt']))
}

/** A backwards wall clock is distinguishable on restart; positive offline time remains intact. */
export const repairSavedGameClock = (
  state: ClockState,
  npcs: NPC[] = [],
  universe: Record<string, Planet> = {},
  now = Date.now(),
  companions: CompanionTimers = {}
): boolean => {
  if (!validTime(now)) return false
  let changed = false
  if (validTime(state.gameTime) && state.gameTime - now > CLOCK_JUMP_TOLERANCE) {
    shiftActiveTimers(state, npcs, universe, now - state.gameTime, companions)
    state.gameTime = now
    changed = true
  } else if (!validTime(state.gameTime)) {
    state.gameTime = now
    changed = true
  }
  const allPlanets = [...(state.player?.planets || []), ...npcs.flatMap(npc => npc.planets || []), ...Object.values(universe)]
  for (const planet of allPlanets) {
    if (!validTime(planet.lastUpdate) || planet.lastUpdate > now) {
      planet.lastUpdate = now
      changed = true
    }
  }
  return changed
}

/** Compare wall time with a monotonic observation while the app is active. */
export const createGameClock = (getCompanions: () => CompanionTimers = () => ({})) => {
  let previousWall: number | undefined
  let previousMonotonic: number | undefined
  let resumed = false
  const onVisibility = () => {
    resumed = true
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
  return {
    read(
      state: ClockState,
      npcs: NPC[] = [],
      universe: Record<string, Planet> = {},
      wall = Date.now(),
      monotonic = performance.now()
    ): number {
      if (!validTime(wall)) return validTime(previousWall) ? previousWall : validTime(state.gameTime) ? state.gameTime : 1
      if (previousWall === undefined) repairSavedGameClock(state, npcs, universe, wall, getCompanions())
      else if (!resumed && previousMonotonic !== undefined && Number.isFinite(monotonic) && monotonic >= previousMonotonic) {
        const discrepancy = wall - previousWall - (monotonic - previousMonotonic)
        if (Math.abs(discrepancy) > CLOCK_JUMP_TOLERANCE) shiftActiveTimers(state, npcs, universe, discrepancy, getCompanions())
      } else if (wall < previousWall) repairSavedGameClock(state, npcs, universe, wall, getCompanions())
      previousWall = wall
      previousMonotonic = monotonic
      resumed = false
      state.gameTime = wall
      return wall
    },
    dispose() {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }
}
