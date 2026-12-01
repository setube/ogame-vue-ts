/**
 * 服务端存档（§14.4）
 *
 * 目录结构：
 *   data/world.json             全局：账号、市场、星门、残骸
 *   data/players/<id>.json      每个玩家一份（工厂 + 聊天等）
 *
 * 保存时只重写脏玩家；读取时合并全局与玩家分片。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseState, serializeState } from './state'
import type { ServerState } from './state'
import { createFactoryAccount, normalizeFactoryAccount } from '@/logic/factory/account'
import type { Player } from '@/types/game'

const playerFile = (playersDir: string, playerId: string): string =>
  join(playersDir, `${playerId.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`)

/** 原子写入（先写临时文件再重命名，避免写一半断电损坏） */
const writeAtomic = (file: string, content: string): void => {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, file)
}

/** 读取玩家分片；不存在或损坏时跳过 */
const loadPlayerShards = (playersDir: string): Record<string, Player> => {
  const players: Record<string, Player> = {}
  if (!existsSync(playersDir)) return players
  for (const file of readdirSync(playersDir)) {
    if (!file.endsWith('.json')) continue
    const path = join(playersDir, file)
    try {
      const player = JSON.parse(readFileSync(path, 'utf8')) as Player
      if (!player || typeof player !== 'object' || typeof player.id !== 'string') continue
      players[player.id] = player
    } catch (error) {
      console.error(`[persist] 读取玩家分片失败：${path}`, error)
    }
  }
  return players
}

/** 读取存档；不存在或损坏时返回 null */
export const loadWorld = (file: string): ServerState | null => {
  if (!existsSync(file)) return null
  try {
    const parsed = parseState(readFileSync(file, 'utf8'))
    if (!parsed) return null
    const playersDir = join(dirname(file), 'players')
    const shards = loadPlayerShards(playersDir)
    // 新格式以分片为准；兼容旧 world.json 内嵌 players
    parsed.players = { ...(parsed.players ?? {}), ...shards }
    for (const player of Object.values(parsed.players)) {
      if (!player.factory) player.factory = createFactoryAccount()
      else normalizeFactoryAccount(player.factory)
    }
    return parsed
  } catch (error) {
    console.error('[persist] 读取存档失败', error)
    return null
  }
}

/**
 * 原子写入存档。
 *
 * @param dirtyPlayerIds 需要重写的玩家；省略时重写全部玩家
 */
export const saveWorld = (file: string, state: ServerState, dirtyPlayerIds?: readonly string[]): boolean => {
  try {
    const dataDir = dirname(file)
    const playersDir = join(dataDir, 'players')
    mkdirSync(playersDir, { recursive: true })

    const { players, ...global } = state
    writeAtomic(file, serializeState({ ...global, players: {} } as ServerState))

    const ids = dirtyPlayerIds ?? Object.keys(players)
    for (const id of ids) {
      const player = players[id]
      if (player) writeAtomic(playerFile(playersDir, id), JSON.stringify(player))
    }
    return true
  } catch (error) {
    console.error('[persist] 写入存档失败', error)
    return false
  }
}
