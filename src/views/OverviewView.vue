<template>
  <div v-if="planet" class="container mx-auto space-y-4 p-4 sm:space-y-6 sm:p-6">
    <!-- 星球信息 -->
    <div class="text-center">
      <div class="mb-1 flex items-center justify-center gap-2 text-sm font-semibold sm:mb-2 sm:text-base">
        {{ planet.name }}
      </div>
      <p class="text-xs text-muted-foreground sm:text-sm">
        [{{ planet.position.galaxy }}:{{ planet.position.system }}:{{ planet.position.position }}] ·
        第 {{ store.cycle.cycle }} 周目
      </p>
    </div>

    <!-- 工厂概览 -->
    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="flex flex-wrap items-center justify-between gap-2 text-base">
          <span class="flex items-center gap-2"><Factory class="h-5 w-5 text-primary" />工厂概览</span>
          <Badge :variant="powerRatio >= 1 ? 'secondary' : 'destructive'">电力 {{ Math.round(powerRatio * 100) }}%</Badge>
        </CardTitle>
        <CardDescription class="text-xs">工厂状态由核心 tick 持续结算；离线收益按最近活跃时间补算。</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-lg bg-muted/50 p-3">
            <div class="text-[11px] text-muted-foreground">建筑</div>
            <div class="text-xl font-bold tabular-nums">{{ buildingCount }}</div>
          </div>
          <div class="rounded-lg bg-muted/50 p-3">
            <div class="text-[11px] text-muted-foreground">前哨</div>
            <div class="text-xl font-bold tabular-nums">{{ store.outposts.length }}</div>
          </div>
          <div class="rounded-lg bg-muted/50 p-3">
            <div class="text-[11px] text-muted-foreground">舰船池</div>
            <div class="text-xl font-bold tabular-nums">{{ shipsTotal }}</div>
          </div>
          <div class="rounded-lg bg-muted/50 p-3">
            <div class="text-[11px] text-muted-foreground">累计发射</div>
            <div class="text-xl font-bold tabular-nums">{{ store.cycle.launchCount }}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div v-for="id in keyMaterials" :key="id" class="flex items-center gap-2 rounded-md border p-2">
            <FactoryIcon :id="id" size="md" />
            <div class="min-w-0">
              <div class="truncate text-[10px] text-muted-foreground">{{ MATERIALS[id].name }}</div>
              <div class="truncate text-sm font-semibold tabular-nums">{{ formatNumber(store.factory.stock[id] ?? 0) }}</div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <Button size="sm" @click="router.push({ path: '/base', query: { tab: 'factory' } })">进入生产</Button>
          <Button size="sm" variant="outline" @click="router.push({ path: '/base', query: { tab: 'tech' } })">科技</Button>
          <Button size="sm" variant="outline" @click="router.push({ path: '/base', query: { tab: 'outpost' } })">前哨</Button>
          <Button size="sm" variant="outline" @click="router.push({ path: '/base', query: { tab: 'launch' } })">发射</Button>
        </div>
      </CardContent>
    </Card>

    <!-- 目标 / 成就 / 排行 -->
    <Tabs default-value="campaign" class="space-y-3">
      <TabsList class="grid w-full grid-cols-3">
        <TabsTrigger value="campaign">任务</TabsTrigger>
        <TabsTrigger value="achievements">成就</TabsTrigger>
        <TabsTrigger value="leaderboard">排行</TabsTrigger>
      </TabsList>
      <TabsContent value="campaign">
        <FactoryCampaign />
      </TabsContent>
      <TabsContent value="achievements">
        <FactoryAchievements />
      </TabsContent>
      <TabsContent value="leaderboard">
        <FactoryLeaderboard />
      </TabsContent>
    </Tabs>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useRouter } from 'vue-router'
  import { Factory } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import FactoryCampaign from '@/components/factory/FactoryCampaign.vue'
  import FactoryAchievements from '@/components/factory/FactoryAchievements.vue'
  import FactoryLeaderboard from '@/components/factory/FactoryLeaderboard.vue'
  import { useGameStore } from '@/stores/gameStore'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { formatNumber } from '@/utils/format'
  import type { MaterialId } from '@/types/factory'

  const gameStore = useGameStore()
  const store = useFactoryStore()
  const router = useRouter()

  const planet = computed(() => gameStore.currentPlanet)
  const keyMaterials: MaterialId[] = ['ironPlate', 'copperPlate', 'steel', 'circuit']
  const powerRatio = computed(() => store.factory.powerRatio ?? 0)
  const buildingCount = computed(() => store.factory.buildings.length)
  const shipsTotal = computed(() => Object.values(store.ships).reduce((sum, count) => sum + (count ?? 0), 0))
</script>
