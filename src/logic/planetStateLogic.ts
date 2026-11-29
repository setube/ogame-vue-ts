import type { FleetMission, NPC, Planet, Player, Position } from '@/types/game'
import { BuildingType, DefenseType, MissionType, ShipType } from '@/types/game'
import { FLEET_STORAGE_CONFIG, MOON_CONFIG, PLANET_CONFIG } from '@/config/gameConfig'

export const hasPlanetPosition = (position: Position | undefined): position is Position =>
  !!position &&
  ['galaxy', 'system', 'position'].every(
    key => Number.isSafeInteger(position[key as keyof Position]) && position[key as keyof Position] > 0
  )

const samePosition = (left: Position | undefined, right: Position | undefined): boolean =>
  hasPlanetPosition(left) &&
  hasPlanetPosition(right) &&
  left.galaxy === right.galaxy &&
  left.system === right.system &&
  left.position === right.position

/** Restore missing legacy fields without replacing valid resources, levels or queues. */
export const repairPlanetData = (planets: Planet[], now: number = Date.now(), relatedPlanets: Planet[] = planets): boolean => {
  let changed = false
  for (const planet of planets) {
    if (!hasPlanetPosition(planet.position)) {
      const parents = planet.isMoon
        ? relatedPlanets.filter(
            candidate =>
              !candidate.isMoon &&
              candidate.id === planet.parentPlanetId &&
              hasPlanetPosition(candidate.position) &&
              (!planet.ownerId || !candidate.ownerId || candidate.ownerId === planet.ownerId)
          )
        : []
      const parentPositions = new Set(
        parents.map(candidate => `${candidate.position.galaxy}:${candidate.position.system}:${candidate.position.position}`)
      )
      const parent = parentPositions.size === 1 ? parents[0] : undefined
      const position = parent?.position || planet.oreDeposits?.position
      if (hasPlanetPosition(position)) {
        planet.position = { ...position }
        changed = true
      }
    }
    for (const [field, keys] of [
      ['resources', ['metal', 'crystal', 'deuterium', 'darkMatter', 'energy']],
      ['buildings', Object.values(BuildingType)],
      ['fleet', Object.values(ShipType)],
      ['defense', Object.values(DefenseType)]
    ] as const) {
      if (!planet[field] || typeof planet[field] !== 'object' || Array.isArray(planet[field])) {
        Object.assign(planet, { [field]: {} })
        changed = true
      }
      const record = planet[field] as unknown as Record<string, unknown>
      for (const key of keys) {
        const value = record[key]
        if (typeof value !== 'number' || !Number.isFinite(value) || (key !== 'energy' && value < 0)) {
          // Numeric strings occur in hand-edited/legacy exports. null never means zero elapsed time.
          const parsed = typeof value === 'string' && value.trim() ? Number(value) : NaN
          record[key] = Number.isFinite(parsed) && (key === 'energy' || parsed >= 0) ? parsed : 0
          changed = true
        }
      }
    }
    for (const key of ['buildQueue', 'waitingBuildQueue'] as const) {
      if (!Array.isArray(planet[key])) {
        planet[key] = []
        changed = true
      }
    }
    if (!Number.isFinite(planet.lastUpdate) || planet.lastUpdate <= 0) {
      planet.lastUpdate = now
      changed = true
    }
    const maxSpace = planet.isMoon
      ? MOON_CONFIG.baseFields + planet.buildings[BuildingType.LunarBase] * MOON_CONFIG.lunarBaseFieldsBonus
      : PLANET_CONFIG.baseSize
    if ((planet.isMoon && planet.maxSpace !== maxSpace) || !Number.isFinite(planet.maxSpace) || planet.maxSpace <= 0) {
      planet.maxSpace = maxSpace
      changed = true
    }
    if (!Number.isFinite(planet.maxFleetStorage) || planet.maxFleetStorage <= 0) {
      planet.maxFleetStorage = FLEET_STORAGE_CONFIG.baseStorage
      changed = true
    }
    if (planet.isMoon && (!Number.isFinite(planet.diameter) || !planet.diameter || planet.diameter < MOON_CONFIG.minDiameter)) {
      planet.diameter = MOON_CONFIG.minDiameter
      changed = true
    }
  }
  return changed
}

export const getPlanetStorageKey = (planet: Planet): string =>
  `${planet.position.galaxy}:${planet.position.system}:${planet.position.position}${planet.isMoon ? ':moon' : ''}`

