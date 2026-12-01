<template>
  <Card class="flex min-h-0 flex-1 flex-col gap-0 p-0">
    <CardHeader class="shrink-0 p-3 pb-2">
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
    <CardContent class="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 pt-0">
      <template v-if="activeList === 'public'">
        <div v-if="!store.marketBook.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
          暂无公开挂单
        </div>
        <div v-else class="grid gap-1.5">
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

      <template v-else-if="activeList === 'mine'">
        <div v-if="!store.market.orders.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
          暂无我的挂单
        </div>
        <div v-else class="grid gap-1.5">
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

      <template v-else-if="activeList === 'log'">
        <div v-if="!reversedLog.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
          暂无成交记录
        </div>
        <div v-else class="overflow-hidden rounded-lg border">
          <div
            v-for="(e, i) in reversedLog"
            :key="i"
            class="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b px-2 py-1.5 text-[11px] last:border-b-0"
          >
            <FactoryIcon :id="e.material" size="sm" />
            <span>{{ e.side === 'buy' ? '买入' : '卖出' }} {{ MATERIALS[e.material].name }} ×{{ formatNumber(e.units) }}</span>
            <span class="tabular-nums text-muted-foreground">@ {{ e.price }}</span>
            <span class="text-muted-foreground">{{ e.counterparty === 'faction' ? '公会' : '玩家' }}</span>
            <span v-if="e.fee > 0" class="ml-auto tabular-nums text-muted-foreground">费 {{ e.fee.toFixed(2) }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <div v-if="!notices.length" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
          暂无失败或过期通知
        </div>
        <div v-else class="grid gap-1.5">
          <div v-for="notice in notices" :key="notice.id" class="rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
            {{ notice.text }}
          </div>
        </div>
      </template>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { toast } from 'vue-sonner'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import type { MarketOrder } from '@/logic/factory/market'

  const store = useFactoryStore()
  const activeList = ref<'public' | 'mine' | 'log' | 'notices'>('public')
  const listTabs = computed(() => [
    { id: 'public' as const, label: '市场挂单', count: store.marketBook.length },
    { id: 'mine' as const, label: '我的挂单', count: store.market.orders.length },
    { id: 'log' as const, label: '成交记录', count: store.market.log.length },
    { id: 'notices' as const, label: '通知', count: store.market.notices?.length ?? 0 }
  ])
  const reversedLog = computed(() => [...store.market.log].reverse().slice(0, 20))
  const notices = computed(() => [...(store.market.notices ?? [])].reverse())

  function cancel(id: string): void {
    if (store.cancelOrder(id)) toast.success('挂单已撤回')
  }

  function leftText(o: MarketOrder): string {
    const now = o.expiresAt > 1_000_000_000 ? Date.now() / 1000 : store.lastTickAt
    const left = o.expiresAt - now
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
