<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[92vh] w-[min(1180px,96vw)] max-w-none flex-col gap-0 overflow-hidden p-0">
      <DialogHeader class="border-b px-4 py-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <DialogTitle class="flex flex-wrap items-center gap-2 text-base">
              <ChartSpline class="h-4 w-4 text-primary" />生产统计
              <Badge variant="outline" class="text-[10px]">本次会话</Badge>
              <span class="text-[11px] font-normal text-muted-foreground">{{ rangeLabel }} · 每分钟</span>
            </DialogTitle>
            <DialogDescription class="mt-0.5 text-[11px]">
              生产、消耗与电力按游戏时间累计；页面重载后从本次会话重新开始。
            </DialogDescription>
          </div>
          <DialogClose as-child>
            <Button variant="ghost" size="icon" class="h-7 w-7 shrink-0"><X class="h-4 w-4" /></Button>
          </DialogClose>
        </div>
      </DialogHeader>

      <!-- 时间范围 -->
      <div class="flex flex-wrap items-center gap-1 border-b px-3 py-2">
        <Button
          v-for="item in STAT_RANGES"
          :key="item.id"
          size="sm"
          :variant="range === item.id ? 'default' : 'ghost'"
          class="h-6 px-2 text-[10px]"
          @click="range = item.id"
        >
          {{ item.label }}
        </Button>
        <span class="ml-auto text-[10px] text-muted-foreground">样本 {{ sampleSeconds }} 秒</span>
      </div>

      <!-- 分类 -->
      <div class="flex flex-wrap items-center gap-1 border-b px-3 py-2">
        <Button
          v-for="item in categories"
          :key="item.id"
          size="sm"
          :variant="category === item.id ? 'secondary' : 'ghost'"
          class="h-7 gap-1 px-2 text-[11px]"
          @click="selectCategory(item.id)"
        >
          <component :is="item.icon" class="h-3.5 w-3.5" />{{ item.label }}
        </Button>
        <div v-if="category === 'items' || category === 'fluids'" class="ml-auto flex items-center gap-1.5">
          <div class="relative w-44">
            <Search class="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="search" placeholder="搜索物品…" class="h-7 pl-7 text-[11px]" />
          </div>
          <select v-model="sort" class="h-7 rounded-md border bg-background px-1.5 text-[10px]">
            <option value="rate">按速率</option>
            <option value="stock">按库存</option>
            <option value="name">按名称</option>
          </select>
        </div>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-3">
        <!-- 物品 / 流体 -->
        <div v-if="category === 'items' || category === 'fluids'" class="grid gap-3 lg:grid-cols-2">
          <section class="flex min-h-0 flex-col overflow-hidden rounded-lg border">
            <div class="flex items-center justify-between border-b bg-emerald-500/5 px-2.5 py-1.5">
              <span class="flex items-center gap-1.5 text-xs font-medium"><TrendingUp class="h-3.5 w-3.5 text-emerald-500" />生产</span>
              <span class="text-[10px] text-muted-foreground">/ 分钟</span>
            </div>
            <div class="p-2">
              <div class="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{{ selectedName || '全部物品' }}</span>
                <span class="tabular-nums text-emerald-600 dark:text-emerald-400">{{ formatRate(productionTotal) }}/分</span>
              </div>
              <StatChart :points="productionSeries" :max="graphMax" tone="emerald" :range-label="rangeLabel" />
            </div>
            <div class="max-h-[38vh] overflow-y-auto border-t">
              <button
                v-for="row in productionRows"
                :key="row.id"
                type="button"
                class="flex w-full items-center gap-2 border-b px-2 py-1 text-left text-[11px] last:border-b-0 hover:bg-accent/40"
                :class="selectedId === row.id ? 'bg-emerald-500/10' : ''"
                @click="selectedId = row.id"
              >
                <FactoryIcon :id="row.id" size="sm" class="shrink-0" />
                <span class="min-w-0 flex-1 truncate">{{ row.name }}</span>
                <span class="w-16 shrink-0 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{{ formatRate(row.rate) }}</span>
                <span class="w-20 shrink-0 text-right tabular-nums text-muted-foreground">{{ formatNumber(row.stock) }}<span class="text-[9px]">/{{ formatNumber(row.cap) }}</span></span>
              </button>
              <div v-if="productionRows.length === 0" class="p-4 text-center text-[11px] text-muted-foreground">暂无生产记录</div>
            </div>
          </section>

          <section class="flex min-h-0 flex-col overflow-hidden rounded-lg border">
            <div class="flex items-center justify-between border-b bg-orange-500/5 px-2.5 py-1.5">
              <span class="flex items-center gap-1.5 text-xs font-medium"><Flame class="h-3.5 w-3.5 text-orange-500" />消耗</span>
              <span class="text-[10px] text-muted-foreground">/ 分钟</span>
            </div>
            <div class="p-2">
              <div class="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{{ selectedName || '全部物品' }}</span>
                <span class="tabular-nums text-orange-600 dark:text-orange-400">{{ formatRate(consumptionTotal) }}/分</span>
              </div>
              <StatChart :points="consumptionSeries" :max="graphMax" tone="orange" :range-label="rangeLabel" />
            </div>
            <div class="max-h-[38vh] overflow-y-auto border-t">
              <button
                v-for="row in consumptionRows"
                :key="row.id"
                type="button"
                class="flex w-full items-center gap-2 border-b px-2 py-1 text-left text-[11px] last:border-b-0 hover:bg-accent/40"
                :class="selectedId === row.id ? 'bg-orange-500/10' : ''"
                @click="selectedId = row.id"
              >
                <FactoryIcon :id="row.id" size="sm" class="shrink-0" />
                <span class="min-w-0 flex-1 truncate">{{ row.name }}</span>
                <span class="w-16 shrink-0 text-right tabular-nums text-orange-600 dark:text-orange-400">{{ formatRate(row.rate) }}</span>
                <span class="w-20 shrink-0 text-right tabular-nums text-muted-foreground">{{ formatNumber(row.stock) }}<span class="text-[9px]">/{{ formatNumber(row.cap) }}</span></span>
              </button>
              <div v-if="consumptionRows.length === 0" class="p-4 text-center text-[11px] text-muted-foreground">暂无消耗记录</div>
            </div>
          </section>
        </div>

        <!-- 电力 -->
        <div v-else-if="category === 'power'" class="space-y-3">
          <div class="grid gap-2 sm:grid-cols-4">
            <div class="rounded-lg border p-2">
              <div class="text-[10px] text-muted-foreground">当前需求</div>
              <div class="text-lg font-semibold tabular-nums">{{ formatPower(power?.demand ?? 0) }}</div>
            </div>
            <div class="rounded-lg border p-2">
              <div class="text-[10px] text-muted-foreground">当前供给</div>
              <div class="text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ formatPower(power?.supplied ?? 0) }}</div>
            </div>
            <div class="rounded-lg border p-2">
              <div class="text-[10px] text-muted-foreground">装机容量</div>
              <div class="text-lg font-semibold tabular-nums">{{ formatPower(powerInstalled) }}</div>
            </div>
            <div class="rounded-lg border p-2">
              <div class="text-[10px] text-muted-foreground">满足率</div>
              <div class="text-lg font-semibold tabular-nums">{{ powerSatisfaction.toFixed(0) }}%</div>
            </div>
          </div>
          <div class="rounded-lg border p-2">
            <div class="mb-1 flex items-center justify-between text-[11px]">
              <span class="flex items-center gap-1.5 font-medium"><Zap class="h-3.5 w-3.5 text-amber-500" />电力曲线</span>
              <span class="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span class="flex items-center gap-1"><i class="h-0.5 w-4 bg-amber-500" />需求</span>
                <span class="flex items-center gap-1"><i class="h-0.5 w-4 bg-emerald-500" />供给</span>
              </span>
            </div>
            <StatChart :points="powerSeriesDemand" :max="powerGraphMax" tone="amber" :range-label="rangeLabel" :secondary="powerSeriesSupplied" secondary-tone="emerald" />
          </div>
          <div class="grid gap-2 sm:grid-cols-3">
            <div v-for="source in powerSources" :key="source.key" class="rounded-lg border p-2">
              <div class="flex items-center justify-between text-[11px]">
                <span class="flex items-center gap-1.5"><Zap class="h-3 w-3" :class="source.color" />{{ source.label }}</span>
                <span class="tabular-nums">{{ formatPower(source.used) }} / {{ formatPower(source.installed) }}</span>
              </div>
              <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full transition-all" :class="source.bar" :style="{ width: `${source.installed > 0 ? Math.min(100, (source.used / source.installed) * 100) : 0}%` }" />
              </div>
            </div>
          </div>
        </div>

        <!-- 建筑 -->
        <div v-else-if="category === 'buildings'" class="space-y-2">
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">建筑实体</div><div class="text-lg font-semibold tabular-nums">{{ buildings.length }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">运行中</div><div class="text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ enabledBuildings }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">断料</div><div class="text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">{{ buildingStatus.counts.starved }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">欠压</div><div class="text-lg font-semibold tabular-nums text-destructive">{{ buildingStatus.counts.undervolt }}</div></div>
          </div>
          <div class="overflow-hidden rounded-lg border">
            <div class="grid grid-cols-[minmax(8rem,1fr)_4rem_4rem_4rem] gap-2 border-b bg-muted/50 px-2 py-1 text-[10px] text-muted-foreground">
              <span>建筑</span><span class="text-right">数量</span><span class="text-right">运行</span><span class="text-right">异常</span>
            </div>
            <div v-for="row in buildingRows" :key="row.id" class="grid grid-cols-[minmax(8rem,1fr)_4rem_4rem_4rem] items-center gap-2 border-b px-2 py-1 text-[11px] last:border-b-0">
              <span class="flex min-w-0 items-center gap-1.5"><FactoryIcon :id="row.id" size="sm" /><span class="truncate">{{ row.name }}</span></span>
              <span class="text-right tabular-nums">{{ row.count }}</span>
              <span class="text-right tabular-nums text-emerald-600 dark:text-emerald-400">{{ row.running }}</span>
              <span class="text-right tabular-nums" :class="row.abnormal > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'">{{ row.abnormal }}</span>
            </div>
            <div v-if="buildingRows.length === 0" class="p-4 text-center text-[11px] text-muted-foreground">还没有建筑</div>
          </div>
        </div>

        <!-- 战斗 -->
        <div v-else class="space-y-3">
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">总清剿波次</div><div class="text-lg font-semibold tabular-nums">{{ totalClears }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">最高波次</div><div class="text-lg font-semibold tabular-nums">{{ maxClearedWave }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">最近结果</div><div class="text-sm font-semibold" :class="lastWaveResult?.won ? 'text-emerald-600' : 'text-muted-foreground'">{{ lastWaveResult ? (lastWaveResult.won ? '胜利' : '失败') : '—' }}</div></div>
            <div class="rounded-lg border p-2"><div class="text-[10px] text-muted-foreground">最近波次</div><div class="text-lg font-semibold tabular-nums">{{ lastWaveResult?.wave ?? '—' }}</div></div>
          </div>
          <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
            <div v-for="row in clearRows" :key="row.wave" class="rounded-md border bg-muted/20 px-2 py-1 text-[11px]">
              <span class="text-muted-foreground">第 {{ row.wave }} 波</span>
              <span class="ml-1 font-medium tabular-nums">×{{ row.count }}</span>
            </div>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed, onUnmounted, ref, watch } from 'vue'
  import type { Component } from 'vue'
  import { ChartSpline, Factory, Flame, Search, Swords, TrendingUp, X, Zap } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import StatChart from '@/components/factory/StatChart.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { fluidCap, storageCap } from '@/logic/factory/engine'
  import { STAT_RANGES, statsHistoryOf, type StatPoint, type StatRangeId } from '@/logic/factory/statsHistory'
  import type { BuildingId, MaterialId, SlotStatus } from '@/types/factory'

  const store = useFactoryStore()
  const open = defineModel<boolean>('open', { default: false })

  type Category = 'items' | 'fluids' | 'power' | 'buildings' | 'combat'
  const categories: Array<{ id: Category; label: string; icon: Component }> = [
    { id: 'items', label: '物品', icon: TrendingUp },
    { id: 'fluids', label: '流体', icon: Flame },
    { id: 'power', label: '电力', icon: Zap },
    { id: 'buildings', label: '建筑', icon: Factory },
    { id: 'combat', label: '战斗', icon: Swords }
  ]

  const range = ref<StatRangeId>('10m')
  const category = ref<Category>('items')
  const search = ref('')
  const sort = ref<'rate' | 'stock' | 'name'>('rate')
  const selectedId = ref<MaterialId | null>(null)
  const tick = ref(0)
  let timer: ReturnType<typeof setInterval> | null = null

  function selectCategory(id: Category): void {
    category.value = id
    search.value = ''
    selectedId.value = null
  }

  watch(open, value => {
    if (value) {
      tick.value += 1
      if (!timer) timer = setInterval(() => (tick.value += 1), 1000)
    } else if (timer) {
      clearInterval(timer)
      timer = null
    }
  })

  onUnmounted(() => {
    if (timer) clearInterval(timer)
  })

  const history = computed(() => statsHistoryOf(store.account))
  const summary = computed(() => {
    void tick.value
    return history.value.summarize(range.value)
  })
  const sampleSeconds = computed(() => Math.round(summary.value.seconds))
  const rangeLabel = computed(() => STAT_RANGES.find(item => item.id === range.value)?.label ?? '')

  const storeStock = (id: MaterialId): number => (MATERIALS[id].fluid ? (store.factory.fluids[id] ?? 0) : (store.factory.stock[id] ?? 0))
  const storeCap = (id: MaterialId): number => (MATERIALS[id].fluid ? fluidCap(store.factory) : storageCap(store.factory))

  const fallbackRate = (id: MaterialId): number => (store.account.productionMaterialRates?.[id] ?? 0) * 60

  function rateOf(side: 'produced' | 'consumed', id: MaterialId): number {
    const seconds = summary.value.seconds
    if (seconds > 0) return ((summary.value[side][id] ?? 0) / seconds) * 60
    return side === 'produced' ? fallbackRate(id) : 0
  }

  const totalRate = (side: 'produced' | 'consumed'): number => {
    const seconds = summary.value.seconds
    if (seconds > 0) {
      return (Object.values(summary.value[side]).reduce((sum, amount) => sum + amount, 0) / seconds) * 60
    }
    return side === 'produced' ? (store.account.productionMaterialRates ? Object.values(store.account.productionMaterialRates).reduce((sum, v) => sum + (v ?? 0), 0) * 60 : 0) : 0
  }

  const productionTotal = computed(() => totalRate('produced'))
  const consumptionTotal = computed(() => totalRate('consumed'))

  const materialIds = computed(() => (Object.keys(MATERIALS) as MaterialId[]).filter(id => Boolean(MATERIALS[id].fluid) === (category.value === 'fluids')))

  interface MaterialRow {
    id: MaterialId
    name: string
    rate: number
    stock: number
    cap: number
  }

  function makeRows(side: 'produced' | 'consumed'): MaterialRow[] {
    const query = search.value.trim().toLowerCase()
    const rows: MaterialRow[] = []
    for (const id of materialIds.value) {
      if (query && !MATERIALS[id].name.toLowerCase().includes(query) && !id.toLowerCase().includes(query)) continue
      const rate = rateOf(side, id)
      const stock = storeStock(id)
      if (side === 'consumed' && rate <= 0) continue
      if (rate <= 0 && stock <= 0) continue
      rows.push({ id, name: MATERIALS[id].name, rate, stock, cap: storeCap(id) })
    }
    rows.sort((a, b) => {
      if (sort.value === 'name') return a.name.localeCompare(b.name)
      if (sort.value === 'stock') return b.stock - a.stock
      return b.rate - a.rate
    })
    return rows
  }

  const productionRows = computed(() => makeRows('produced'))
  const consumptionRows = computed(() => makeRows('consumed'))

  watch([category, search, sort], () => {
    selectedId.value = null
  })

  const selectedMaterial = computed(() => (selectedId.value ? MATERIALS[selectedId.value] : null))
  const selectedName = computed(() => selectedMaterial.value?.name ?? '')

  const productionSeries = computed<StatPoint[]>(() => {
    void tick.value
    const points = history.value.series(range.value, 'produced', selectedId.value ?? undefined)
    if (points.length > 0) return points
    const value = selectedId.value ? rateOf('produced', selectedId.value) : productionTotal.value
    return value > 0 ? [{ at: 0, value }] : []
  })
  const consumptionSeries = computed<StatPoint[]>(() => {
    void tick.value
    const points = history.value.series(range.value, 'consumed', selectedId.value ?? undefined)
    if (points.length > 0) return points
    const value = selectedId.value ? rateOf('consumed', selectedId.value) : consumptionTotal.value
    return value > 0 ? [{ at: 0, value }] : []
  })
  const graphMax = computed(() =>
    Math.max(0.01, ...productionSeries.value.map(point => point.value), ...consumptionSeries.value.map(point => point.value)) * 1.15
  )

  /* -------------------------------- 电力 -------------------------------- */
  const power = computed(() => store.factory.powerStats)
  const powerInstalled = computed(() => (power.value?.thermal.installed ?? 0) + (power.value?.solar.installed ?? 0) + (power.value?.nuclear.installed ?? 0))
  const powerSatisfaction = computed(() => (power.value && power.value.demand > 0 ? Math.min(100, (power.value.supplied / power.value.demand) * 100) : 100))
  const powerSources = computed(() => [
    { key: 'thermal', label: '火电', color: 'text-orange-500', bar: 'bg-orange-500', ...(power.value?.thermal ?? { installed: 0, used: 0 }) },
    { key: 'solar', label: '光电', color: 'text-yellow-500', bar: 'bg-yellow-500', ...(power.value?.solar ?? { installed: 0, used: 0 }) },
    { key: 'nuclear', label: '核电', color: 'text-emerald-500', bar: 'bg-emerald-500', ...(power.value?.nuclear ?? { installed: 0, used: 0 }) }
  ])
  const powerSeriesDemand = computed(() => {
    void tick.value
    return history.value.powerSeries(range.value, 'demand')
  })
  const powerSeriesSupplied = computed(() => {
    void tick.value
    return history.value.powerSeries(range.value, 'supplied')
  })
  const powerGraphMax = computed(() =>
    Math.max(1, ...powerSeriesDemand.value.map(point => point.value), ...powerSeriesSupplied.value.map(point => point.value)) * 1.15
  )

  /* -------------------------------- 建筑 -------------------------------- */
  const buildings = computed(() => store.factory.buildings)
  const enabledBuildings = computed(() => buildings.value.filter(inst => inst.enabled).length)

  function statusOf(statuses: SlotStatus[]): SlotStatus {
    if (!statuses.length) return 'idle'
    if (statuses.includes('undervolt')) return 'undervolt'
    if (statuses.includes('starved')) return 'starved'
    if (statuses.includes('blocked')) return 'blocked'
    if (statuses.includes('running')) return 'running'
    return 'idle'
  }

  const buildingStatus = computed(() => {
    const counts: Record<string, number> = {}
    const perType = new Map<BuildingId, { count: number; running: number; abnormal: number }>()
    for (const inst of buildings.value) {
      const status = statusOf(inst.slots.map(slot => slot.status))
      counts[status] = (counts[status] ?? 0) + 1
      const row = perType.get(inst.type) ?? { count: 0, running: 0, abnormal: 0 }
      row.count += 1
      if (inst.enabled && status === 'running') row.running += 1
      if (status === 'starved' || status === 'blocked' || status === 'undervolt' || !inst.enabled) row.abnormal += 1
      perType.set(inst.type, row)
    }
    return { counts, perType }
  })

  const buildingRows = computed(() => {
    const query = search.value.trim().toLowerCase()
    return [...buildingStatus.value.perType.entries()]
      .map(([id, row]) => ({ id, name: BUILDINGS[id].name, ...row }))
      .filter(row => !query || row.name.toLowerCase().includes(query))
      .sort((a, b) => b.count - a.count)
  })

  /* -------------------------------- 战斗 -------------------------------- */
  const lastWaveResult = computed(() => store.account.wave.lastResult)
  const clearRows = computed(() =>
    Object.entries(store.account.wave.clearCounts)
      .map(([wave, count]) => ({ wave: Number(wave), count }))
      .sort((a, b) => b.wave - a.wave)
  )
  const totalClears = computed(() => clearRows.value.reduce((sum, row) => sum + row.count, 0))
  const maxClearedWave = computed(() => clearRows.value[0]?.wave ?? 0)

  /* -------------------------------- 格式化 -------------------------------- */
  function formatRate(value: number): string {
    if (!Number.isFinite(value) || value === 0) return '0'
    if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}K`
    if (Math.abs(value) >= 100) return value.toFixed(0)
    return value.toFixed(1)
  }

  function formatNumber(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
    if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`
    if (value >= 1000) return `${(value / 1000).toFixed(1)}K`
    return Math.round(value).toString()
  }

  function formatPower(value: number): string {
    if (value >= 1000) {
      const mw = value / 1000
      return `${mw >= 100 ? mw.toFixed(0) : mw.toFixed(1)}MW`
    }
    return `${Math.round(value)}kW`
  }
</script>
