import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// NPC production imports persisted stores. Keep these checks isolated from saves.
const savedStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const storedValues = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  get length() { return storedValues.size },
  getItem: key => storedValues.get(String(key)) ?? null,
  setItem: (key, value) => storedValues.set(String(key), String(value)),
  removeItem: key => storedValues.delete(String(key)),
  clear: () => storedValues.clear(),
  key: index => [...storedValues.keys()][index] ?? null
} })

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } }
})
after(async () => {
  await server.close()
  if (savedStorage) Object.defineProperty(globalThis, 'localStorage', savedStorage)
  else delete globalThis.localStorage
})
const { clearNPCMessages, getMessagePage } = await server.ssrLoadModule('/src/logic/messageLogic.ts')
const { shouldNPCOfferTrade, addTradeOffer } = await server.ssrLoadModule('/src/logic/npcBehaviorLogic.ts')
const { DIPLOMATIC_CONFIG } = await server.ssrLoadModule('/src/config/gameConfig.ts')

const npcMessageKeys = [
  'npcActivityNotifications', 'giftNotifications', 'giftRejectedNotifications',
  'tradeOffers', 'intelReports', 'jointAttackInvites'
]
const mixedMessages = () => Array.from({ length: 27 }, (_, index) => ({
  id: `message-${index}`, type: npcMessageKeys[index % npcMessageKeys.length], timestamp: 1000 - index
}))
const playerWithMessages = () => ({
  id: 'player',
  name: 'Commander',
  planets: [{ id: 'home', resources: { metal: 5000, crystal: 3000, deuterium: 400, darkMatter: 30, energy: -10 }, fleet: { largeCargo: 3 } }],
  technologies: { weaponsTechnology: 5 },
  officers: {},
  researchQueue: [{ id: 'research' }],
  waitingResearchQueue: [],
  fleetMissions: [{ id: 'outbound-trade', status: 'outbound', resources: { metal: 50 }, fleet: { largeCargo: 1 } }],
  missileAttacks: [{ id: 'missile', status: 'flying' }],
  incomingFleetAlerts: [{ id: 'incoming' }],
  battleReports: [{ id: 'battle', read: false }],
  spyReports: [{ id: 'spy', read: false }],
  spiedNotifications: [{ id: 'spied', read: false }],
  missionReports: [{ id: 'transport', read: false }],
  diplomaticReports: [{ id: 'diplomatic', read: false }],
  aidNotifications: [{ id: 'aid', read: false }],
  allyDefenseNotifications: [{ id: 'defense', read: false }],
  attitudeChangeNotifications: [{ id: 'attitude', read: false }],
  achievementStats: { receivedResources: 50 },
  points: 100,
  ...Object.fromEntries(npcMessageKeys.map(key => [key, Array.from({ length: 14 }, (_, index) => ({
    id: `${key}-${index}`, read: index % 2 === 0, status: index % 3 === 0 ? 'accepted' : 'pending',
    expiresAt: index % 2 === 0 ? 0 : Number.MAX_SAFE_INTEGER, metadata: { npcId: 'npc' }
  }))]))
})

test('#48 mixed NPC messages paginate without truncating any category', () => {
  const items = mixedMessages()
  const pages = [1, 2, 3].map(page => getMessagePage(items, page, 10))
  assert.deepEqual(pages.map(page => page.length), [10, 10, 7])
  assert.deepEqual(pages.flat(), items)
})

test('#48 show-all returns every mixed message regardless of page selection', () => {
  const items = mixedMessages()
  for (const page of [1, 2, 30]) assert.deepEqual(getMessagePage(items, page, 10, true), items)
  const fullTradeInbox = Array.from({ length: 25 }, (_, index) => ({ id: `offer-${index}`, status: 'pending', expiresAt: index < 5 ? 2000 : 0 }))
  assert.equal(getMessagePage(fullTradeInbox, 1, 10, true).length, 25, 'five live offers must not hide the twenty archived offers')
})

