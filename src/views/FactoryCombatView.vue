<template>
  <div :class="props.embedded ? 'space-y-3' : 'container mx-auto space-y-3 p-4 sm:p-6'">
    <FactoryPageHeader
      title="前线防御"
      description="选择波次迎击锈群，观察扰动等级与防线长度；精英波与洪泛波会显著提高难度和奖励。"
      :icon="Swords"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">最高可挑战第 {{ cap }} 波</Badge>
        <Badge :variant="battle ? 'default' : 'secondary'" class="text-[10px]">{{ battle ? '战斗中' : '待命' }}</Badge>
      </template>
      <template #stats>
        <FactoryMetric label="扰动等级" :value="`${distLevel} / 8`" :icon="Activity" tone="amber" />
        <FactoryMetric label="可挑战最高波" :value="`第 ${cap} 波`" :icon="Swords" tone="primary" />
        <FactoryMetric label="防线长度" :value="`${line} 秒`" :icon="Shield" tone="sky" />
        <FactoryMetric label="累计清波" :value="totalClears" :icon="Trophy" tone="emerald" />
      </template>
    </FactoryPageHeader>

    <div class="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card class="min-w-0">
        <CardHeader class="pb-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <CardTitle class="flex items-center gap-2 text-sm"><ListOrdered class="h-4 w-4 text-primary" />波次列表</CardTitle>
            <span class="text-[10px] text-muted-foreground">清波越多，锈群强度越高</span>
          </div>
        </CardHeader>
        <CardContent>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
            <div
              v-for="n in 40"
              :key="n"
              class="rounded-lg border p-2 transition-colors"
              :class="n > cap ? 'opacity-45' : battle ? 'opacity-70' : 'hover:border-primary/40'"
            >
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-semibold">第 {{ n }} 波</span>
                <Badge variant="outline" class="text-[9px]">{{ waveKind(n) }}</Badge>
              </div>
              <div class="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>HP {{ formatNumber(waveHpAt(n)) }}</span>
                <span v-if="clearCounts[n]">已过 {{ clearCounts[n] }}</span>
                <span v-else>未通过</span>
              </div>
              <div v-if="cooldownLeft(n) > 0" class="mt-0.5 text-[9px] text-destructive">
                冷却 {{ Math.ceil(cooldownLeft(n) / 60000) }} 分
              </div>
              <div class="mt-1.5 flex gap-1">
                <Button
                  size="sm"
                  class="h-6 flex-1 px-1 text-[10px]"
                  :disabled="n > cap || !!battle || cooldownLeft(n) > 0"
                  @click="start(n)"
                >
                  挑战
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  class="h-6 px-1.5 text-[10px]"
                  title="立即出结果，奖励 80%"
                  :disabled="n > cap || !!battle || cooldownLeft(n) > 0"
                  @click="auto(n)"
                >
                  自动
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <aside class="flex min-w-0 flex-col gap-3 xl:sticky xl:top-3 xl:self-start">
        <Card v-if="battle" class="border-primary/40">
          <CardHeader class="pb-2">
            <CardTitle class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2"><span class="h-2 w-2 animate-pulse rounded-full bg-primary" />第 {{ battle.wave }} 波进行中</span>
              <Badge variant="outline" class="text-[10px]">{{ waveKind(battle.wave) }}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent class="space-y-3">
            <div>
              <div class="mb-1 flex justify-between text-[10px] text-muted-foreground"><span>锈群 HP</span><span class="tabular-nums">{{ formatNumber(battle.hp) }}</span></div>
              <Progress :model-value="hpPercent" class="h-2" />
            </div>
            <div>
              <div class="mb-1 flex justify-between text-[10px] text-muted-foreground"><span>推进进度</span><span class="tabular-nums">{{ (battle.progress * 100).toFixed(0) }}%</span></div>
              <Progress :model-value="battle.progress * 100" class="h-2" />
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
              <span v-for="(n, id) in battle.ammoUsed" :key="id"><MaterialToken :id="id as MaterialId" :amount="n" size="xs" /></span>
              <Badge v-if="battle.overload" variant="secondary" class="text-[9px]">过载</Badge>
            </div>
            <Button variant="outline" size="sm" class="w-full text-destructive hover:text-destructive" @click="store.abandonWave()">放弃（按失败结算）</Button>
          </CardContent>
        </Card>

        <Card v-else>
          <CardContent class="flex flex-col items-center gap-2 p-5 text-center">
            <div class="rounded-full bg-primary/10 p-3 text-primary"><Shield class="h-6 w-6" /></div>
            <div class="text-sm font-medium">防线待命</div>
            <p class="text-[11px] leading-relaxed text-muted-foreground">选择左侧波次发起挑战。精英波每 5 波出现，洪泛波每 20 波出现。</p>
          </CardContent>
        </Card>

        <Card v-if="lastResult">
          <CardHeader class="pb-2"><CardTitle class="text-sm">上局结果</CardTitle></CardHeader>
          <CardContent class="space-y-2">
            <Badge :variant="lastResult.won ? 'default' : 'destructive'" class="text-[10px]">
              第 {{ lastResult.wave }} 波 · {{ lastResult.won ? '胜利' : '失败' }}
            </Badge>
            <div v-if="lastResult.drops" class="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
              <span>掉落</span>
              <MaterialToken v-for="(n, id) in nonZero(lastResult.drops)" :key="id" :id="id as MaterialId" :amount="n" size="xs" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-2"><CardTitle class="text-sm">作战提示</CardTitle></CardHeader>
          <CardContent class="space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <p>· 自动结算只获得 80% 奖励，但立即出结果。</p>
            <p>· 通过后进入冷却；首次通过当天有额外奖励。</p>
            <p>· 精英波和洪泛波 HP 更高，残骸也更多。</p>
          </CardContent>
        </Card>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { toast } from 'vue-sonner'
  import { Activity, ListOrdered, Shield, Swords, Trophy } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import { Progress } from '@/components/ui/progress'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import FactoryMetric from '@/components/factory/FactoryMetric.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { defenseLine, disturbanceLevel, isElite, isFlood, waveHp } from '@/logic/factory/waves'
  import type { MaterialId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const distLevel = computed(() => disturbanceLevel(store.factory))
  const cap = computed(() => store.waveCap())
  const line = computed(() => defenseLine(store.factory))
  const battle = computed(() => store.wave.battle)
  const lastResult = computed(() => store.wave.lastResult)
  const clearCounts = computed(() => store.wave.clearCounts)
  const totalClears = computed(() => Object.values(clearCounts.value).reduce((sum, n) => sum + (n ?? 0), 0))

  const hpPercent = computed(() => {
    const b = battle.value
    if (!b) return 0
    const total = waveHp(b.wave, distLevel.value, 1)
    return Math.max(0, Math.min(100, (b.hp / total) * 100))
  })

  function waveKind(n: number): string {
    if (isFlood(n)) return '洪泛'
    if (isElite(n)) return '精英'
    return '普通'
  }

  function waveHpAt(n: number): number {
    return waveHp(n, distLevel.value, 1)
  }

  function cooldownLeft(n: number): number {
    return store.waveCooldownLeft(n)
  }

  function start(n: number) {
    if (!store.startWave(n, false)) toast.error('无法发起该波次')
  }

  function auto(n: number) {
    if (!store.autoWave(n)) toast.error('自动结算失败')
  }

  function nonZero<T extends object>(drops: T): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(drops)) if (typeof v === 'number' && v > 0) out[k] = v
    return out
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    return String(Math.round(n))
  }
</script>
