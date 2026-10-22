<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare" class="pb-2">
      <CardTitle class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span class="flex items-center gap-1.5"><Trophy class="h-4 w-4 text-primary" />工厂排行榜</span>
        <span class="text-[11px] font-normal text-muted-foreground">第 {{ store.cycle.cycle }} 周目 · 每小时刷新</span>
      </CardTitle>
      <CardDescription class="text-xs">产能按最近 60 秒平均秒产 × 基础价折算；联机模式并入其他玩家。</CardDescription>
    </CardHeader>
    <CardContent class="space-y-3" :class="bare ? 'p-0' : ''">
      <div v-if="bare" class="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>第 {{ store.cycle.cycle }} 周目 · 每小时刷新</span>
        <span>产能按最近 60 秒平均秒产折算</span>
      </div>
      <div class="flex flex-wrap gap-1">
        <Button
          v-for="category in categories"
          :key="category.key"
          size="sm"
          :variant="active === category.key ? 'default' : 'outline'"
          @click="active = category.key"
        >
          {{ category.label }}
        </Button>
      </div>

      <div class="space-y-1">
        <div
          v-for="(entry, index) in visible"
          :key="entry.id"
          class="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs"
          :class="entry.isSelf ? 'bg-primary/10' : 'bg-muted/40'"
        >
          <span class="w-6 shrink-0 text-center tabular-nums text-muted-foreground">{{ index + 1 }}</span>
          <span class="min-w-0 flex-1 truncate font-medium">{{ entry.name }}</span>
          <span class="tabular-nums">{{ formatValue(entry.value) }}</span>
          <Badge v-if="entry.isSelf" variant="secondary" class="text-[10px]">我</Badge>
        </div>
        <div v-if="visible.length === 0" class="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
          暂无排行数据
        </div>
      </div>

      <div v-if="selfRank > visible.length" class="text-[11px] text-muted-foreground">
        我的排名：第 {{ selfRank }} 名 · {{ formatValue(selfEntry.value) }}
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { Trophy } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Badge } from '@/components/ui/badge'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { useNetStore } from '@/stores/netStore'
  import { useGameStore } from '@/stores/gameStore'
  import { factoryScoreOf, type FactoryScore } from '@/logic/factory/leaderboard'
  import { formatNumber } from '@/utils/format'

  defineProps<{ bare?: boolean }>()

  const store = useFactoryStore()
  const netStore = useNetStore()
  const gameStore = useGameStore()

  type Category = 'production' | 'launchCount' | 'maxWave' | 'outposts'

  const categories: Array<{ key: Category; label: string }> = [
    { key: 'production', label: '产能' },
    { key: 'launchCount', label: '发射' },
    { key: 'maxWave', label: '波次' },
    { key: 'outposts', label: '前哨' }
  ]
  const active = ref<Category>('production')

  interface Entry {
    id: string
    name: string
    isSelf: boolean
    value: number
  }

  const selfScore = computed<FactoryScore>(() => factoryScoreOf(store.account))

  const entries = computed<Entry[]>(() => {
    const list: Entry[] = [
      { id: 'self', name: '我', isSelf: true, value: selfScore.value[active.value] }
    ]
    for (const profile of netStore.players) {
      if (profile.id === gameStore.player.id) continue
      const score = profile.factory
      if (!score || score.cycle !== selfScore.value.cycle) continue
      list.push({ id: profile.id, name: profile.name, isSelf: false, value: score[active.value] })
    }
    return list.sort((a, b) => b.value - a.value)
  })

  const visible = computed(() => entries.value.slice(0, 50))
  const selfEntry = computed(() => entries.value.find(entry => entry.isSelf) ?? { value: 0 } as Entry)
  const selfRank = computed(() => entries.value.findIndex(entry => entry.isSelf) + 1)

  function formatValue(value: number): string {
    if (active.value === 'production') return formatNumber(Math.round(value))
    return formatNumber(value)
  }
</script>
