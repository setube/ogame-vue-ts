<template>
  <div :class="props.embedded ? 'space-y-3' : 'container mx-auto space-y-3 p-4 sm:p-6'">
    <FactoryPageHeader
      compact
      title="发射中心"
      description="装配火箭、选择载荷并确认周目重置；右侧指挥栏会实时校验发射条件。"
      :icon="Rocket"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">当前第 {{ store.cycle.cycle }} 周目 / 12</Badge>
        <Badge :variant="canLaunch ? 'default' : 'secondary'" class="text-[10px]">{{ canLaunch ? '可以发射' : '准备中' }}</Badge>
      </template>
      <template #stats>
        <FactoryMetric label="当前周目" :value="`第 ${store.cycle.cycle} 周目`" :icon="RotateCcw" tone="primary" />
        <FactoryMetric label="累计发射" :value="`${store.cycle.launchCount} 次`" :icon="Rocket" tone="sky" />
        <FactoryMetric label="火箭就绪" :value="`${store.factory.rockets ?? 0} 枚`" :icon="PackageCheck" tone="emerald" />
        <FactoryMetric label="发射井槽位" :value="siloSlots" :icon="Factory" tone="amber" />
      </template>
    </FactoryPageHeader>

    <div class="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div class="min-w-0 space-y-3">
        <Card>
          <CardHeader class="pb-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle class="flex items-center gap-2 text-sm"><FactoryIcon id="rocketSilo" size="md" class="text-foreground" />发射井装配</CardTitle>
              <Badge variant="outline" class="text-[10px]">{{ siloSlots }} 个并行槽位</Badge>
            </div>
            <CardDescription class="text-xs">每枚火箭 = 火箭部件 ×{{ ROCKET_PARTS }} · 单槽装配 {{ ROCKET_ASSEMBLY_SECONDS }} 秒</CardDescription>
          </CardHeader>
          <CardContent class="space-y-2">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <MaterialToken id="rocketPart" :amount="rocketParts" size="xs" />
              <span class="text-muted-foreground">火箭就绪 <span class="text-foreground tabular-nums">{{ store.factory.rockets ?? 0 }}</span></span>
              <span v-if="siloSlots === 0" class="text-muted-foreground">尚未建造发射井</span>
            </div>
            <div v-if="silos.length" class="grid gap-2 sm:grid-cols-2">
              <div v-for="silo in silos" :key="silo.id" class="rounded-md border bg-muted/20 p-2">
                <div class="mb-1 flex items-center justify-between text-[10px]">
                  <span class="font-medium">发射井 Lv{{ silo.level }} · {{ silo.slots.length }} 槽</span>
                  <span class="text-muted-foreground">{{ rocketParts >= ROCKET_PARTS ? '装配中' : '缺火箭部件' }}</span>
                </div>
                <div class="grid grid-cols-8 gap-1">
                  <div v-for="(slot, i) in silo.slots" :key="i" class="h-1.5 overflow-hidden rounded bg-muted">
                    <div class="h-full bg-primary transition-all" :style="{ width: `${(slot.progress * 100).toFixed(0)}%` }" />
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <div>
          <div class="mb-2 flex items-center justify-between">
            <h3 class="text-sm font-semibold">载荷配置</h3>
            <span class="text-[10px] text-muted-foreground">持有载荷会自动携带</span>
          </div>
          <div class="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            <Card v-for="p in payloads" :key="p.id" class="h-[176px]" :class="owned(p.id) < 1 ? 'opacity-60' : 'border-primary/25'">
              <CardContent class="flex h-full flex-col gap-2 p-3">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-2">
                    <div class="rounded-md bg-primary/10 p-1.5 text-primary"><component :is="p.icon" class="h-4 w-4" /></div>
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium">{{ p.name }}</div>
                      <div class="text-[10px] text-muted-foreground">{{ p.desc }}</div>
                    </div>
                  </div>
                  <Badge variant="outline" class="shrink-0 text-[9px]">持有 {{ owned(p.id) }}</Badge>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                  <MaterialToken v-for="(n, id) in p.cost" :key="id" :id="id as MaterialId" :amount="n" size="xs" />
                </div>
                <template v-if="p.id === 'dataCore'">
                  <Select v-model="selectedTech">
                    <SelectTrigger class="h-8 text-xs"><SelectValue placeholder="选择继承科技" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem v-for="t in store.factory.techs" :key="t" :value="t">{{ TECH_MAP[t].name }}</SelectItem>
                    </SelectContent>
                  </Select>
                </template>
                <template v-else-if="p.id === 'industrialSeed'">
                  <Select v-model="selectedBuilding">
                    <SelectTrigger class="h-8 text-xs"><SelectValue placeholder="选择保留建筑" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem v-for="b in store.factory.buildings" :key="b.id" :value="b.id">{{ BUILDINGS[b.type].name }} Lv{{ b.level }}</SelectItem>
                    </SelectContent>
                  </Select>
                </template>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <aside class="flex min-w-0 flex-col gap-3 xl:sticky xl:top-3 xl:self-start">
        <Card class="border-primary/25">
          <CardHeader class="pb-2">
            <CardTitle class="flex items-center gap-2 text-sm"><Rocket class="h-4 w-4 text-primary" />发射确认</CardTitle>
          </CardHeader>
          <CardContent class="space-y-3">
            <div class="rounded-lg border bg-muted/20 p-2 text-center">
              <div class="text-[10px] text-muted-foreground">下一周目</div>
              <div class="text-xl font-semibold tabular-nums">第 {{ nextCycleLabel }} 周目</div>
            </div>
            <div class="space-y-1.5 text-[11px]">
              <div class="flex items-center justify-between rounded-md border px-2 py-1.5">
                <span class="flex items-center gap-1.5"><Rocket class="h-3.5 w-3.5 text-primary" />火箭</span>
                <span :class="(store.factory.rockets ?? 0) > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'">
                  {{ store.factory.rockets ?? 0 }} / 1
                </span>
              </div>
              <div class="flex items-center justify-between rounded-md border px-2 py-1.5">
                <span class="flex items-center gap-1.5"><Sprout class="h-3.5 w-3.5 text-primary" />种子舱</span>
                <span :class="owned('seedPod') > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'">
                  {{ owned('seedPod') }} / 1
                </span>
              </div>
              <div class="flex items-center justify-between rounded-md border px-2 py-1.5">
                <span class="text-muted-foreground">携带载荷</span>
                <span class="tabular-nums">{{ carriedCount }} 种</span>
              </div>
            </div>
            <Button class="w-full" :disabled="!canLaunch" @click="launch">
              <Rocket class="mr-1 h-4 w-4" />发射进入第 {{ nextCycleLabel }} 周目
            </Button>
            <p v-if="!canLaunch" class="text-center text-[10px] text-muted-foreground">
              {{ (store.factory.rockets ?? 0) < 1 ? '缺少火箭' : '缺少种子舱' }}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-2"><CardTitle class="text-sm">周目重置说明</CardTitle></CardHeader>
          <CardContent class="space-y-2 text-[11px] leading-5 text-muted-foreground">
            <div class="rounded-md border border-primary/20 bg-primary/5 p-2">
              <div class="mb-0.5 font-medium text-primary">保留</div>
              装备、工程服、无限研究、循环残片、暗物质、星图、成就、矿石方案。
            </div>
            <div class="rounded-md border border-destructive/20 bg-destructive/5 p-2">
              <div class="mb-0.5 font-medium text-destructive">清零</div>
              建筑（除工业种子）、库存（除物资舱）、科技（除数据核心）、载荷、前哨、波次记录、派系声望减半。
            </div>
          </CardContent>
        </Card>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { toast } from 'vue-sonner'
  import { Database, Factory, Map, Package, PackageCheck, Rocket, RotateCcw, Sprout } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import FactoryMetric from '@/components/factory/FactoryMetric.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { TECH_MAP } from '@/config/factory/techs'
  import { ROCKET_ASSEMBLY_SECONDS, ROCKET_PARTS } from '@/config/factory/balance'
  import { nextCycle } from '@/logic/factory/cycle'
  import type { MaterialId, PayloadId, TechId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const selectedTech = ref<TechId | ''>('')
  const selectedBuilding = ref('')

  const payloads = [
    { id: 'seedPod' as PayloadId, name: '种子舱', desc: '解锁下一周目（必需）', icon: Sprout, cost: { steel: 100 } },
    { id: 'dataCore' as PayloadId, name: '数据核心', desc: '继承 1 项科技', icon: Database, cost: { processingUnit: 50 } },
    { id: 'industrialSeed' as PayloadId, name: '工业种子', desc: '保留 1 座建筑实例的等级', icon: Factory, cost: { lowDensityStructure: 50 } },
    { id: 'cargoPod' as PayloadId, name: '物资舱', desc: '下一周目初始材料 ×1 万', icon: Package, cost: { steel: 500 } },
    { id: 'starChart' as PayloadId, name: '星图阵列', desc: '继承全部已发现星系', icon: Map, cost: { processingUnit: 200, solarPanel: 50 } }
  ]

  const silos = computed(() => store.factory.buildings.filter(b => b.type === 'rocketSilo'))
  const siloSlots = computed(() => silos.value.reduce((a, b) => a + b.slots.length, 0))
  const rocketParts = computed(() => store.factory.stock.rocketPart ?? 0)
  const canLaunch = computed(() => (store.factory.rockets ?? 0) >= 1 && (store.factory.payloads.seedPod ?? 0) >= 1)
  const nextCycleLabel = computed(() => nextCycle(store.cycle.cycle))
  const carriedCount = computed(() => payloads.filter(p => owned(p.id) > 0).length)

  function owned(id: PayloadId): number {
    return store.factory.payloads[id] ?? 0
  }

  function launch() {
    const selection = {
      tech: selectedTech.value || undefined,
      buildingInstanceId: selectedBuilding.value || undefined
    }
    const result = store.launchRocket(selection)
    if (result.ok) {
      toast.success(`已发射，进入第 ${store.cycle.cycle} 周目`)
      selectedTech.value = ''
      selectedBuilding.value = ''
    } else {
      toast.error(result.reason ?? '发射失败')
    }
  }
</script>
