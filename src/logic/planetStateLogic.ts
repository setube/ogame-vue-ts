import type { FleetMission, NPC, Planet, Player, Position } from '@/types/game'
import { MissionType } from '@/types/game'

const samePosition = (left: Position, right: Position): boolean =>
  left.galaxy === right.galaxy && left.system === right.system && left.position === right.position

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
  const result = { gameChanged: false, npcsChanged: false, universeChanged: false }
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
