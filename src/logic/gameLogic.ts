import type { Planet, Player, Officer } from '@/types/game'
import type { BuildQueueItem, TechnologyType } from '@/types/game'
import type { OfficerType } from '@/types/game'
import { createFactoryAccount } from './factory/account'

/**
 * 玩家初始化与位置工具。
 * 工厂版下旧建造/研究/军官/舰队推进已退役，这里只保留新存档所需的最小状态。
 */
export const initializePlayer = (playerId: string, playerName: string = 'Commander'): Player => {
  return {
    id: playerId,
    name: playerName,
    cycle: 1,
    planets: [],
    technologies: {} as Record<TechnologyType, number>,
    factory: createFactoryAccount(),
    officers: {} as Record<OfficerType, Officer>,
    researchQueue: [] as BuildQueueItem[],
    waitingResearchQueue: [],
    fleetMissions: [],
    missileAttacks: [],
    points: 0
  }
}

/** 检查是否需要初始化游戏 */
export const shouldInitializeGame = (planets: Planet[]): boolean => planets.length === 0

/** 生成星系位置列表（工厂版星图不使用旧行星槽位） */
export const generateSystemPositions = (
  _galaxy: number,
  _system: number,
  count: number = 10
): Array<{ position: number; planet: Planet | null }> =>
  Array.from({ length: count }, (_, index) => ({ position: index + 1, planet: null }))

/** 生成随机星球位置 */
export const generateRandomPosition = (): { galaxy: number; system: number; position: number } => ({
  galaxy: Math.floor(Math.random() * 9) + 1,
  system: Math.floor(Math.random() * 10) + 1,
  position: Math.floor(Math.random() * 10) + 1
})

/** 生成位置键 */
export const generatePositionKey = (galaxy: number, system: number, position: number): string =>
  `${galaxy}:${system}:${position}`
