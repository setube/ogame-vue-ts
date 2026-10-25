<template>
  <div ref="barRef" class="flex min-w-0 flex-1 items-center gap-2">
    <div class="resource-bar flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2">
      <template v-for="id in visibleMaterials" :key="id">
        <button
          v-if="isPowerPin(id)"
          type="button"
          class="flex shrink-0 items-center gap-1 rounded-md border border-border/60 bg-muted/30 px-1.5 py-1 text-left transition-colors hover:bg-muted/70 sm:gap-1.5 sm:px-2"
          :title="`${powerItem(id).label}：已用 ${formatPower(powerItem(id).used)} / 装机 ${formatPower(powerItem(id).installed)}`"
          @click="expanded = true"
        >
          <Zap class="h-4 w-4 shrink-0" :class="powerItem(id).color" />
          <div class="min-w-0 leading-tight">
            <p class="hidden max-w-20 truncate text-[10px] text-muted-foreground sm:block">{{ powerItem(id).label }}</p>
            <p class="max-w-16 truncate text-[11px] font-medium tabular-nums sm:max-w-24 sm:text-xs">
              {{ formatPower(powerItem(id).used) }}/{{ formatPower(powerItem(id).installed) }}
            </p>
          </div>
        </button>
        <button
          v-else
          type="button"
          class="flex shrink-0 items-center gap-1 rounded-md border border-border/60 bg-muted/30 px-1.5 py-1 text-left transition-colors hover:bg-muted/70 sm:gap-1.5 sm:px-2"
          :title="`${MATERIALS[id].name} · 点击展开全部资源`"
          @click="expanded = true"
        >
          <FactoryIcon :id="id" size="md" />
          <div class="min-w-0 leading-tight">
            <p class="hidden max-w-20 truncate text-[10px] text-muted-foreground sm:block">{{ MATERIALS[id].name }}</p>
            <p class="max-w-16 truncate text-[11px] font-medium tabular-nums sm:max-w-24 sm:text-xs">
              {{ formatNumber(amountOf(id)) }}
            </p>
          </div>
        </button>
      </template>

      <button
        v-if="hiddenCount > 0"
        type="button"
        class="shrink-0 rounded-md border border-dashed border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted"
        :title="`还有 ${hiddenCount} 种置顶资源，点击展开`"
        @click="expanded = true"
      >
        +{{ hiddenCount }}
      </button>
    </div>

    <Button
      variant="ghost"
      size="icon"
      class="h-8 w-8 shrink-0"
      :title="expanded ? '收起资源栏' : '展开全部资源'"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <ChevronUp v-if="expanded" class="h-4 w-4" />
      <ChevronDown v-else class="h-4 w-4" />
    </Button>

    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-2"
    >
      <div
        v-if="expanded"
        class="fixed left-0 right-0 z-50 border-b bg-card shadow-xl"
        :class="sidebarOpen ? 'md:left-[var(--sidebar-width)]' : 'md:left-[var(--sidebar-width-icon)]'"
        style="top: 60px"
      >
          <div class="max-h-[calc(100vh-80px)] overflow-y-auto p-4 sm:p-5">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h3 class="text-sm font-semibold">资源总览</h3>
                <Badge variant="secondary" class="text-[10px]">已置顶 {{ pinned.length }}</Badge>
                <span class="text-[11px] text-muted-foreground">点击任意资源星标可置顶 / 取消</span>
              </div>
              <div class="flex items-center gap-1.5">
                <Button variant="ghost" size="sm" class="h-7 gap-1 px-2 text-[11px]" @click="resetPins">
                  <RotateCcw class="h-3.5 w-3.5" />
                  恢复默认
                </Button>
                <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[11px]" @click="expanded = false">
                  <X class="h-3.5 w-3.5" />
                  收起
                </Button>
              </div>
            </div>

            <div v-if="pinned.length" class="mb-4">
              <div class="mb-1.5 text-[11px] font-medium text-muted-foreground">置顶顺序（从上到下展示）</div>
              <div class="flex flex-wrap gap-1.5">
                <div
                  v-for="(id, index) in pinned"
                  :key="id"
                  class="flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-1.5 py-1"
                >
                  <FactoryIcon v-if="!isPowerPin(id)" :id="id" size="sm" />
                  <Zap v-else class="h-3.5 w-3.5" :class="powerItem(id).color" />
                  <span class="text-[11px]">{{ isPowerPin(id) ? powerItem(id).label : MATERIALS[id].name }}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="h-5 w-5"
                    :disabled="index === 0"
                    title="上移"
                    @click="movePin(index, -1)"
                  >
                    <ArrowUp class="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="h-5 w-5"
                    :disabled="index === pinned.length - 1"
                    title="下移"
                    @click="movePin(index, 1)"
                  >
                    <ArrowDown class="h-3 w-3" />
                  </Button>
                  <Button variant="ghost" size="icon-sm" class="h-5 w-5 text-muted-foreground" title="取消置顶" @click="togglePin(id)">
                    <X class="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
            <div v-else class="mb-4 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              还没有置顶资源。未置顶时收起栏会使用默认资源；点击下方星标即可置顶。
            </div>

            <div class="sticky top-0 z-10 mb-3 flex items-center gap-2 bg-card py-1">
              <div class="relative min-w-48 flex-1 sm:max-w-xs">
                <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input v-model="search" placeholder="搜索资源名称…" class="h-8 pl-8 text-xs" />
              </div>
              <span class="text-[11px] text-muted-foreground">{{ filteredGroups.reduce((sum, group) => sum + group.items.length, 0) + filteredPower.length }} 种</span>
            </div>

            <div v-if="filteredGroups.length || filteredPower.length" class="space-y-4">
              <div v-for="group in filteredGroups" :key="group.tier">
                <div class="mb-1.5 flex items-center gap-2">
                  <h4 class="text-xs font-medium">{{ TIER_LABEL[group.tier] }}</h4>
                  <span class="text-[10px] text-muted-foreground">{{ group.items.length }} 种</span>
                </div>
                <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  <button
                    v-for="id in group.items"
                    :key="id"
                    type="button"
                    class="flex min-w-0 items-center gap-1.5 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70"
                    :class="isPinned(id) ? 'border-primary/40 bg-primary/5' : 'border-border/60 bg-muted/20'"
                    :title="`${MATERIALS[id].name}：${formatNumber(amountOf(id))}`"
                    @click="togglePin(id)"
                  >
                    <FactoryIcon :id="id" size="md" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[11px] font-medium">{{ MATERIALS[id].name }}</span>
                      <span class="block truncate text-[10px] tabular-nums text-muted-foreground">{{ formatNumber(amountOf(id)) }}</span>
                    </span>
                    <Star
                      class="h-3.5 w-3.5 shrink-0"
                      :class="isPinned(id) ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/40'"
                    />
                  </button>
                </div>

                <div v-if="group.tier === 'T0' && filteredPower.length" class="mt-3">
                  <div class="mb-1.5 flex items-center gap-2">
                    <h4 class="text-xs font-medium">电力</h4>
                    <span class="text-[10px] text-muted-foreground">{{ filteredPower.length }} 种 · 点击星标置顶</span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                    <button
                      v-for="item in filteredPower"
                      :key="item.id"
                      type="button"
                      class="flex min-w-0 items-center gap-1.5 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70"
                      :class="isPinned(item.id) ? 'border-primary/40 bg-primary/5' : 'border-border/60 bg-muted/20'"
                      :title="`${item.label}：已用 ${formatPower(item.used)} / 装机 ${formatPower(item.installed)}`"
                      @click="togglePin(item.id)"
                    >
                      <Zap class="h-4 w-4 shrink-0" :class="item.color" />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-[11px] font-medium">{{ item.label }}</span>
                        <span class="block truncate text-[10px] tabular-nums text-muted-foreground">{{ formatPower(item.used) }} / {{ formatPower(item.installed) }}</span>
                      </span>
                      <Star class="h-3.5 w-3.5 shrink-0" :class="isPinned(item.id) ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/40'" />
                    </button>
                  </div>
                </div>
              </div>

              <div v-if="filteredPower.length && !filteredGroups.some(group => group.tier === 'T0')" class="mt-4">
                <div class="mb-1.5 flex items-center gap-2">
                  <h4 class="text-xs font-medium">电力</h4>
                  <span class="text-[10px] text-muted-foreground">{{ filteredPower.length }} 种 · 点击星标置顶</span>
                </div>
                <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  <button
                    v-for="item in filteredPower"
                    :key="item.id"
                    type="button"
                    class="flex min-w-0 items-center gap-1.5 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70"
                    :class="isPinned(item.id) ? 'border-primary/40 bg-primary/5' : 'border-border/60 bg-muted/20'"
                    :title="`${item.label}：已用 ${formatPower(item.used)} / 装机 ${formatPower(item.installed)}`"
                    @click="togglePin(item.id)"
                  >
                    <Zap class="h-4 w-4 shrink-0" :class="item.color" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[11px] font-medium">{{ item.label }}</span>
                      <span class="block truncate text-[10px] tabular-nums text-muted-foreground">{{ formatPower(item.used) }} / {{ formatPower(item.installed) }}</span>
                    </span>
                    <Star class="h-3.5 w-3.5 shrink-0" :class="isPinned(item.id) ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/40'" />
                  </button>
                </div>
              </div>
            </div>
            <div v-else class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
              没有匹配的资源
            </div>
          </div>
        </div>
      </Transition>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { useRoute } from 'vue-router'
  import { useElementSize } from '@vueuse/core'
  import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, RotateCcw, Search, Star, X, Zap } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Badge } from '@/components/ui/badge'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { MATERIALS, MATERIAL_IDS, TIER_LABEL } from '@/config/factory/materials'
  import { useGameStore } from '@/stores/gameStore'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { formatNumber } from '@/utils/format'
  import type { MaterialId, MaterialTier, ResourcePinId } from '@/types/factory'

  defineProps<{ sidebarOpen?: boolean }>()

  const gameStore = useGameStore()
  const factoryStore = useFactoryStore()
  const route = useRoute()

  const DEFAULT_PINS: ResourcePinId[] = [
    'ironPlate', 'copperPlate', 'steel', 'circuit',
    'powerThermal', 'powerSolar', 'powerNuclear'
  ]
  const DEFAULT_FILL: MaterialId[] = [
    'ironPlate', 'copperPlate', 'steel', 'circuit',
    'ironOre', 'copperOre', 'coal', 'stone',
    'crudeOil', 'water', 'stoneBrick', 'solidFuel',
    'ironGear', 'pipe', 'plastic', 'sulfuricAcid',
    'battery', 'rocketPart', 'advancedCircuit', 'processingUnit'
  ]
  const PIN_STORAGE_KEY = 'ogame-vue-ts:resource-bar-pinned'
  const POWER_PIN_MIGRATION_KEY = 'ogame-vue-ts:resource-bar-power-pins-v1'

  function readSavedPins(): ResourcePinId[] | null {
    try {
      const raw = localStorage.getItem(PIN_STORAGE_KEY)
      if (!raw) return null
      const value = JSON.parse(raw) as unknown
      if (!Array.isArray(value)) return null
      return value.filter((id): id is ResourcePinId => typeof id === 'string' && (isPowerPin(id) || Boolean(MATERIALS[id as MaterialId])))
    } catch {
      return null
    }
  }

  function persistPins(): void {
    try {
      localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(gameStore.resourceBarPinned))
    } catch {
      // 隐私模式或存储配额不可用时静默忽略
    }
  }

  const savedPins = readSavedPins()
  if (savedPins !== null) {
    gameStore.resourceBarPinned = savedPins
    try {
      if (!localStorage.getItem(POWER_PIN_MIGRATION_KEY)) {
        if (!savedPins.some(isPowerPin)) {
          gameStore.resourceBarPinned.push('powerThermal', 'powerSolar', 'powerNuclear')
        }
        localStorage.setItem(POWER_PIN_MIGRATION_KEY, '1')
      }
    } catch {
      // 隐私模式或存储不可用时保持已有置顶
    }
  } else if (!Array.isArray(gameStore.resourceBarPinned)) {
    gameStore.resourceBarPinned = [...DEFAULT_PINS]
  }
  watch(() => gameStore.resourceBarPinned, persistPins, { deep: true })

  const expanded = ref(false)
  const search = ref('')
  const barRef = ref<HTMLElement | null>(null)
  const { width } = useElementSize(barRef)

  const pinned = computed(() =>
    gameStore.resourceBarPinned.filter(id => isPowerPin(id) || Boolean(MATERIALS[id]))
  )
  function amountOf(id: MaterialId): number {
    return MATERIALS[id]?.fluid ? (factoryStore.factory.fluids[id] ?? 0) : (factoryStore.factory.stock[id] ?? 0)
  }
  // 折叠栏先放玩家置顶，再用常用资源填满剩余空间；全部资源在展开面板里
  const source = computed(() => {
    const ids: ResourcePinId[] = [...pinned.value]
    for (const id of DEFAULT_FILL) {
      if (!ids.includes(id)) ids.push(id)
    }
    return ids
  })

  const visibleCount = computed(() => {
    const available = Math.max(1, width.value || 640)
    return Math.max(1, Math.min(20, Math.floor((available - 310) / 100)))
  })
  const visibleMaterials = computed(() => source.value.slice(0, visibleCount.value))
  const hiddenCount = computed(() => Math.max(0, source.value.length - visibleMaterials.value.length))

  const powerStats = computed(() =>
    factoryStore.factory.powerStats ?? {
      thermal: { installed: 0, available: 0, used: 0 },
      solar: { installed: 0, available: 0, used: 0 },
      nuclear: { installed: 0, available: 0, used: 0 },
      demand: 0,
      supplied: 0
    }
  )
  const powerItems = computed(() => [
    { id: 'powerThermal' as const, label: '火电', color: 'text-orange-500', ...powerStats.value.thermal },
    { id: 'powerSolar' as const, label: '光电', color: 'text-yellow-500', ...powerStats.value.solar },
    { id: 'powerNuclear' as const, label: '核电', color: 'text-emerald-500', ...powerStats.value.nuclear }
  ])
  const filteredPower = computed(() => {
    const query = search.value.trim().toLowerCase()
    if (!query) return powerItems.value
    return powerItems.value.filter(item => item.label.toLowerCase().includes(query) || item.id.toLowerCase().includes(query))
  })

  function isPowerPin(id: string): id is 'powerThermal' | 'powerSolar' | 'powerNuclear' {
    return id === 'powerThermal' || id === 'powerSolar' || id === 'powerNuclear'
  }

  function powerItem(id: ResourcePinId) {
    return powerItems.value.find(item => item.id === id) ?? powerItems.value[0]!
  }

  function formatPower(value: number): string {
    if (value >= 1000) {
      const mw = value / 1000
      return `${mw >= 100 ? mw.toFixed(0) : mw.toFixed(1)}MW`
    }
    return `${Math.round(value)}kW`
  }

  const tierOrder: MaterialTier[] = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10']

  const filteredGroups = computed(() => {
    const query = search.value.trim().toLowerCase()
    const groups = tierOrder.map(tier => ({
      tier,
      items: MATERIAL_IDS.filter(id => {
        const def = MATERIALS[id]
        if (def.tier !== tier) return false
        if (!query) return true
        return def.name.toLowerCase().includes(query) || id.toLowerCase().includes(query)
      })
    }))
    return groups.filter(group => group.items.length > 0)
  })

  function isPinned(id: ResourcePinId): boolean {
    return gameStore.resourceBarPinned.includes(id)
  }

  function togglePin(id: ResourcePinId): void {
    const index = gameStore.resourceBarPinned.indexOf(id)
    if (index >= 0) gameStore.resourceBarPinned.splice(index, 1)
    else gameStore.resourceBarPinned.unshift(id)
    persistPins()
  }

  function movePin(index: number, delta: number): void {
    const target = index + delta
    if (target < 0 || target >= gameStore.resourceBarPinned.length) return
    const list = gameStore.resourceBarPinned
    const current = list[index]
    const other = list[target]
    if (!current || !other) return
    list[index] = other
    list[target] = current
    persistPins()
  }

  function resetPins(): void {
    gameStore.resourceBarPinned.splice(0, gameStore.resourceBarPinned.length, ...DEFAULT_PINS)
    persistPins()
  }

  watch(
    () => route.fullPath,
    () => {
      expanded.value = false
    }
  )
</script>

<style scoped>
  .resource-bar {
    scrollbar-width: none;
  }
</style>
