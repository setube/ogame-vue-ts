import type { WaitingQueueItem } from '@/types/game'

/** Count waiting tasks for this card, without mixing in active work or other item types. */
export const countWaitingItems = (
  queue: readonly WaitingQueueItem[] | undefined,
  type: WaitingQueueItem['type'],
  itemType: WaitingQueueItem['itemType']
): number => (queue || []).filter(item => item.type === type && item.itemType === itemType).length
