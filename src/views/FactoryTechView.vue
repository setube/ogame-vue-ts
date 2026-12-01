<template>
  <div :class="props.embedded ? 'space-y-3' : 'container mx-auto space-y-3 p-4 sm:p-6'">
    <FactoryPageHeader
      title="科技研发"
      description="每座实验室提供 1 个研究槽位；优先完成前置科技，再用无限研究持续放大产能。"
      :icon="FlaskConical"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">实验槽 {{ boundSlots }} / {{ totalLabSlots }}</Badge>
        <Badge variant="secondary" class="text-[10px]">完成 {{ doneCount }} / 42</Badge>
      </template>
      <template #stats>
        <FactoryMetric label="实验室槽位" :value="`${boundSlots} / ${totalLabSlots}`" :icon="FlaskConical" tone="primary" />
        <FactoryMetric label="已完成科技" :value="`${doneCount} / 42`" :icon="CheckCircle2" tone="emerald" />
        <FactoryMetric label="研究中" :value="activeResearch.length" :icon="Activity" tone="amber" />
        <FactoryMetric label="无限研究" :value="infiniteUnlocked ? '已解锁' : '未解锁'" :icon="Lock" tone="sky" />
      </template>
    </FactoryPageHeader>

    <Card v-if="totalLabSlots === 0" class="border-dashed">
      <CardContent class="flex flex-wrap items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <FlaskConical class="h-6 w-6 text-primary" />
          <div>
            <div class="text-sm font-medium">还没有可用的实验室</div>
            <div class="text-xs text-muted-foreground">先在生产页建造实验室，研究才能开始。</div>
          </div>
        </div>
        <Button size="sm" @click="goFactory">去建造实验室</Button>
      </CardContent>
    </Card>

    <!-- 进行中的研究 -->
    <div v-if="activeResearch.length" class="space-y-2">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-semibold">正在研究</h3>
        <span class="text-[10px] text-muted-foreground">{{ activeResearch.length }} 项并行</span>
      </div>
      <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      <Card v-for="row in activeResearch" :key="row.techId" class="border-primary/30">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center justify-between text-sm">
            <span class="flex items-center gap-2"><span class="h-2 w-2 animate-pulse rounded-full bg-primary" />{{ row.name }}</span>
            <div class="flex items-center gap-1">
              <Badge v-if="row.state !== 'running'" variant="outline" class="text-[10px] text-amber-600">
                {{ row.stateLabel }}
              </Badge>
              <Badge variant="outline" class="text-[10px]">{{ row.slots }} 槽</Badge>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-2">
          <Progress :model-value="row.percent" class="h-2" />
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>{{ Math.floor(row.progress) }} / {{ row.cost }}</span>
            <Button variant="ghost" size="sm" class="h-6 px-2 text-xs" @click="cancel(row.techId)">取消</Button>
          </div>
          <div class="grid grid-cols-2 gap-1">
            <div
              v-for="pack in packStatus(row.techId)"
              :key="pack.id"
              class="min-w-0 rounded bg-muted/50 px-1.5 py-1 text-[10px] text-muted-foreground"
            >
              <div class="flex items-center gap-1">
                <FactoryIcon :id="pack.id" size="xs" />
                <span class="min-w-0 flex-1 truncate">{{ pack.name }}</span>
                <span class="tabular-nums">{{ pack.consumed }} / {{ pack.required }}</span>
              </div>
              <Progress :model-value="packPercent(pack)" class="mt-1 h-1" />
            </div>
          </div>
          <div class="text-[10px] text-muted-foreground">已消耗 / 总需求</div>
        </CardContent>
      </Card>
      </div>
    </div>

    <!-- 筛选与搜索 -->
    <div class="flex flex-wrap items-center gap-2 rounded-xl border bg-card/70 p-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative w-full sm:w-56">
          <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="search" placeholder="搜索科技或解锁内容…" class="h-8 pl-8 text-xs" />
        </div>
        <Button
          v-for="filter in statusFilters"
          :key="filter.value"
          size="sm"
          :variant="statusFilter === filter.value ? 'secondary' : 'ghost'"
          class="h-8 text-xs"
          @click="statusFilter = filter.value"
        >
          {{ filter.label }}
        </Button>
      </div>
      <span class="ml-auto text-[10px] text-muted-foreground">{{ filteredCount }} 项</span>
    </div>

    <!-- 六层科技 -->
    <div v-for="group in visibleLayers" :key="group.layer" class="mb-5">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <h3 class="text-sm font-medium">第 {{ group.layer }} 层</h3>
        <div class="flex items-center gap-1.5">
          <MaterialToken v-for="p in layerPacks(group.layer)" :key="p" :id="p" size="xs" hide-name />
        </div>
        <span class="text-xs text-muted-foreground">{{ group.items.length }} 项</span>
      </div>
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <Card
          v-for="tech in group.items"
          :key="tech.id"
          class="flex flex-col"
          :class="statusOf(tech).done ? 'opacity-80' : statusOf(tech).researching ? 'border-primary/40' : ''"
        >
          <CardHeader class="pb-2">
            <div class="flex items-start justify-between gap-2">
              <CardTitle class="flex items-center gap-1.5 text-sm">
                <span class="text-xs tabular-nums text-muted-foreground">#{{ tech.index }}</span>
                {{ tech.name }}
              </CardTitle>
              <Badge v-if="statusOf(tech).done" variant="secondary" class="shrink-0 text-[10px]">已完成</Badge>
              <Badge v-else-if="statusOf(tech).researching" variant="outline" class="shrink-0 text-[10px] text-primary">研究中</Badge>
              <Badge v-else-if="statusOf(tech).available" variant="outline" class="shrink-0 text-[10px]">可研究</Badge>
              <Badge v-else variant="outline" class="shrink-0 text-[10px] text-muted-foreground">未解锁</Badge>
            </div>
          </CardHeader>
          <CardContent class="flex flex-1 flex-col gap-2">
            <div class="flex items-center justify-between text-xs text-muted-foreground">
              <span>研究需求 <span class="font-medium text-foreground tabular-nums">{{ tech.cost }}</span></span>
              <span class="text-[10px]">{{ tech.layer }} 层</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
              <span>科技包消耗</span>
              <span v-for="pack in layerPacks(tech.layer)" :key="pack" class="flex items-center gap-0.5">
                <FactoryIcon :id="pack" size="xs" />
                {{ MATERIALS[pack].name }} ×{{ tech.cost }}
              </span>
            </div>
            <div v-if="tech.requires.length" class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-muted-foreground">前置</span>
              <Badge v-for="r in tech.requires" :key="r" variant="outline" class="text-[10px]" :class="doneSet.has(r) ? 'text-primary' : 'text-muted-foreground'">
                {{ TECH_MAP[r].name }}
              </Badge>
            </div>
            <div class="text-xs leading-relaxed text-muted-foreground">
              解锁：<span class="text-foreground">{{ tech.unlocks.join('、') }}</span>
            </div>
            <div v-if="statusOf(tech).researching" class="space-y-1">
              <Progress :model-value="statusOf(tech).percent" class="h-1.5" />
              <div class="flex items-center justify-between text-[10px] text-muted-foreground">
                <span class="tabular-nums">{{ Math.floor(statusOf(tech).progress) }} / {{ tech.cost }}</span>
                <span :class="statusOf(tech).state !== 'running' ? 'text-amber-600 dark:text-amber-400' : ''">
                  {{ statusOf(tech).stateLabel }}
                </span>
              </div>
            </div>
            <div class="mt-auto pt-1">
              <template v-if="statusOf(tech).available">
                <Button size="sm" class="w-full" @click="start(tech.id)">开始研究</Button>
                <p v-if="totalLabSlots === 0" class="mt-1 text-[10px] text-muted-foreground">需要先建造实验室</p>
                <p v-else-if="boundSlots >= totalLabSlots" class="mt-1 text-[10px] text-muted-foreground">实验室槽位已满</p>
              </template>
              <Button v-else-if="statusOf(tech).researching" size="sm" variant="outline" class="w-full" @click="cancel(tech.id)">取消研究</Button>
              <span v-else-if="!statusOf(tech).done" class="text-xs text-muted-foreground">完成前置科技后解锁</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <div v-if="visibleLayers.length === 0" class="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
      没有匹配的科技
    </div>

    <!-- 无限研究 -->
    <div class="mb-5">
      <div class="mb-2 flex items-center gap-2">
        <h3 class="text-sm font-medium">无限研究</h3>
        <Badge v-if="!infiniteUnlocked" variant="outline" class="gap-1 text-[10px] text-muted-foreground">
          <Lock class="h-3 w-3" />完成「无限研究」后解锁
        </Badge>
      </div>
      <div v-if="infiniteUnlocked" class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card v-for="meta in INFINITE_RESEARCH" :key="meta.id">
          <CardHeader class="pb-2">
            <CardTitle class="text-sm">{{ meta.name }}</CardTitle>
            <CardDescription class="text-xs">{{ meta.effect }}</CardDescription>
          </CardHeader>
          <CardContent class="space-y-2">
            <div class="text-xs text-muted-foreground">
              等级 <span class="font-medium text-foreground tabular-nums">{{ levelOf(meta.id) }}</span>
              · 本次 <span class="font-medium text-foreground tabular-nums">{{ costOf(meta) }}</span> 单位/包
            </div>
            <Button size="sm" :disabled="!affordInfinite(meta)" @click="buy(meta.id)">升级</Button>
          </CardContent>
        </Card>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useRouter } from 'vue-router'
  import { toast } from 'vue-sonner'
  import { Activity, CheckCircle2, FlaskConical, Lock, Search } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import { Progress } from '@/components/ui/progress'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import FactoryMetric from '@/components/factory/FactoryMetric.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { INFINITE_RESEARCH, LAYER_PACKS, TECH_MAP, TECHS } from '@/config/factory/techs'
  import { MATERIALS } from '@/config/factory/materials'
  import { materialToastIcon } from '@/utils/toastIcons'
  import type { InfiniteResearchId, MaterialId, SlotStatus, TechId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()
  const router = useRouter()

  const doneSet = computed(() => new Set(store.factory.techs))
  const doneCount = computed(() => store.factory.techs.length)
  const totalLabSlots = computed(() =>
    store.factory.buildings.filter(b => b.type === 'lab' && b.enabled).reduce((a, b) => a + b.slots.length, 0)
  )
  const boundSlots = computed(() =>
    store.factory.buildings.filter(b => b.type === 'lab').reduce((a, b) => a + b.slots.filter(s => s.techId).length, 0)
  )

  type ResearchState = SlotStatus | 'disabled'

  const RESEARCH_STATE_LABEL: Record<ResearchState, string> = {
    running: '研究中',
    starved: '等待科技包',
    blocked: '输出堵塞',
    undervolt: '电力不足',
    throttled: '限流',
    idle: '等待中',
    standby: '备用',
    disabled: '实验室已停用'
  }

  /** 实验室槽位里实际绑定的科技；研究进度可能还是 0，不能只用进度判断“研究中” */
  const researchSlots = computed(() => {
    const map = new Map<TechId, Array<{ status: SlotStatus; enabled: boolean }>>()
    for (const inst of store.factory.buildings) {
      if (inst.type !== 'lab') continue
      for (const slot of inst.slots) {
        if (!slot.techId) continue
        const list = map.get(slot.techId) ?? []
        list.push({ status: slot.status, enabled: inst.enabled })
        map.set(slot.techId, list)
      }
    }
    return map
  })

  function researchStateOf(techId: TechId): ResearchState {
    const slots = researchSlots.value.get(techId) ?? []
    const enabled = slots.filter(slot => slot.enabled)
    if (enabled.length === 0) return 'disabled'
    if (enabled.some(slot => slot.status === 'running')) return 'running'
    if (enabled.some(slot => slot.status === 'undervolt')) return 'undervolt'
    if (enabled.some(slot => slot.status === 'starved')) return 'starved'
    if (enabled.some(slot => slot.status === 'blocked')) return 'blocked'
    return 'idle'
  }

  const infiniteUnlocked = computed(() => store.factory.techs.includes('infiniteResearch'))
  const search = ref('')
  const statusFilters = [
    { value: 'all', label: '全部' },
    { value: 'available', label: '可研究' },
    { value: 'researching', label: '研究中' },
    { value: 'done', label: '已完成' },
    { value: 'locked', label: '未解锁' }
  ] as const
  const statusFilter = ref<(typeof statusFilters)[number]['value']>('all')

  function statusOf(tech: (typeof TECHS)[number]) {
    const done = store.factory.techs.includes(tech.id)
    const progress = store.factory.researchProgress[tech.id] ?? 0
    // 槽位一旦绑定就算“研究中”，即使因为缺电/缺科技包导致进度仍为 0
    const researching = !done && (researchSlots.value.get(tech.id)?.length ?? 0) > 0
    const available = !done && !researching && tech.requires.every(r => store.factory.techs.includes(r))
    const state = researching ? researchStateOf(tech.id) : 'idle'
    return {
      done,
      researching,
      available,
      locked: !done && !researching && !available,
      progress,
      percent: Math.min(100, (progress / tech.cost) * 100),
      cost: tech.cost,
      state,
      stateLabel: researching ? RESEARCH_STATE_LABEL[state] : ''
    }
  }

  const activeResearch = computed(() =>
    TECHS.map(t => ({ ...t, ...statusOf(t) }))
      .filter(t => t.researching)
      .map(t => ({
        techId: t.id,
        name: t.name,
        cost: t.cost,
        progress: Math.floor(t.progress),
        percent: t.percent,
        slots: slotCountOf(t.id),
        state: t.state,
        stateLabel: t.stateLabel
      }))
  )

  const visibleLayers = computed(() => {
    const query = search.value.trim().toLowerCase()
    return [1, 2, 3, 4, 5, 6]
      .map(layer => ({
        layer,
        items: TECHS.filter(tech => {
          if (tech.layer !== layer) return false
          const status = statusOf(tech)
          if (statusFilter.value !== 'all' && !status[statusFilter.value]) return false
          if (!query) return true
          return tech.name.toLowerCase().includes(query) || tech.unlocks.join(' ').toLowerCase().includes(query)
        })
      }))
      .filter(group => group.items.length > 0)
  })
  const filteredCount = computed(() => visibleLayers.value.reduce((sum, group) => sum + group.items.length, 0))

  function layerPacks(layer: number): MaterialId[] {
    return (LAYER_PACKS[layer] as MaterialId[]) ?? []
  }

  function slotCountOf(techId: TechId): number {
    return store.factory.buildings.filter(b => b.type === 'lab').reduce((a, b) => a + b.slots.filter(s => s.techId === techId).length, 0)
  }

  function packStatus(techId: TechId) {
    const tech = TECH_MAP[techId]
    const progress = store.factory.researchProgress[techId] ?? 0
    return layerPacks(tech.layer).map(id => ({
      id,
      name: MATERIALS[id]?.name ?? id,
      consumed: Math.floor(progress),
      required: tech.cost
    }))
  }

  function packPercent(pack: { consumed: number; required: number }): number {
    return pack.required > 0 ? Math.min(100, (pack.consumed / pack.required) * 100) : 0
  }

  function start(techId: TechId) {
    const tech = TECH_MAP[techId]
    if (!tech) return
    if (totalLabSlots.value === 0) {
      toast.error('无法开始研究', { description: '需要先在基地生产页建造实验室。' })
      return
    }
    if (boundSlots.value >= totalLabSlots.value) {
      toast.error('无法开始研究', { description: `实验室 ${boundSlots.value}/${totalLabSlots.value} 槽已满，请取消一项研究或增建实验室。` })
      return
    }
    const missingTech = tech.requires.filter(required => !store.factory.techs.includes(required))
    if (missingTech.length) {
      toast.error('前置科技未完成', {
        description: `需要先完成：${missingTech.map(id => TECH_MAP[id]?.name ?? id).join('、')}`
      })
      return
    }

    const packs = layerPacks(tech.layer)
    const missingPacks = packs.filter(pack => (store.factory.stock[pack] ?? 0) < 1)
    if (missingPacks.length) {
      toast.error('缺少研究科技包', {
        description: `需要：${missingPacks.map(id => MATERIALS[id]?.name ?? id).join('、')} 各至少 1 个`,
        icon: materialToastIcon(missingPacks[0]!)
      })
      return
    }

    if (!store.startResearch(techId)) {
      toast.error('无法开始研究', { description: '实验室当前不可用，请检查实验室是否已启用。' })
      return
    }
    toast.success(`已开始研究：${tech.name}`, {
      description: `正在消耗 ${packs.map(id => MATERIALS[id]?.name ?? id).join('、')}`,
      icon: materialToastIcon(packs[0]!)
    })
  }

  function cancel(techId: TechId) {
    let cancelled = false
    for (const inst of store.factory.buildings) {
      if (inst.type !== 'lab') continue
      inst.slots.forEach((slot, index) => {
        if (slot.techId === techId && store.cancelResearch(inst.id, index)) cancelled = true
      })
    }
    if (cancelled) toast.success(`已取消研究：${TECH_MAP[techId].name}`)
    else toast.info('该研究已经没有可取消的实验室槽位')
  }

  function goFactory() {
    void router.push({ path: '/base', query: { tab: 'factory' } })
  }

  function levelOf(id: InfiniteResearchId): number {
    return store.factory.infiniteResearch[id]
  }

  function costOf(meta: (typeof INFINITE_RESEARCH)[number]): number {
    return Math.round(meta.baseCost * Math.pow(meta.growth, levelOf(meta.id)))
  }

  const ALL_PACKS: MaterialId[] = ['automationPack', 'logisticPack', 'chemicalPack', 'militaryPack', 'productionPack', 'utilityPack']
  function affordInfinite(meta: (typeof INFINITE_RESEARCH)[number]): boolean {
    const cost = costOf(meta)
    return ALL_PACKS.every(p => (store.factory.stock[p] ?? 0) >= cost)
  }

  function buy(id: InfiniteResearchId) {
    const meta = INFINITE_RESEARCH.find(entry => entry.id === id)
    if (!meta) return
    const cost = costOf(meta)
    const missing = ALL_PACKS.filter(pack => (store.factory.stock[pack] ?? 0) < cost)
    if (missing.length) {
      toast.error('科技包不足', {
        description: `还缺：${missing.map(pack => `${MATERIALS[pack]?.name ?? pack} ×${cost}`).join('、')}`,
        icon: materialToastIcon(missing[0]!)
      })
      return
    }
    if (store.buyInfinite(id)) {
      toast.success(`无限研究已升级：${meta.name}`, { icon: materialToastIcon('productionPack') })
    }
  }
</script>
