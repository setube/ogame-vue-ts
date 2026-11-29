import type { Player } from '@/types/game'

/** Delete the six NPC inbox categories without accepting or rejecting their contents. */
export const clearNPCMessages = (player: Player): void => {
  player.npcActivityNotifications = []
  player.giftNotifications = []
  player.giftRejectedNotifications = []
  player.tradeOffers = []
  player.intelReports = []
  player.jointAttackInvites = []
}

/** Keep a shrinking inbox on its last available page, or return the entire inbox. */
export const getMessagePage = <T>(items: readonly T[], page: number, pageSize: number, showAll = false): T[] => {
  if (showAll) return [...items]

  const size = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 1
  const totalPages = Math.max(1, Math.ceil(items.length / size))
  const currentPage = Number.isFinite(page) ? Math.min(totalPages, Math.max(1, Math.floor(page))) : 1
  const start = (currentPage - 1) * size
  return items.slice(start, start + size)
}
