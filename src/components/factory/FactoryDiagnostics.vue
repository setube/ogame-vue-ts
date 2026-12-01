<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare || open" class="pb-2">
      <div class="flex cursor-pointer flex-wrap items-center justify-between gap-2" @click="open = !open">
        <CardTitle class="flex flex-wrap items-center gap-2 text-sm">
          <Activity class="h-4 w-4 text-primary" />生产诊断
          <span class="text-[10px] font-normal text-muted-foreground">每 2 秒采样 · 最近 60 秒</span>
        </CardTitle>
        <div class="flex items-center gap-1.5">
          <Badge v-if="counts.starved" variant="outline" class="text-[10px] text-amber-600 dark:text-amber-400">断料 {{ counts.starved }}</Badge>
          <Badge v-if="counts.blocked" variant="destructive" class="text-[10px]">堵塞 {{ counts.blocked }}</Badge>
          <Badge v-if="counts.undervolt" variant="outline" class="text-[10px] text-sky-600 dark:text-sky-400">欠压 {{ counts.undervolt }}</Badge>
          <Badge v-if="counts.running" variant="secondary" class="text-[10px]">正常 {{ counts.running }}</Badge>
          <ChevronDown v-if="!bare" class="h-4 w-4 text-muted-foreground transition-transform" :class="open ? 'rotate-180' : ''" />
        </div>
      </div>
    </CardHeader>

    <CardContent v-if="open" class="space-y-3" :class="bare ? 'p-0' : ''">
      <!-- 汇总 -->
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="rounded-lg border bg-muted/20 p-2">
          <div class="text-[10px] text-muted-foreground">理论总产能</div>
          <div class="text-lg font-semibold tabular-nums">{{ totalTheoretical.toFixed(2) }}<span class="ml-1 text-[10px] font-normal text-muted-foreground">/s</span></div>
        </div>
        <div class="rounded-lg border bg-muted/20 p-2">
          <div class="text-[10px] text-muted-foreground">实际总产能</div>
          <div class="text-lg font-semibold tabular-nums" :class="totalActual > 0 ? 'text-emerald-500' : 'text-muted-foreground'">{{ totalActual.toFixed(2) }}<span class="ml-1 text-[10px] font-normal text-muted-foreground">/s</span></div>
        </div>
        <div class="rounded-lg border bg-muted/20 p-2">
          <div class="text-[10px] text-muted-foreground">综合效率</div>
          <div class="text-lg font-semibold tabular-nums">{{ efficiency.toFixed(0) }}%</div>
        </div>
        <div class="rounded-lg border bg-muted/20 p-2">
          <div class="text-[10px] text-muted-foreground">活跃配方</div>
          <div class="text-lg font-semibold tabular-nums">{{ activeRows.length }}</div>
        </div>
      </div>

      <!-- 曲线图和选中配方 -->
      <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div class="rounded-lg border p-2">
          <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-medium">
              <TrendingUp class="h-3.5 w-3.5 text-primary" />产能曲线
            </div>
            <div class="flex items-center gap-3 text-[10px] text-muted-foreground">
              <span class="flex items-center gap-1"><span class="h-0.5 w-4 bg-primary" />实际</span>
              <span class="flex items-center gap-1"><span class="h-0.5 w-4 border-t border-dashed border-muted-foreground" />理论</span>
            </div>
          </div>
          <div v-if="selectedRow" class="relative">
            <svg viewBox="0 0 600 180" preserveAspectRatio="none" class="h-44 w-full overflow-visible">
              <defs>
                <linearGradient id="diagActualFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="currentColor" stop-opacity="0.25" />
                  <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
                </linearGradient>
              </defs>
              <line v-for="i in 4" :key="`grid-${i}`" x1="20" :y1="20 + (i - 1) * 40" x2="580" :y2="20 + (i - 1) * 40" stroke="currentColor" class="text-muted-foreground/20" stroke-width="0.5" />
              <polyline :points="linePoints('theory')" fill="none" stroke="currentColor" class="text-muted-foreground/70" stroke-width="1.2" stroke-dasharray="4 3" />
              <polyline :points="linePoints('actual')" fill="none" stroke="currentColor" class="text-primary" stroke-width="2" />
              <circle v-if="lastPoint" :cx="lastPoint.x" :cy="lastPoint.y" r="3" fill="currentColor" class="text-primary" />
            </svg>
            <div class="pointer-events-none absolute inset-x-5 bottom-0 flex justify-between text-[9px] text-muted-foreground">
              <span>60 秒前</span>
              <span>现在</span>
            </div>
            <div v-if="!history.length" class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">等待采样…</div>
          </div>
          <div v-else class="flex h-44 items-center justify-center text-xs text-muted-foreground">暂无活跃配方</div>
        </div>

        <div class="space-y-2 rounded-lg border p-2">
          <div class="text-[10px] text-muted-foreground">选择配方</div>
          <select v-model="selectedId" class="h-7 w-full rounded-md border bg-background px-2 text-[11px]">
            <option v-for="row in activeRows" :key="row.recipeId" :value="row.recipeId">{{ row.name }}</option>
          </select>
          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-md bg-muted/40 p-2">
              <div class="text-[9px] text-muted-foreground">实际 /s</div>
              <div class="text-sm font-semibold tabular-nums">{{ (selectedRow?.actual ?? 0).toFixed(2) }}</div>
            </div>
            <div class="rounded-md bg-muted/40 p-2">
              <div class="text-[9px] text-muted-foreground">理论 /s</div>
              <div class="text-sm font-semibold tabular-nums">{{ (selectedRow?.theoretical ?? 0).toFixed(2) }}</div>
            </div>
          </div>
          <div class="rounded-md bg-muted/40 p-2">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-muted-foreground">效率</span>
              <span class="font-medium tabular-nums">{{ selectedEfficiency.toFixed(0) }}%</span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full bg-primary transition-all" :style="{ width: `${Math.min(100, selectedEfficiency)}%` }" />
            </div>
          </div>
          <div class="flex flex-wrap gap-1">
            <Badge variant="outline" class="text-[9px]">{{ selectedRow?.slots ?? 0 }} 槽</Badge>
            <Badge v-if="selectedRow" :variant="statusVariant(selectedRow.status)" class="text-[9px]">{{ STATUS_LABEL[selectedRow.status] }}</Badge>
          </div>
        </div>
      </div>

      <!-- 配方明细 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-medium">配方明细</div>
        <div class="flex items-center gap-2">
          <Select v-model="filter">
            <SelectTrigger class="h-7 w-28 text-[11px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem v-for="(label, key) in STATUS_LABEL" :key="key" :value="key">{{ label }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div class="max-h-[15rem] overflow-y-auto rounded-md border">
        <div class="sticky top-0 z-10 grid grid-cols-[minmax(7rem,1.4fr)_4.5rem_4.5rem_3.5rem_minmax(5rem,1fr)] items-center gap-2 border-b bg-muted/80 px-2 py-1 text-[10px] text-muted-foreground backdrop-blur">
          <span>配方</span>
          <span class="text-right">理论/s</span>
          <span class="text-right">实际/s</span>
          <span class="text-center">状态</span>
          <span>缺失项</span>
        </div>
        <div
          v-for="row in visible"
          :key="row.recipeId"
          class="grid cursor-pointer grid-cols-[minmax(7rem,1.4fr)_4.5rem_4.5rem_3.5rem_minmax(5rem,1fr)] items-center gap-2 border-b px-2 py-1.5 text-xs last:border-b-0"
          :class="selectedId === row.recipeId ? 'bg-primary/5' : ''"
          @click="selectedId = row.recipeId"
        >
          <span class="flex min-w-0 items-center gap-1.5">
            <FactoryIcon v-if="row.icon" :id="row.icon" size="sm" class="shrink-0" />
            <span class="truncate font-medium">{{ row.name }}</span>
            <span class="shrink-0 text-[9px] text-muted-foreground">{{ row.slots }} 槽</span>
          </span>
          <span class="text-right tabular-nums">{{ row.theoretical.toFixed(2) }}</span>
          <span class="text-right tabular-nums" :class="row.actual > 0 ? 'text-emerald-500' : 'text-muted-foreground'">{{ row.actual.toFixed(2) }}</span>
          <Badge :variant="statusVariant(row.status)" class="justify-self-center text-[9px]">{{ STATUS_LABEL[row.status] }}</Badge>
          <span class="truncate text-muted-foreground" :title="row.missing.join('、')">{{ row.missing.join('、') || '—' }}</span>
        </div>
        <div v-if="!visible.length" class="p-4 text-center text-xs text-muted-foreground">没有符合筛选的配方</div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
  import { Activity, ChevronDown, TrendingUp } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { productionWindowOf, recipeDiagnostics } from '@/logic/factory/diagnostics'
  import type { SlotStatus } from '@/types/factory'

  const store = useFactoryStore()
  const props = withDefaults(defineProps<{ defaultOpen?: boolean; bare?: boolean }>(), { defaultOpen: false, bare: false })

  const open = ref(props.bare || props.defaultOpen)
  const filter = ref<'all' | SlotStatus>('all')
  const refreshTick = ref(0)
  const selectedId = ref('')
  const history = ref<Array<{ actual: number; theory: number }>>([])

  const STATUS_LABEL: Record<SlotStatus, string> = {
    running: '正常',
    starved: '断料',
    blocked: '堵塞',
    undervolt: '欠压',
    throttled: '限流',
    idle: '无槽位',
    standby: '备用'
  }

  const rows = computed(() => {
    void refreshTick.value
    const rates = store.account.productionRates
    return recipeDiagnostics(store.factory, productionWindowOf(store.account)).map(row => ({
      ...row,
      actual: rates?.[row.recipeId] ?? row.actual
    }))
  })
  const activeRows = computed(() => rows.value.filter(row => row.theoretical > 0 || row.slots > 0))
  const visible = computed(() => rows.value.filter(row => filter.value === 'all' || row.status === filter.value))
  const selectedRow = computed(() => activeRows.value.find(row => row.recipeId === selectedId.value) ?? activeRows.value[0])
  const totalTheoretical = computed(() => activeRows.value.reduce((sum, row) => sum + row.theoretical, 0))
  const totalActual = computed(() => activeRows.value.reduce((sum, row) => sum + row.actual, 0))
  const efficiency = computed(() => (totalTheoretical.value > 0 ? Math.min(100, (totalActual.value / totalTheoretical.value) * 100) : 0))
  const selectedEfficiency = computed(() => {
    const row = selectedRow.value
    return row && row.theoretical > 0 ? Math.min(100, (row.actual / row.theoretical) * 100) : 0
  })

  const counts = computed(() => {
    const out: Record<string, number> = {}
    for (const row of rows.value) out[row.status] = (out[row.status] ?? 0) + 1
    return out
  })

  const chartMax = computed(() => {
    const values = history.value.flatMap(point => [point.actual, point.theory])
    return Math.max(0.01, ...values) * 1.15
  })

  function linePoints(key: 'actual' | 'theory'): string {
    const data = history.value
    if (!data.length) return ''
    const count = Math.max(1, data.length - 1)
    const points = data.map((point, index) => {
      const x = 20 + (index / count) * 560
      const y = 160 - (point[key] / chartMax.value) * 130
      return `${x.toFixed(1)},${Math.max(20, Math.min(160, y)).toFixed(1)}`
    })
    if (points.length === 1) return `${points[0]} 580,${points[0]!.split(',')[1]}`
    return points.join(' ')
  }

  const lastPoint = computed(() => {
    const point = history.value[history.value.length - 1]
    if (!point) return null
    return {
      x: 20 + 560,
      y: Math.max(20, Math.min(160, 160 - (point.actual / chartMax.value) * 130))
    }
  })

  function sample(): void {
    const row = selectedRow.value
    if (!row) return
    history.value = [...history.value.slice(-29), { actual: row.actual, theory: row.theoretical }]
  }

  watch(selectedId, () => {
    history.value = []
    sample()
  })

  let timer: ReturnType<typeof setInterval> | null = null
  onMounted(() => {
    if (!selectedId.value && activeRows.value[0]) selectedId.value = activeRows.value[0].recipeId
    sample()
    timer = setInterval(() => {
      refreshTick.value += 1
      if (!selectedId.value && activeRows.value[0]) selectedId.value = activeRows.value[0].recipeId
      sample()
    }, 2000)
  })
  onUnmounted(() => {
    if (timer) clearInterval(timer)
  })

  function statusVariant(status: SlotStatus): 'secondary' | 'destructive' | 'outline' | 'default' {
    if (status === 'running') return 'secondary'
    if (status === 'blocked') return 'destructive'
    if (status === 'starved' || status === 'undervolt') return 'outline'
    return 'outline'
  }
</script>