export const getParentPlanet = (moon: Planet, planets: Planet[]): Planet | undefined =>
  planets.find(planet => !planet.isMoon && planet.id === moon.parentPlanetId && samePosition(planet.position, moon.position))

export const getCurrentPlanet = (player: Player, planetId: string): Planet | undefined => {
  const ownedPlanets = player.planets.filter(planet => !planet.ownerId || planet.ownerId === player.id)
  const validPlanets = ownedPlanets.filter(planet => !planet.isMoon || getParentPlanet(planet, ownedPlanets))
  return validPlanets.find(planet => planet.id === planetId) || validPlanets.find(planet => !planet.isMoon) || validPlanets[0]
}

/** Match the target kind as well as its coordinates, including legacy moon missions. */
export const findMissionTargetPlanet = (mission: FleetMission, planets: Planet[]): Planet | undefined => {
  const targetById = planets.find(planet => planet.id === mission.targetPlanetId && samePosition(planet.position, mission.targetPosition))
  const targetIsMoon = mission.missionType === MissionType.Colonize ? false : (mission.targetIsMoon ?? targetById?.isMoon ?? false)
  if (targetById && !!targetById.isMoon === targetIsMoon) return targetById
  return planets.find(planet => samePosition(planet.position, mission.targetPosition) && !!planet.isMoon === targetIsMoon)
}

export const addGeneratedMoon = (moon: Planet, player: Player, npcs: NPC[], universePlanets: Record<string, Planet>): boolean => {
  const allPlanets = [...player.planets, ...Object.values(universePlanets), ...npcs.flatMap(npc => npc.planets)]
  const parent = getParentPlanet(moon, allPlanets)
  if (!parent || moon.ownerId !== parent.ownerId) return false

  if (moon.ownerId === player.id) {
    if (!player.planets.some(existing => existing.id === moon.id)) player.planets.push(moon)
  } else {
    const owner = npcs.find(npc => npc.id === moon.ownerId)
    if (owner && !owner.planets.some(existing => existing.id === moon.id)) owner.planets.push(moon)
    universePlanets[getPlanetStorageKey(moon)] = moon
  }
  return true
}

interface SavedPlanetState {
  player?: Player
  currentPlanetId?: string
}

/** Repair moons that older versions incorrectly added to the attacker's planet list. */
export const repairPlayerPlanetState = (
  state: SavedPlanetState,
  npcs: NPC[],
  universePlanets: Record<string, Planet>
): { gameChanged: boolean; npcsChanged: boolean; universeChanged: boolean } => {
  const result = {
    gameChanged: false,
    npcsChanged: false,
    universeChanged: false
  }
  const player = state.player
  if (!player?.planets) return result

  const ownedPlanets = player.planets.filter(planet => !planet.ownerId || planet.ownerId === player.id)
  const retainedPlanets: Planet[] = []
  for (const planet of player.planets) {
    if (!planet.isMoon) {
      retainedPlanets.push(planet)
      continue
    }

    if (planet.ownerId && planet.ownerId !== player.id) {
      const owner = npcs.find(npc => npc.id === planet.ownerId)
      const candidates = [...(owner?.planets || []), ...Object.values(universePlanets)]
      const parent = getParentPlanet(planet, candidates)
      if (parent && parent.ownerId === planet.ownerId) {
        if (owner && !owner.planets.some(existing => existing.id === planet.id)) {
          owner.planets.push(planet)
          result.npcsChanged = true
        }
        const key = getPlanetStorageKey(planet)
        if (universePlanets[key]?.id !== planet.id) {
          universePlanets[key] = planet
          result.universeChanged = true
        }
      }
      result.gameChanged = true
      continue
    }

    let parent = getParentPlanet(planet, ownedPlanets)
    if (!parent) {
      parent = ownedPlanets.find(candidate => !candidate.isMoon && samePosition(candidate.position, planet.position))
      if (parent) {
        planet.parentPlanetId = parent.id
        result.gameChanged = true
      }
    }
    if (parent) retainedPlanets.push(planet)
    else result.gameChanged = true
  }

  if (result.gameChanged) player.planets = retainedPlanets
  const currentPlanetId = getCurrentPlanet(player, state.currentPlanetId || '')?.id || ''
  if (state.currentPlanetId !== currentPlanetId) {
    state.currentPlanetId = currentPlanetId
    result.gameChanged = true
  }
  return result
}
