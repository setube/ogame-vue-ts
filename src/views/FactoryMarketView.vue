<template>
  <div :class="props.embedded ? '' : 'container mx-auto p-4 sm:p-6'">
    <!-- 顶部资产概览 -->
    <div class="mb-4 overflow-hidden rounded-xl border bg-gradient-to-br from-primary/10 via-card to-card">
      <div class="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Coins class="h-5 w-5" />
          </div>
          <div>
            <div class="text-xs text-muted-foreground">星币余额</div>
            <div class="text-2xl font-semibold tabular-nums sm:text-3xl">{{ formatNumber(store.market.credit) }}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded-lg border bg-background/70 px-3 py-2">
            <div class="flex items-center gap-1 text-[10px] text-muted-foreground"><Percent class="h-3 w-3" />手续费</div>
            <div class="mt-0.5 text-sm font-medium tabular-nums">{{ (store.feeRate * 100).toFixed(1) }}%</div>
          </div>
          <div class="rounded-lg border bg-background/70 px-3 py-2">
            <div class="flex items-center gap-1 text-[10px] text-muted-foreground"><Handshake class="h-3 w-3" />公会声望</div>
            <div class="mt-0.5 text-sm font-medium tabular-nums">{{ Math.floor(store.market.minersGuildRep) }} / 1000</div>
          </div>
          <div class="rounded-lg border bg-background/70 px-3 py-2">
            <div class="flex items-center gap-1 text-[10px] text-muted-foreground"><Timer class="h-3 w-3" />下次撮合</div>
            <div class="mt-0.5 text-sm font-medium tabular-nums">{{ store.nextMatchIn }} 秒</div>
          </div>
          <div class="rounded-lg border bg-background/70 px-3 py-2">
            <div class="flex items-center gap-1 text-[10px] text-muted-foreground"><Activity class="h-3 w-3" />公开挂单</div>
            <div class="mt-0.5 text-sm font-medium tabular-nums">{{ store.marketBook.length }} 笔</div>
          </div>
        </div>
        <FactoryToolDialog label="派系与蓝图" title="派系" :icon="Users">
          <FactoryFactions bare />
        </FactoryToolDialog>
      </div>
      <div class="border-t bg-background/40 px-4 py-2 text-[11px] text-muted-foreground">
        每 60 秒撮合一次 · 公会收购价 = 基础价 ×0.95 · 公会出售价 = 基础价 ×1.05 · 挂单价限基础价 ±50% · 游戏暂停时不撮合
      </div>
    </div>

    <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <div class="min-w-0 space-y-4">
        <!-- 材料行情 -->
        <Card>
          <CardHeader class="gap-3 pb-3">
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
          <CardContent class="p-0">
            <div class="hidden grid-cols-[minmax(0,1.5fr)_80px_90px_120px_90px] items-center gap-2 border-y bg-muted/30 px-3 py-1.5 text-[10px] text-muted-foreground sm:grid">
              <span>材料</span>
              <span class="text-right">基础价</span>
              <span class="text-right">市场价</span>
              <span class="text-right">公会收购 / 出售</span>
              <span class="text-right">操作</span>
            </div>
            <div class="max-h-[520px] overflow-y-auto">
              <div
                v-for="row in filteredRows"
                :key="row.id"
                class="cursor-pointer border-b px-3 py-2 transition-colors last:border-b-0 hover:bg-muted/40"
                :class="selected === row.id ? 'bg-primary/5' : ''"
                @click="selectMaterial(row.id)"
              >
                <div class="flex flex-wrap items-center gap-2 sm:grid sm:grid-cols-[minmax(0,1.5fr)_80px_90px_120px_90px]">
                  <div class="flex min-w-0 items-center gap-2">
                    <FactoryIcon :id="row.id" size="lg" />
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium">{{ row.name }}</div>
                      <div class="text-[10px] text-muted-foreground">{{ MATERIALS[row.id].tier }}</div>
                    </div>
                  </div>
                  <span class="text-[11px] tabular-nums text-muted-foreground sm:text-right">{{ baseOf(row.id) }}</span>
                  <span class="flex items-center gap-1 text-[11px] tabular-nums sm:justify-end">
                    {{ store.priceOf(row.id).toFixed(2) }}
                    <span :class="deltaOf(row.id) >= 0 ? 'text-emerald-500' : 'text-destructive'">
                      {{ deltaOf(row.id) >= 0 ? '+' : '' }}{{ deltaOf(row.id).toFixed(0) }}%
                    </span>
                  </span>
                  <span class="text-[11px] tabular-nums text-muted-foreground sm:text-right">
                    {{ factionBuyPrice(row.id).toFixed(2) }} / {{ factionSellPrice(row.id).toFixed(2) }}
                  </span>
                  <div class="ml-auto flex gap-1 sm:ml-0 sm:justify-end">
                    <Button size="sm" variant="outline" class="h-7 px-2 text-[11px]" @click.stop="openTrade(row.id, 'buy')">
                      <ArrowDown class="mr-0.5 h-3 w-3" />买
                    </Button>
                    <Button size="sm" variant="outline" class="h-7 px-2 text-[11px]" @click.stop="openTrade(row.id, 'sell')">
                      <ArrowUp class="mr-0.5 h-3 w-3" />卖
                    </Button>
                  </div>
                </div>
              </div>
              <div v-if="!filteredRows.length" class="p-8 text-center text-xs text-muted-foreground">没有匹配的材料</div>
            </div>
          </CardContent>
        </Card>

        <!-- 订单与记录 -->
        <Card>
          <CardHeader class="gap-2 pb-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle class="text-base">订单中心</CardTitle>
              <div class="flex flex-wrap gap-1">
                <Button
                  v-for="tab in listTabs"
                  :key="tab.id"
                  size="sm"
                  :variant="activeList === tab.id ? 'secondary' : 'ghost'"
                  class="h-7 text-[11px]"
                  @click="activeList = tab.id"
                >
                  {{ tab.label }}
                  <Badge variant="outline" class="ml-1 text-[9px]">{{ tab.count }}</Badge>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent class="space-y-2">
            <!-- 公开挂单 -->
            <template v-if="activeList === 'public'">
              <div v-if="!store.marketBook.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                暂无公开挂单
              </div>
              <div v-else class="grid gap-2 md:grid-cols-2">
                <div v-for="o in store.marketBook" :key="`public-${o.id}`" class="flex items-center gap-2 rounded-lg border p-2">
                  <FactoryIcon :id="o.material" size="md" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 text-xs">
                      <span class="truncate font-medium">{{ MATERIALS[o.material].name }}</span>
                      <Badge :variant="o.side === 'buy' ? 'secondary' : 'outline'" class="text-[9px]">{{ o.side === 'buy' ? '买' : '卖' }}</Badge>
                      <Badge v-if="o.mine" variant="outline" class="text-[9px]">我的</Badge>
                    </div>
                    <div class="text-[10px] tabular-nums text-muted-foreground">{{ o.price }} 星币 × {{ formatNumber(o.amount) }} · {{ o.ownerName }}</div>
                  </div>
                </div>
              </div>
            </template>

            <!-- 我的挂单 -->
            <template v-else-if="activeList === 'mine'">
              <div v-if="!store.market.orders.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                暂无我的挂单
              </div>
              <div v-else class="grid gap-2 md:grid-cols-2">
                <div v-for="o in store.market.orders" :key="o.id" class="flex items-center gap-2 rounded-lg border p-2">
                  <FactoryIcon :id="o.material" size="md" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 text-xs">
                      <span class="truncate font-medium">{{ MATERIALS[o.material].name }}</span>
                      <Badge :variant="o.side === 'buy' ? 'secondary' : 'outline'" class="text-[9px]">{{ o.side === 'buy' ? '买' : '卖' }}</Badge>
                    </div>
                    <div class="text-[10px] tabular-nums text-muted-foreground">{{ o.price }} 星币 × {{ formatNumber(o.amount) }} · {{ leftText(o) }}</div>
                  </div>
                  <Button size="sm" variant="ghost" class="h-7 px-2 text-[10px] text-destructive hover:text-destructive" @click="cancel(o.id)">
                    撤回
                  </Button>
                </div>
              </div>
            </template>

            <!-- 成交记录 -->
            <template v-else>
              <div v-if="!reversedLog.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                暂无成交记录
              </div>
              <div v-else class="overflow-hidden rounded-lg border">
                <div
                  v-for="(e, i) in reversedLog"
                  :key="i"
                  class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-xs last:border-b-0"
                >
                  <FactoryIcon :id="e.material" size="sm" />
                  <span>{{ e.side === 'buy' ? '买入' : '卖出' }} {{ MATERIALS[e.material].name }} ×{{ formatNumber(e.units) }}</span>
                  <span class="tabular-nums text-muted-foreground">@ {{ e.price }}</span>
                  <span class="text-muted-foreground">{{ e.counterparty === 'faction' ? '矿业公会' : '玩家挂单' }}</span>
                  <span v-if="e.fee > 0" class="ml-auto tabular-nums text-muted-foreground">手续费 {{ e.fee.toFixed(2) }}</span>
                </div>
              </div>
            </template>
          </CardContent>
        </Card>
      </div>

      <!-- 快速交易 -->
      <aside class="xl:sticky xl:top-4">
        <Card class="border-primary/20 shadow-lg">
          <CardHeader class="pb-3">
            <CardTitle class="flex items-center gap-2 text-base"><Zap class="h-4 w-4 text-primary" />快速交易</CardTitle>
            <CardDescription v-if="selected" class="flex items-center gap-1.5 text-xs">
              <FactoryIcon :id="selected" size="sm" />
              {{ MATERIALS[selected].name }}
              <span class="text-muted-foreground">· 基础价 {{ baseOf(selected) }}</span>
            </CardDescription>
          </CardHeader>
          <CardContent v-if="selected" class="space-y-3">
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

            <div class="grid grid-cols-2 gap-2">
              <div class="rounded-md border p-2">
                <div class="text-[10px] text-muted-foreground">公会收购</div>
                <div class="text-xs font-medium tabular-nums">{{ factionBuyPrice(selected).toFixed(2) }}</div>
              </div>
              <div class="rounded-md border p-2">
                <div class="text-[10px] text-muted-foreground">公会出售</div>
                <div class="text-xs font-medium tabular-nums">{{ factionSellPrice(selected).toFixed(2) }}</div>
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-muted-foreground">价格</span>
                <button type="button" class="text-[10px] text-primary hover:underline" @click="useGuildPrice">
                  使用公会价
                </button>
              </div>
              <Input v-model="priceStr" type="number" min="0" step="0.01" class="h-8 text-xs" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-muted-foreground">数量</span>
                <span class="text-[10px] text-muted-foreground">{{ side === 'sell' ? `库存 ${formatNumber(stockOf(selected))}` : `可买 ${formatNumber(maxBuy())}` }}</span>
              </div>
              <Input v-model="amountStr" type="number" min="1" step="1" class="h-8 text-xs" />
              <div class="flex gap-1">
                <Button v-for="n in [10, 100]" :key="n" size="sm" variant="outline" class="h-6 flex-1 text-[10px]" @click="setAmount(n)">{{ n }}</Button>
                <Button size="sm" variant="outline" class="h-6 flex-1 text-[10px]" @click="setMax">最大</Button>
              </div>
            </div>

            <div class="space-y-1 rounded-md bg-muted/50 p-2 text-[11px]">
              <div class="flex justify-between"><span class="text-muted-foreground">{{ side === 'buy' ? '预计支出' : '预计收入' }}</span><span class="font-medium tabular-nums">{{ totalPreview }}</span></div>
              <div v-if="side === 'sell'" class="flex justify-between"><span class="text-muted-foreground">手续费</span><span class="font-medium tabular-nums">{{ feePreview }}</span></div>
              <div class="flex justify-between"><span class="text-muted-foreground">挂单占用</span><span class="font-medium">{{ side === 'buy' ? '冻结星币' : '占用库存' }}</span></div>
            </div>

            <div v-if="priceWarning" class="rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[10px] text-amber-700 dark:text-amber-300">
              {{ priceWarning }}
            </div>

            <Button class="w-full" :disabled="!canSubmit" @click="submit">
              <ArrowDown v-if="side === 'buy'" class="mr-1 h-4 w-4" />
              <ArrowUp v-else class="mr-1 h-4 w-4" />
              {{ side === 'buy' ? '提交买单' : '提交卖单' }}
            </Button>
            <p class="text-center text-[10px] text-muted-foreground">挂单 7 天未成交会自动撤回</p>
          </CardContent>
          <CardContent v-else class="py-10 text-center text-xs text-muted-foreground">
            从左侧行情选择一种材料开始交易
          </CardContent>
        </Card>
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
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import FactoryFactions from '@/components/factory/FactoryFactions.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { basePrice, factionBuyPrice, factionSellPrice, tradableMaterials } from '@/config/factory/market'
  import type { MaterialId } from '@/types/factory'
  import type { MarketOrder, OrderSide } from '@/logic/factory/market'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const rows = tradableMaterials().map(id => ({ id, name: MATERIALS[id].name }))
  const selected = ref<MaterialId>(rows[0]?.id ?? 'ironPlate')
  const side = ref<OrderSide>('buy')
  const priceStr = ref(rows[0] ? factionSellPrice(rows[0].id).toFixed(2) : '')
  const amountStr = ref('1')
  const search = ref('')
  const marketFilter = ref<'all' | 'raw' | 'intermediate' | 'advanced'>('all')
  const activeList = ref<'public' | 'mine' | 'log'>('public')

  const marketFilters = [
    { value: 'all', label: '全部' },
    { value: 'raw', label: '原料' },
    { value: 'intermediate', label: '中间品' },
    { value: 'advanced', label: '高级品' }
  ] as const
  const listTabs = computed(() => [
    { id: 'public' as const, label: '市场挂单', count: store.marketBook.length },
    { id: 'mine' as const, label: '我的挂单', count: store.market.orders.length },
    { id: 'log' as const, label: '成交记录', count: store.market.log.length }
  ])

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
  const maxBuy = () => {
    const price = Number(priceStr.value)
    return price > 0 ? Math.floor(store.market.credit / price) : 0
  }
  const priceNum = computed(() => Number(priceStr.value))
  const amountNum = computed(() => Math.floor(Number(amountStr.value)))
  const canSubmit = computed(() => Boolean(selected.value) && Number.isFinite(priceNum.value) && priceNum.value > 0 && amountNum.value > 0)
  const totalPreview = computed(() =>
    Number.isFinite(priceNum.value) && Number.isFinite(amountNum.value) ? (priceNum.value * amountNum.value).toFixed(2) : '0.00'
  )
  const feePreview = computed(() =>
    Number.isFinite(priceNum.value) && Number.isFinite(amountNum.value)
      ? (priceNum.value * amountNum.value * store.feeRate).toFixed(2)
      : '0.00'
  )
  const priceWarning = computed(() => {
    if (!selected.value || !Number.isFinite(priceNum.value) || priceNum.value <= 0) return ''
    if (side.value === 'sell') {
      const guild = factionBuyPrice(selected.value)
      if (priceNum.value > guild + 0.001) return `卖价 ${priceNum.value.toFixed(2)} 高于公会收购价 ${guild.toFixed(2)}，公会不会接单，只能等其他玩家。`
    } else {
      const guild = factionSellPrice(selected.value)
      if (priceNum.value < guild - 0.001) return `买价 ${priceNum.value.toFixed(2)} 低于公会出售价 ${guild.toFixed(2)}，公会不会卖给你，只能等其他玩家。`
    }
    return ''
  })

  const reversedLog = computed(() => [...store.market.log].reverse().slice(0, 20))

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
    const result = store.placeOrder(side.value, selected.value, priceNum.value, amountNum.value)
    if (result.ok) {
      toast.success(`挂单已提交：${side.value === 'buy' ? '买入' : '卖出'} ${MATERIALS[selected.value].name} ×${amountNum.value}`)
      amountStr.value = '1'
    } else {
      toast.error(result.reason ?? '挂单失败')
    }
  }

  function cancel(id: string): void {
    if (store.cancelOrder(id)) toast.success('挂单已撤回')
  }

  function leftText(o: MarketOrder): string {
    const left = o.expiresAt - store.lastTickAt
    const days = Math.floor(left / 86400)
    const hours = Math.floor((left % 86400) / 3600)
    if (days > 0) return `${days} 天 ${hours} 小时后过期`
    if (hours > 0) return `${hours} 小时后过期`
    return `${Math.max(1, Math.floor(left / 60))} 分钟后过期`
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    if (Number.isInteger(n)) return String(n)
    return n.toFixed(2)
  }
</script>
