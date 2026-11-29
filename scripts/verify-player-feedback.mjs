import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp, computed, reactive } from 'vue'
import { createPinia } from 'pinia'
import { renderToString } from '@vue/server-renderer'

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} } })
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom',
  plugins: [vue()], server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } }
})
after(async () => {
  await server.close()
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else delete globalThis.localStorage
})
const { filterNPCMessages, getMessagePage } = await server.ssrLoadModule('/src/logic/messageLogic.ts')
const { countWaitingItems } = await server.ssrLoadModule('/src/logic/queueDisplayLogic.ts')
const { default: WaitingQueueButton } = await server.ssrLoadModule('/src/components/common/WaitingQueueButton.vue')
const { default: UpgradeRequirements } = await server.ssrLoadModule('/src/components/common/UpgradeRequirements.vue')
const { useUniverseStore } = await server.ssrLoadModule('/src/stores/universeStore.ts')

test('a cleared universe stays cleared after persistence, while a new universe generates once', () => {
  const universe = useUniverseStore(createPinia())
  let generations = 0
  universe.ensureNPCPlanetsGenerated(() => { generations++ })
  assert.equal(generations, 1)
  assert.equal(universe.npcPlanetsGenerated, true)
  const restored = useUniverseStore(createPinia())
  restored.$patch(JSON.parse(JSON.stringify(universe.$state)))
  restored.ensureNPCPlanetsGenerated(() => { generations++ })
  assert.equal(generations, 1)
  assert.deepEqual(restored.planets, {})
  const legacyNPCWorld = useUniverseStore(createPinia())
  legacyNPCWorld.ensureNPCPlanetsGenerated(() => { generations++ }, true)
  assert.equal(generations, 1)
  assert.equal(legacyNPCWorld.npcPlanetsGenerated, true)
})

test('successive battles add debris without erasing earlier uncollected resources', () => {
  const universe = useUniverseStore(createPinia())
  const first = { id: 'debris_1_1_2', position: { galaxy: 1, system: 1, position: 2 }, resources: { metal: 70, crystal: 40 }, createdAt: 10, expiresAt: 100 }
  universe.addDebrisField(first)
  universe.addDebrisField({ ...first, resources: { metal: 30, crystal: 20 }, createdAt: 20, expiresAt: 200 })
  assert.deepEqual(universe.debrisFields[first.id].resources, { metal: 100, crystal: 60 })
  assert.equal(universe.debrisFields[first.id].createdAt, 10)
  assert.equal(universe.debrisFields[first.id].expiresAt, 200)
  assert.deepEqual(first.resources, { metal: 70, crystal: 40 })
})

test('trade floods cannot push invitations and activity out of the important inbox', () => {
  const invitation = { type: 'jointAttack', id: 'invitation', timestamp: 1 }
  const activity = { type: 'activity', id: 'activity', timestamp: 2 }
  const trades = Array.from({ length: 100 }, (_, index) => ({ type: 'trade', id: `trade-${index}`, timestamp: 1000 - index }))
  const items = Object.freeze([...trades, activity, invitation].map(Object.freeze))
  const important = filterNPCMessages(items, 'important')
  assert.deepEqual(getMessagePage(important, 1, 10), [activity, invitation])
  assert.equal(filterNPCMessages(items, 'trade').length, 100)
  assert.deepEqual(filterNPCMessages(items, 'all'), items)
  assert.equal(important[1], invitation)
  assert.equal(items.length, 102)
})

test('waiting count follows additions and removals, and stays scoped to each card and queue', () => {
  const queue = reactive([])
  const count = computed(() => countWaitingItems(queue, 'building', 'metalMine'))
  assert.equal(count.value, 0)
  queue.push({ type: 'building', itemType: 'metalMine' }, { type: 'building', itemType: 'metalMine' }, { type: 'building', itemType: 'crystalMine' }, { type: 'demolish', itemType: 'metalMine' })
  assert.equal(count.value, 2)
  queue.splice(0, 1)
  assert.equal(count.value, 1)
  assert.equal(countWaitingItems(undefined, 'technology', 'darkMatterTechnology'), 0)
  assert.equal(countWaitingItems([], 'ship', 'largeCargo'), 0)
})

test('full queues keep the existing per-card count visible with a disabled add action', async () => {
  const queue = [{ type: 'building', itemType: 'metalMine' }, { type: 'building', itemType: 'metalMine' }]
  const app = createSSRApp(WaitingQueueButton, { queue, queueType: 'building', itemType: 'metalMine', canAdd: false })
  app.use(createPinia())
  const html = await renderToString(app)
  const button = JSDOM.fragment(html).querySelector('button')
  assert.ok(button)
  assert.equal(button.disabled, true)
  assert.match(button.getAttribute('aria-label') || '', /已等待 2 项/)
  const countBadge = button.querySelector('[aria-live="polite"]')
  assert.ok(countBadge)
  assert.equal(countBadge.textContent, '2')
})

test('upgrade requirements show the target level and both required and current levels', async () => {
  const app = createSSRApp(UpgradeRequirements, { targetLevel: 12, requirements: [{ name: '暗物质收集器', requiredLevel: 15, currentLevel: 14, met: false }] })
  app.use(createPinia())
  const html = await renderToString(app)
  assert.match(html, /升至 Lv 12 的条件/)
  assert.ok(html.includes('暗物质收集器 Lv 15 (当前: Lv 14)'))
})

test('new feedback labels exist in all supported languages', async () => {
  for (const locale of ['zh-CN', 'zh-TW', 'en', 'de', 'ru', 'ko', 'ja', 'es-LA']) {
    const { default: messages } = await server.ssrLoadModule(`/src/locales/${locale}.ts`)
    for (const key of ['common.nextLevelRequirements', 'common.upgradeRequirements', 'queue.waitingCount', 'messagesView.importantNPCMessages', 'messagesView.tradeNPCMessages', 'messagesView.allNPCMessages', 'messagesView.noNPCMessagesInCategory', 'resources.depositEfficiency', 'shipyardView.scrapCapacityHint']) {
      assert.equal(typeof key.split('.').reduce((value, part) => value?.[part], messages), 'string', `${locale}: ${key}`)
    }
  }
})
