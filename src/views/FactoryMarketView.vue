<template>
  <div :class="props.embedded ? 'flex h-full min-h-0 flex-col gap-3 overflow-y-auto xl:overflow-hidden' : 'container mx-auto p-4 sm:p-6'">
    <!-- 顶部资产概览 -->
    <div class="shrink-0 overflow-hidden rounded-xl border bg-gradient-to-br from-primary/10 via-card to-card">
      <div class="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Coins class="h-4 w-4" />
          </div>
          <div>
            <div class="text-[10px] text-muted-foreground">星币余额</div>
            <div class="text-xl font-semibold tabular-nums sm:text-2xl">{{ formatNumber(store.market.credit) }}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <div class="rounded-md border bg-background/70 px-2 py-1.5">
            <div class="flex items-center gap-1 text-[9px] text-muted-foreground"><Percent class="h-3 w-3" />手续费</div>
            <div class="text-xs font-medium tabular-nums">{{ (store.feeRate * 100).toFixed(1) }}%</div>
          </div>
          <div class="rounded-md border bg-background/70 px-2 py-1.5">
            <div class="flex items-center gap-1 text-[9px] text-muted-foreground"><Handshake class="h-3 w-3" />公会声望</div>
            <div class="text-xs font-medium tabular-nums">{{ Math.floor(store.market.minersGuildRep) }} / 1000</div>
          </div>
          <div class="rounded-md border bg-background/70 px-2 py-1.5">
            <div class="flex items-center gap-1 text-[9px] text-muted-foreground"><Timer class="h-3 w-3" />下次撮合</div>
            <div class="text-xs font-medium tabular-nums">{{ formatCountdown(store.nextMatchIn) }}</div>
          </div>
          <div class="rounded-md border bg-background/70 px-2 py-1.5">
            <div class="flex items-center gap-1 text-[9px] text-muted-foreground"><Activity class="h-3 w-3" />公开挂单</div>
            <div class="text-xs font-medium tabular-nums">{{ store.marketBook.length }} 笔</div>
          </div>
        </div>
        <FactoryToolDialog label="派系与蓝图" title="派系" :icon="Users">
          <FactoryFactions bare />
        </FactoryToolDialog>
      </div>
      <div class="border-t bg-background/40 px-3 py-1 text-[10px] text-muted-foreground">
        每 60 秒撮合 · 公会收 = 基础价 ×0.95 · 公会售 = 基础价 ×1.05 · 价格带 ±50% · 挂单 7 天未成交撤回
      </div>
    </div>

    <div class="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div class="flex min-h-0 min-w-0 flex-col">
        <!-- 材料行情 -->
        <Card class="flex min-h-0 flex-1 flex-col gap-0">
          <CardHeader class="shrink-0 gap-3 pb-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle class="flex items-center gap-2 text-base">
                <FactoryIcon id="ironPlate" size="md" class="text-primary" />
                材料行情
                <Badge variant="secondary" class="text-[10px]">{{ filteredRows.length }} 种</Badge>
              </CardTitle>
              <div class="relative w-full sm:w-64">
                <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input v-model="search" placeholder="搜索材料…" class="h-8 pl-8 text-xs" />
              </div>
            </div>
            <div class="flex flex-wrap gap-1">
              <Button
                v-for="filter in marketFilters"
                :key="filter.value"
                size="sm"
                :variant="marketFilter === filter.value ? 'secondary' : 'ghost'"
                class="h-7 text-[11px]"
                @click="marketFilter = filter.value"
              >
                {{ filter.label }}
              </Button>
            </div>
          </CardHeader>
          <CardContent class="flex min-h-0 flex-1 flex-col p-0">
            <div class="hidden shrink-0 grid-cols-[minmax(0,1fr)_64px_84px_140px_76px] items-center gap-2 border-y bg-muted/30 px-3 py-1.5 text-[10px] text-muted-foreground sm:grid">
              <span>材料</span>
              <span class="whitespace-nowrap text-right">基础价</span>
              <span class="whitespace-nowrap text-right">市场价</span>
              <span class="whitespace-nowrap text-right">公会收购 / 出售</span>
              <span class="whitespace-nowrap text-right">操作</span>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto">
              <div
                v-for="row in filteredRows"
                :key="row.id"
                class="cursor-pointer border-b px-3 py-1.5 transition-colors last:border-b-0 hover:bg-muted/40"
                :class="selected === row.id ? 'bg-primary/5' : ''"
                @click="selectMaterial(row.id)"
              >
                <div class="flex flex-wrap items-center gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_64px_84px_140px_76px]">
                  <div class="flex min-w-0 items-center gap-2">
                    <FactoryIcon :id="row.id" size="lg" />
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium">{{ row.name }}</div>
                      <div class="text-[10px] text-muted-foreground">{{ MATERIALS[row.id].tier }}</div>
                    </div>
                  </div>
                  <span class="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground sm:text-right">{{ baseOf(row.id) }}</span>
                  <span class="flex whitespace-nowrap items-center gap-1 text-[11px] tabular-nums sm:justify-end">
                    {{ store.priceOf(row.id).toFixed(2) }}
                    <span :class="deltaOf(row.id) >= 0 ? 'text-emerald-500' : 'text-destructive'">
                      {{ deltaOf(row.id) >= 0 ? '+' : '' }}{{ deltaOf(row.id).toFixed(0) }}%
                    </span>
                  </span>
                  <span class="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground sm:text-right">
                    {{ factionBuyPrice(row.id).toFixed(2) }} / {{ factionSellPrice(row.id).toFixed(2) }}
                  </span>
                  <div class="ml-auto flex shrink-0 gap-1 sm:ml-0 sm:justify-end">
                    <Button size="icon-sm" variant="outline" class="h-6 w-7" title="买入" aria-label="买入" @click.stop="openTrade(row.id, 'buy')">
                      <ArrowDown class="h-3 w-3" />
                    </Button>
                    <Button size="icon-sm" variant="outline" class="h-6 w-7" title="卖出" aria-label="卖出" @click.stop="openTrade(row.id, 'sell')">
                      <ArrowUp class="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
              <div v-if="!filteredRows.length" class="p-8 text-center text-xs text-muted-foreground">没有匹配的材料</div>
            </div>
          </CardContent>
        </Card>


      </div>

      <!-- 快速交易 + 订单中心 -->
      <aside class="flex min-h-0 flex-col gap-3">
        <Card class="shrink-0 gap-0 border-primary/20 p-0 shadow-lg">
          <CardHeader class="p-3 pb-2">
            <CardTitle class="flex items-center gap-2 text-base"><Zap class="h-4 w-4 text-primary" />快速交易</CardTitle>
            <div v-if="selected" class="mt-1.5 flex items-center gap-2.5">
              <div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border bg-muted/40 p-1">
                <FactoryIcon :id="selected" size="xl" />
              </div>
              <div class="min-w-0">
                <div class="truncate text-sm font-medium">{{ MATERIALS[selected].name }}</div>
                <div class="text-[11px] text-muted-foreground">基础价 {{ baseOf(selected) }}</div>
              </div>
            </div>
          </CardHeader>
          <CardContent v-if="selected" class="space-y-2 p-3 pt-0">
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              <button
                type="button"
                class="rounded-md py-1.5 text-xs font-medium transition-colors"
                :class="side === 'buy' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
                @click="setSide('buy')"
              >
                <ArrowDown class="mr-1 inline h-3.5 w-3.5" />买入
              </button>
              <button
                type="button"
                class="rounded-md py-1.5 text-xs font-medium transition-colors"
                :class="side === 'sell' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
                @click="setSide('sell')"
              >
                <ArrowUp class="mr-1 inline h-3.5 w-3.5" />卖出
              </button>
            </div>

            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              <button
                type="button"
                class="rounded-md py-1 text-[11px] font-medium transition-colors"
                :class="tradeMode === 'guild' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
                @click="setTradeMode('guild')"
              >
                公会即时
              </button>
              <button
                type="button"
                class="rounded-md py-1 text-[11px] font-medium transition-colors"
                :class="tradeMode === 'order' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
                @click="setTradeMode('order')"
              >
                玩家挂单
              </button>
            </div>

            <div class="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1 text-[10px] text-muted-foreground">
              <span>公会收购 <span class="text-foreground tabular-nums">{{ factionBuyPrice(selected).toFixed(2) }}</span></span>
              <span>公会出售 <span class="text-foreground tabular-nums">{{ factionSellPrice(selected).toFixed(2) }}</span></span>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div v-if="tradeMode === 'order'" class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-muted-foreground">价格</span>
                  <button type="button" class="text-[10px] text-primary hover:underline" @click="useGuildPrice">
                    公会价
                  </button>
                </div>
                <Input v-model="priceStr" type="number" min="0" step="0.01" class="h-8 text-xs" />
              </div>
              <div v-else class="space-y-1">
                <div class="text-xs text-muted-foreground">成交价</div>
                <div class="flex h-8 items-center rounded-md border bg-muted/30 px-2 text-xs font-medium tabular-nums">
                  {{ effectivePrice.toFixed(2) }}
                </div>
              </div>
              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-muted-foreground">数量</span>
                  <span class="text-[10px] text-muted-foreground">{{ side === 'sell' ? formatNumber(stockOf(selected)) : formatNumber(maxBuy()) }}</span>
                </div>
                <Input v-model="amountStr" type="number" min="1" step="1" class="h-8 text-xs" />
              </div>
            </div>
            <div class="flex gap-1">
              <Button v-for="n in [10, 100]" :key="n" size="sm" variant="outline" class="h-6 flex-1 text-[10px]" @click="setAmount(n)">{{ n }}</Button>
              <Button size="sm" variant="outline" class="h-6 flex-1 text-[10px]" @click="setMax">最大</Button>
            </div>

            <div v-if="tradeMode === 'order'" class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">挂单有效期</span>
              <select v-model.number="expirySeconds" class="h-7 rounded-md border bg-background px-2 text-[11px]">
                <option v-for="option in expiryOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </div>

            <div class="space-y-1 rounded-md bg-muted/50 p-2 text-[11px]">
              <div class="flex justify-between"><span class="text-muted-foreground">{{ tradeMode === 'guild' ? '立即结算' : side === 'buy' ? '预计支出' : '预计收入' }}</span><span class="font-medium tabular-nums">{{ totalPreview }}</span></div>
              <div v-if="side === 'sell'" class="flex justify-between"><span class="text-muted-foreground">手续费</span><span class="font-medium tabular-nums">{{ feePreview }}</span></div>
              <div class="text-[10px] text-muted-foreground">
                {{ tradeMode === 'guild' ? '公会交易即时到账，不进入挂单簿' : '挂单不预扣材料/星币，成交时校验并结算' }}
              </div>
            </div>

            <div v-if="priceWarning" class="rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[10px] text-amber-700 dark:text-amber-300">
              {{ priceWarning }}
            </div>

            <Button class="w-full" :disabled="!canSubmit" @click="submit">
              <ArrowDown v-if="side === 'buy'" class="mr-1 h-4 w-4" />
              <ArrowUp v-else class="mr-1 h-4 w-4" />
              {{ tradeMode === 'guild' ? (side === 'buy' ? '立即买入' : '立即卖出') : (side === 'buy' ? '提交买单' : '提交卖单') }}
            </Button>
          </CardContent>
          <CardContent v-else class="p-3 pt-0 text-center text-xs text-muted-foreground">
            从左侧行情选择一种材料开始交易
          </CardContent>
        </Card>
        <FactoryMarketOrders class="min-h-[180px] flex-1" />
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { toast } from 'vue-sonner'
  import { Activity, ArrowDown, ArrowUp, Coins, Handshake, Percent, Search, Timer, Users, Zap } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import FactoryFactions from '@/components/factory/FactoryFactions.vue'
  import FactoryMarketOrders from '@/components/factory/FactoryMarketOrders.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { basePrice, factionBuyPrice, factionSellPrice, tradableMaterials } from '@/config/factory/market'
  import type { MaterialId } from '@/types/factory'
  import type { OrderSide } from '@/logic/factory/market'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const rows = tradableMaterials().map(id => ({ id, name: MATERIALS[id].name }))
  const selected = ref<MaterialId>(rows[0]?.id ?? 'ironPlate')
  const side = ref<OrderSide>('buy')
  const tradeMode = ref<'guild' | 'order'>('guild')
  const expirySeconds = ref(7 * 86400)
  const priceStr = ref(rows[0] ? factionSellPrice(rows[0].id).toFixed(2) : '')
  const amountStr = ref('1')
  const search = ref('')
  const marketFilter = ref<'all' | 'raw' | 'intermediate' | 'advanced'>('all')

  const expiryOptions = [
    { value: 3600, label: '1 小时' },
    { value: 6 * 3600, label: '6 小时' },
    { value: 86400, label: '1 天' },
    { value: 3 * 86400, label: '3 天' },
    { value: 7 * 86400, label: '7 天（最长）' }
  ]

  const marketFilters = [
    { value: 'all', label: '全部' },
    { value: 'raw', label: '原料' },
    { value: 'intermediate', label: '中间品' },
    { value: 'advanced', label: '高级品' }
  ] as const

  const filteredRows = computed(() => {
    const query = search.value.trim().toLowerCase()
    return rows.filter(row => {
      if (marketFilter.value !== 'all') {
        const tier = Number(MATERIALS[row.id].tier.slice(1))
        if (marketFilter.value === 'raw' && tier !== 0 && tier !== 10) return false
        if (marketFilter.value === 'intermediate' && (tier < 1 || tier > 4)) return false
        if (marketFilter.value === 'advanced' && (tier < 5 || tier > 9)) return false
      }
      return !query || row.name.toLowerCase().includes(query) || row.id.toLowerCase().includes(query)
    })
  })

  const stockOf = (id: MaterialId) => store.factory.stock[id] ?? 0
  const priceNum = computed(() => Number(priceStr.value))
  const effectivePrice = computed(() => {
    if (!selected.value) return 0
    if (tradeMode.value === 'guild') {
      return side.value === 'buy' ? factionSellPrice(selected.value) : factionBuyPrice(selected.value)
    }
    return priceNum.value
  })
  const maxBuy = () => {
    const price = effectivePrice.value
    return price > 0 ? Math.floor(store.market.credit / price) : 0
  }
  const amountNum = computed(() => Math.floor(Number(amountStr.value)))
  const canSubmit = computed(() => Boolean(selected.value) && effectivePrice.value > 0 && amountNum.value > 0)
  const totalPreview = computed(() =>
    Number.isFinite(effectivePrice.value) && Number.isFinite(amountNum.value) ? (effectivePrice.value * amountNum.value).toFixed(2) : '0.00'
  )
  const feePreview = computed(() =>
    Number.isFinite(effectivePrice.value) && Number.isFinite(amountNum.value)
      ? (effectivePrice.value * amountNum.value * store.feeRate).toFixed(2)
      : '0.00'
  )
  const priceWarning = computed(() => {
    if (tradeMode.value !== 'order' || !selected.value || !Number.isFinite(priceNum.value) || priceNum.value <= 0) return ''
    if (side.value === 'sell') {
      const guild = factionBuyPrice(selected.value)
      if (priceNum.value > guild + 0.001) return `玩家卖价 ${priceNum.value.toFixed(2)} 高于公会收购价 ${guild.toFixed(2)}；公会即时交易请使用公会即时模式。`
    } else {
      const guild = factionSellPrice(selected.value)
      if (priceNum.value < guild - 0.001) return `玩家买价 ${priceNum.value.toFixed(2)} 低于公会出售价 ${guild.toFixed(2)}；公会即时交易请使用公会即时模式。`
    }
    return ''
  })

  function baseOf(id: MaterialId): string {
    return basePrice(id).toFixed(2)
  }

  function deltaOf(id: MaterialId): number {
    return ((store.priceOf(id) - basePrice(id)) / basePrice(id)) * 100
  }

  function openTrade(id: MaterialId, nextSide: OrderSide): void {
    selected.value = id
    side.value = nextSide
    priceStr.value = (nextSide === 'buy' ? factionSellPrice(id) : factionBuyPrice(id)).toFixed(2)
    amountStr.value = '1'
  }

  function selectMaterial(id: MaterialId): void {
    selected.value = id
    useGuildPrice()
  }

  function setSide(nextSide: OrderSide): void {
    side.value = nextSide
    useGuildPrice()
  }

  function setTradeMode(nextMode: 'guild' | 'order'): void {
    tradeMode.value = nextMode
    useGuildPrice()
  }

  function useGuildPrice(): void {
    if (!selected.value) return
    priceStr.value = (side.value === 'buy' ? factionSellPrice(selected.value) : factionBuyPrice(selected.value)).toFixed(2)
  }

  function setAmount(n: number): void {
    amountStr.value = String(n)
  }

  function setMax(): void {
    amountStr.value = String(Math.max(1, side.value === 'sell' ? stockOf(selected.value) : maxBuy()))
  }

  function submit(): void {
    if (!selected.value) return
    const result =
      tradeMode.value === 'guild'
        ? store.directTrade(side.value, selected.value, amountNum.value)
        : store.placeOrder(side.value, selected.value, priceNum.value, amountNum.value, expirySeconds.value)
    if (result.ok) {
      const action = side.value === 'buy' ? '买入' : '卖出'
      toast.success(
        tradeMode.value === 'guild'
          ? `公会即时${action}：${MATERIALS[selected.value].name} ×${amountNum.value}`
          : `玩家挂单已提交：${MATERIALS[selected.value].name} ×${amountNum.value}`,
        {
          description:
            tradeMode.value === 'guild'
              ? '已即时结算'
              : `有效期 ${expiryOptions.find(option => option.value === expirySeconds.value)?.label ?? '7 天'} · 成交倒计时 ${formatCountdown(store.nextMatchIn)}`
        }
      )
      amountStr.value = '1'
    } else {
      toast.error(result.reason ?? (tradeMode.value === 'guild' ? '公会交易失败' : '挂单失败'))
    }
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    if (Number.isInteger(n)) return String(n)
    return n.toFixed(2)
  }

  function formatCountdown(seconds: number): string {
    if (seconds <= 0) return '即将撮合'
    if (seconds < 60) return `${seconds} 秒后`
    return `${Math.floor(seconds / 60)}分${seconds % 60}秒后`
  }
</script>
