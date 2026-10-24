<template>
  <Card class="mb-4">
    <CardHeader class="pb-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <CardTitle class="flex items-center gap-2 text-sm">
          <FactoryIcon id="fluidTank" size="md" class="text-primary" />
          流体储罐
          <Badge variant="secondary" class="text-[10px]">{{ tankLevels }} 级容量</Badge>
          <Badge variant="outline" class="text-[10px]">吞吐 {{ Math.round(throughput) }}%</Badge>
        </CardTitle>
        <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>全厂流体共享，化工厂/炼油厂直接接入</span>
          <span>每种流体上限 <span class="text-foreground tabular-nums">{{ formatNumber(cap) }}</span></span>
          <Button variant="outline" size="sm" class="h-6 px-2 text-[10px]" title="前往生产页建造/升级流体储罐" @click="goFactory">
            建造储罐
          </Button>
        </div>
      </div>
    </CardHeader>
    <CardContent>
      <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="fluid in fluids" :key="fluid" class="rounded-md border p-2" :class="warning(fluid) ? 'border-destructive/40 bg-destructive/5' : ''">
          <div class="flex items-center gap-1.5">
            <FactoryIcon :id="fluid" size="sm" />
            <span class="min-w-0 flex-1 truncate text-[11px]">{{ MATERIALS[fluid].name }}</span>
            <span class="text-[10px] tabular-nums" :class="warning(fluid) ? 'text-destructive' : 'text-muted-foreground'">
              {{ formatNumber(amountOf(fluid)) }} / {{ formatNumber(cap) }}
            </span>
          </div>
          <Progress :model-value="percentOf(fluid)" class="mt-1.5 h-1" />
        </div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useRouter } from 'vue-router'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import { Progress } from '@/components/ui/progress'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS, FLUIDS } from '@/config/factory/materials'
  import { fluidCap, fluidThroughput } from '@/logic/factory/engine'
  import type { MaterialId } from '@/types/factory'

  const store = useFactoryStore()
  const router = useRouter()
  const cap = computed(() => fluidCap(store.factory))
  const throughput = computed(() => fluidThroughput(store.factory))
  const tankLevels = computed(() =>
    store.factory.buildings.filter(b => b.type === 'fluidTank' && b.enabled).reduce((sum, b) => sum + b.level, 0)
  )
  const fluids = FLUIDS

  function amountOf(id: MaterialId): number {
    return store.factory.fluids[id] ?? 0
  }

  function percentOf(id: MaterialId): number {
    return cap.value > 0 ? Math.min(100, (amountOf(id) / cap.value) * 100) : 0
  }

  function warning(id: MaterialId): boolean {
    return percentOf(id) >= 90
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    return String(Math.round(n))
  }

  function goFactory(): void {
    void router.push({ path: '/base', query: { tab: 'factory' } })
  }
</script>