test('#48 page helpers preserve item order and do not mutate readonly input', () => {
  const items = Object.freeze(mixedMessages().map(item => Object.freeze(item)))
  const page = getMessagePage(items, 2, 10)
  assert.deepEqual(page, items.slice(10, 20))
  assert.equal(page[0], items[10])
  const all = getMessagePage(items, 1, 10, true)
  assert.notEqual(all, items)
  all.pop()
  assert.equal(items.length, 27)
})

test('#48 an out-of-range page uses the final available page', () => {
  const items = mixedMessages()
  assert.deepEqual(getMessagePage(items, 99, 10), items.slice(20))
})

test('#48 deleting records while on a later page cannot leave a false empty inbox', () => {
  const items = mixedMessages().slice(0, 21)
  assert.equal(getMessagePage(items, 3, 10).length, 1)
  items.splice(18)
  assert.deepEqual(getMessagePage(items, 3, 10), items.slice(10))
  items.splice(8)
  assert.deepEqual(getMessagePage(items, 3, 10), items)
})

test('#48 non-positive and fractional page numbers are normalized', () => {
  const items = mixedMessages()
  for (const page of [0, -1, -100]) assert.deepEqual(getMessagePage(items, page, 10), items.slice(0, 10))
  assert.deepEqual(getMessagePage(items, 2.9, 10), items.slice(10, 20))
})

test('#48 malformed numeric page settings cannot produce a false empty inbox', () => {
  const items = mixedMessages()
  for (const page of [NaN, Infinity, -Infinity]) assert.deepEqual(getMessagePage(items, page, 10), items.slice(0, 10))
  for (const size of [0, -10, NaN, Infinity, -Infinity]) assert.deepEqual(getMessagePage(items, 1, size), items.slice(0, 1))
  assert.deepEqual(getMessagePage(items, 2, 10.9), items.slice(10, 20))
})

test('#48 empty inboxes and inboxes smaller than a page remain valid', () => {
  for (const showAll of [false, true]) assert.deepEqual(getMessagePage([], 99, 10, showAll), [])
  const items = mixedMessages().slice(0, 3)
  assert.deepEqual(getMessagePage(items, 4, 10), items)
})

test('#48 one clear removes every NPC message across all six categories and pages', () => {
  const player = playerWithMessages()
  assert.equal(npcMessageKeys.reduce((total, key) => total + player[key].length, 0), 84)
  clearNPCMessages(player)
  for (const key of npcMessageKeys) assert.deepEqual(player[key], [], key)
})

test('#48 clearing NPC messages preserves reports, missions, resources and other player state', () => {
  const player = playerWithMessages()
  const preservedEntries = Object.entries(player).filter(([key]) => !npcMessageKeys.includes(key))
  const preservedValues = structuredClone(Object.fromEntries(preservedEntries))
  clearNPCMessages(player)
  for (const [key, reference] of preservedEntries) {
    assert.equal(player[key], reference, `${key} must retain its reference`)
    assert.deepEqual(player[key], preservedValues[key], `${key} must retain its contents`)
  }
})

test('#48 clearing deletes messages without accepting, declining or settling their business state', () => {
  const player = playerWithMessages()
  const originalMessages = Object.fromEntries(npcMessageKeys.map(key => [key, player[key]]))
  const snapshots = structuredClone(originalMessages)
  clearNPCMessages(player)
  assert.deepEqual(originalMessages, snapshots, 'removed message objects and metadata must not be rewritten')
  for (const key of npcMessageKeys) assert.notEqual(player[key], originalMessages[key])
})

test('#48 old saves with absent optional NPC arrays can be cleared repeatedly', () => {
  const player = playerWithMessages()
  delete player.tradeOffers
  delete player.intelReports
  delete player.jointAttackInvites
  assert.doesNotThrow(() => clearNPCMessages(player))
  const cleared = structuredClone(player)
  assert.doesNotThrow(() => clearNPCMessages(player))
  assert.deepEqual(player, cleared)
  for (const key of npcMessageKeys) assert.deepEqual(player[key], [])
})

test('#48 clearing one inbox does not mutate another inbox sharing old message references', () => {
  const first = playerWithMessages()
  const second = { ...playerWithMessages(), tradeOffers: first.tradeOffers, intelReports: first.intelReports, jointAttackInvites: first.jointAttackInvites }
  const snapshot = structuredClone(second)
  clearNPCMessages(first)
  assert.deepEqual(second, snapshot)
})

