/**
 * 服务端入口
 *
 * 用法：
 *   pnpm build:server && node server-dist/main.js
 *
 * 环境变量：
 *   PORT=25122            监听端口
 *   HOST=0.0.0.0          监听地址
 *   STATIC_DIR=docs       前端构建产物目录
 *   DATA_DIR=data         存档目录（world.json）
 *   GAME_SPEED=1          游戏速度倍率
 *   NPC_COUNT=200         新建世界时的 NPC 星球数（已废弃，NPC 已下线）
 *   VISIBILITY=public     public | full
 *   LOCALE=zh-CN          默认语言
 *   COMMAND_RATE_LIMIT=30       每秒每人命令上限
 *   TICK_MS=1000          tick 间隔
 *   AUTOSAVE_MS=30000     自动存档间隔
 */
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import type { Locale } from '@/locales'
import { startServer } from './app'
import { setRouteMode } from '@/config/routeMode'
import type { VisibilityMode } from '@/core/protocol'

const env = process.env
// 航线距离口径：legacy（默认）/ v2（方案 C）
setRouteMode(env.ROUTE_DISTANCE_MODE)

const num = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const lanAddress = (): string => {
  const nets = networkInterfaces()
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address
    }
  }
  return 'localhost'
}

const port = num(env.PORT, 25122)
const visibility = (env.VISIBILITY === 'full' ? 'full' : 'public') as VisibilityMode

const running = await startServer({
  port,
  host: env.HOST ?? '0.0.0.0',
  staticDir: resolve(env.STATIC_DIR ?? 'docs'),
  dataDir: resolve(env.DATA_DIR ?? 'data'),
  visibility,
  gameSpeed: num(env.GAME_SPEED, 1),
  locale: (env.LOCALE ?? 'zh-CN') as Locale,
  commandRateLimit: num(env.COMMAND_RATE_LIMIT, 30),
  tickMs: num(env.TICK_MS, 1000),
  autosaveMs: num(env.AUTOSAVE_MS, 30_000)
})

console.log('=======================================')
console.log('Factorio Vue TS 联机服务已启动')
console.log(`本地访问:   http://localhost:${running.port}`)
console.log(`局域网访问: http://${lanAddress()}:${running.port}`)
console.log(`WebSocket:  ws://localhost:${running.port}/ws`)
console.log(`健康检查:   http://localhost:${running.port}/health`)
console.log(`可见性模式: ${visibility}`)
console.log('=======================================')

let shuttingDown = false
const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`\n[server] 收到 ${signal}，正在保存并退出…`)
  try {
    await running.close()
  } finally {
    process.exit(0)
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
