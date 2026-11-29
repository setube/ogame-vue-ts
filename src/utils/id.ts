/**
 * 统一生成带前缀的业务ID
 * 便于后续集中调整ID规则
 */
let sequence = 0

export const generateId = (prefix: string): string => {
  const timestamp = Date.now()
  // Offline fleets can resolve within one millisecond; clock rollback must not reuse IDs.
  sequence += 1
  const entropy = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2, 9)
  return `${prefix}_${timestamp}_${entropy}_${sequence.toString(36)}`
}