const tradeOffer = (id, expiresAt) => ({
  id, npcId: 'trade-npc', npcName: 'Trader', timestamp: expiresAt - 1800000,
  offeredResources: { type: 'crystal', amount: 100 },
  requestedResources: { type: 'metal', amount: 165 },
  expiresAt, status: 'pending', read: false
})

test('#48 real trade production excludes expired history and honors live plus reserved limits', () => {
  const config = DIPLOMATIC_CONFIG.NEUTRAL_BEHAVIOR_CONFIG.TRADE
  assert.equal(config.MAX_PENDING_OFFERS, 5)
  const now = 10000000
  const player = playerWithMessages()
  const npc = {
    id: 'trade-npc',
    relations: { [player.id]: { status: 'neutral', reputation: 0 } },
    lastTradeOfferTime: now - config.CHECK_INTERVAL * 1000
  }
  const expired = Array.from({ length: 20 }, (_, index) => tradeOffer(`expired-${index}`, now - index))
  const active = Array.from({ length: 5 }, (_, index) => tradeOffer(`live-${index}`, now + index + 1))
  const snapshot = structuredClone({ expired, active, npc })
  const originalRandom = Math.random
  Math.random = () => 0
  try {
    player.tradeOffers = expired
    assert.equal(shouldNPCOfferTrade(npc, player, now), true, 'even expiresAt === now must free a live slot')
    player.tradeOffers = [...expired, ...active.slice(0, 4)]
    assert.equal(shouldNPCOfferTrade(npc, player, now), true, 'four live offers leave one slot despite twenty expired offers')
    assert.equal(shouldNPCOfferTrade(npc, player, now, 1), false, 'one reserved offer consumes the fifth slot')
    player.tradeOffers = [...expired, ...active]
    assert.equal(shouldNPCOfferTrade(npc, player, now), false, 'five live offers block another')
    player.tradeOffers = [...expired, ...active.slice(0, 3)]
    assert.equal(shouldNPCOfferTrade(npc, player, now, 1), true)
    assert.equal(shouldNPCOfferTrade(npc, player, now, 2), false)
    player.tradeOffers = []
    assert.equal(shouldNPCOfferTrade(npc, player, now, 5), false, 'batch reservations alone can fill all slots')
  } finally { Math.random = originalRandom }
  assert.deepEqual({ expired, active, npc }, snapshot, 'checking availability must not rewrite stored offers or NPC cooldowns')
})

test('#48 real trade retention preserves every live offer and trims only expired history to twenty', () => {
  const config = DIPLOMATIC_CONFIG.NEUTRAL_BEHAVIOR_CONFIG.TRADE
  assert.equal(config.MAX_EXPIRED_OFFERS, 20)
  const now = 10000000
  const player = playerWithMessages()
  // Preserve even an old save already above the production cap; retention is not admission.
  const active = Array.from({ length: 7 }, (_, index) => tradeOffer(`live-${index}`, now + index + 1))
  const expired = Array.from({ length: 27 }, (_, index) => tradeOffer(`expired-${index}`, now - index))
  const added = tradeOffer('new-live', now + 1000)
  const originalMessages = [...expired.slice(0, 12), ...active, ...expired.slice(12)]
  const snapshot = structuredClone([...originalMessages, added])
  player.tradeOffers = originalMessages

  addTradeOffer(player, added, now)

  const remainingLive = player.tradeOffers.filter(offer => offer.expiresAt > now)
  const remainingExpired = player.tradeOffers.filter(offer => offer.expiresAt <= now)
  assert.deepEqual(remainingLive, [...active, added])
  assert.deepEqual(remainingExpired, expired.slice(0, 20), 'retain the twenty most recently expired offers, including the boundary at now')
  assert.equal(player.tradeOffers.length, 28)
  for (const offer of [...active, added]) assert.equal(player.tradeOffers.includes(offer), true)
  assert.deepEqual(originalMessages, snapshot, 'retention may remove references but must not rewrite offer state')
})
