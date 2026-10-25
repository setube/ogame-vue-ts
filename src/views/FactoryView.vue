<template>
  <div :class="props.embedded ? '' : 'container mx-auto p-4 sm:p-6'">
    <!-- 状态条 -->
    <div class="mb-4 grid gap-3 sm:mb-6 sm:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader class="pb-2">
          <CardDescription class="flex items-center gap-1.5 text-xs">
            <Zap class="h-3.5 w-3.5 text-amber-500" /> 电力负载
          </CardDescription>
          <CardTitle class="text-lg tabular-nums">{{ formatPower(totalUsed) }} / {{ formatPower(totalInstalled) }}</CardTitle>
        </CardHeader>
        <CardContent class="space-y-0.5">
          <div v-for="tag in powerTags" :key="tag.key" class="flex items-center gap-1 text-[11px]">
            <Zap class="h-3 w-3" :class="tag.color" />
            <span class="text-muted-foreground">{{ tag.label }}</span>
            <span class="ml-auto tabular-nums">{{ formatPower(tag.used) }}/{{ formatPower(tag.installed) }}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-2">
          <CardDescription class="flex items-center gap-1.5 text-xs">
            <Warehouse class="h-3.5 w-3.5" /> 仓储上限
          </CardDescription>
          <CardTitle class="text-lg tabular-nums">{{ formatNumber(storage) }}</CardTitle>
        </CardHeader>
        <CardContent>
          <div class="text-xs text-muted-foreground">每种物品</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-2">
          <CardDescription class="flex items-center gap-1.5 text-xs">
            <Factory class="h-3.5 w-3.5" /> 建筑实例
          </CardDescription>
          <CardTitle class="text-lg tabular-nums">{{ store.factory.buildings.length }} / {{ MAX_INSTANCES }}</CardTitle>
        </CardHeader>
        <CardContent>
          <div class="text-xs text-muted-foreground">{{ runningCount }} 座运行中</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="pb-2">
          <CardDescription class="flex items-center gap-1.5 text-xs">
            <FlaskConical class="h-3.5 w-3.5" /> 已完成科技
          </CardDescription>
          <CardTitle class="text-lg tabular-nums">{{ store.factory.techs.length }} / 42</CardTitle>
        </CardHeader>
        <CardContent>
          <div class="text-xs text-muted-foreground">{{ store.factory.techs.length ? '研究推进中' : '尚未开始研究' }}</div>
        </CardContent>
      </Card>
    </div>

    <!-- 生产工具：按需打开，避免把长面板堆在建筑列表上方 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <FactoryToolDialog label="配给优先级" title="配给优先级" :icon="ListOrdered">
        <FactoryPriority bare />
      </FactoryToolDialog>
      <FactoryToolDialog label="产线模板" title="产线模板" :icon="LayoutTemplate">
        <FactoryTemplates bare />
      </FactoryToolDialog>
      <FactoryToolDialog label="生产诊断" title="生产诊断" :icon="Activity">
        <FactoryDiagnostics bare />
      </FactoryToolDialog>
    </div>

    <!-- 建筑分组筛选 -->
    <div class="mb-3 flex flex-wrap items-center gap-1">
      <Button
        v-for="name in groupTabs"
        :key="name"
        size="sm"
        :variant="activeGroup === name ? 'default' : 'outline'"
        class="h-7 px-2.5 text-xs"
        @click="activeGroup = name"
      >
        {{ name }}
        <span v-if="name !== '全部'" class="ml-1 text-[10px] opacity-70">{{ groupCount(name) }}</span>
      </Button>
    </div>

    <!-- 建筑搜索与状态筛选 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <div class="relative w-full sm:w-64">
        <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="search" placeholder="搜索建筑名称 / 描述…" class="h-8 pl-8 text-xs" />
      </div>
      <Button
        v-for="filter in buildFilters"
        :key="filter.value"
        size="sm"
        :variant="buildFilter === filter.value ? 'secondary' : 'ghost'"
        class="h-8 text-xs"
        @click="buildFilter = filter.value"
      >
        {{ filter.label }}
      </Button>
      <span class="text-[11px] text-muted-foreground">
        显示 {{ visibleGroups.reduce((sum, group) => sum + group.items.length, 0) }} 种
      </span>
    </div>

    <!-- 建筑分组 -->
    <div v-for="group in visibleGroups" :key="group.name" class="mb-5">
      <div class="mb-2 flex items-center gap-2">
        <h3 class="text-sm font-medium">{{ group.name }}</h3>
        <span class="text-xs text-muted-foreground">{{ group.items.length }} 种</span>
      </div>
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <Card v-for="b in group.items" :key="b.id" :class="locked(b.id) ? 'opacity-70' : ''">
          <CardHeader class="pb-3">
            <div class="flex items-start justify-between gap-2">
              <CardTitle class="flex items-center gap-2 text-sm sm:text-base"><FactoryIcon :id="b.id" size="xl" class="text-foreground" />{{ b.name }}</CardTitle>
              <div class="flex shrink-0 items-center gap-1">
                <Badge v-if="locked(b.id)" variant="outline" class="gap-1 text-[10px]">
                  <Lock class="h-3 w-3" />{{ techName(b.unlockedBy) }}
                </Badge>
                <Badge v-else variant="secondary" class="text-[10px]">已建 {{ countOf(b.id) }}</Badge>
                <Button
                  variant="outline"
                  size="icon-sm"
                  class="h-7 w-7"
                  :class="locked(b.id) || atLimit(b.id) ? 'opacity-40 grayscale' : ''"
                  :title="locked(b.id) ? `需要研究 ${techName(b.unlockedBy)}` : atLimit(b.id) ? '建筑数量已达上限' : '新建建筑'"
                  @click="onBuild(b.id)"
                >
                  <Plus class="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <MaterialToken v-for="(n, id) in b.baseCost" :key="id" :id="id as MaterialId" :amount="n" size="xs" />
            </div>
            <CardDescription class="mt-2 text-xs">{{ b.description }}</CardDescription>
            <div v-if="countOf(b.id) > 0" class="mt-2 flex flex-wrap items-center gap-1">
              <Button
                v-if="hasSlots(b.id)"
                variant="outline"
                size="sm"
                class="h-7 gap-1 px-2 text-[10px]"
                title="清空该建筑全部实例的槽位"
                @click="clearBuildingSlots(b.id)"
              >
                <Eraser class="h-3 w-3" />清空槽位
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="h-7 gap-1 px-2 text-[10px]"
                title="启用该建筑全部实例"
                @click="batchBuilding(b.id, 'enable')"
              >
                <Power class="h-3 w-3" />启用
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="h-7 gap-1 px-2 text-[10px]"
                title="停用该建筑全部实例"
                @click="batchBuilding(b.id, 'disable')"
              >
                <PowerOff class="h-3 w-3" />停用
              </Button>
            </div>
          </CardHeader>
          <CardContent class="space-y-3">
            <TooltipProvider v-if="countOf(b.id) > 0" :delay-duration="100">
              <div class="grid grid-cols-4 grid-rows-8 gap-1">
                <template v-for="(inst, index) in instanceSlots(b.id)" :key="index">
                  <Tooltip v-if="inst">
                    <TooltipTrigger as-child>
                      <Button
                        variant="outline"
                        class="h-9 w-full p-0"
                        :class="inst.enabled ? '' : 'opacity-40 grayscale'"
                        @click="openInstance(inst.id)"
                      >
                        <FactoryIcon :id="b.id" size="md" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" class="border bg-background p-1.5 text-foreground shadow-md" arrow-class="bg-background fill-background">
                      <div v-if="inst.slots.length === 0" class="px-1 text-xs font-medium">Lv {{ inst.level }}</div>
                      <div v-else class="grid grid-cols-8 gap-0.5">
                        <template v-for="(icon, slotIndex) in slotIcons(inst)" :key="slotIndex">
                          <Ban v-if="icon === 'locked'" class="h-3.5 w-3.5 text-muted-foreground/35" />
                          <Minus v-else-if="icon === 'empty'" class="h-3.5 w-3.5 text-muted-foreground/25" />
                          <FactoryIcon v-else :id="icon" size="sm" />
                        </template>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                  <span v-else class="h-9 w-full rounded-md border border-dashed border-border/40" />
                </template>
              </div>
            </TooltipProvider>
          </CardContent>
        </Card>
      </div>
    </div>

    <div v-if="visibleGroups.length === 0" class="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
      没有匹配的建筑
    </div>

    <InstancePanel v-model:open="panelOpen" :instance-id="activeId" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref } from 'vue'
  import { toast } from 'vue-sonner'
  import { Activity, Ban, Eraser, Factory, FlaskConical, LayoutTemplate, ListOrdered, Lock, Minus, Plus, Power, PowerOff, Search, Warehouse, Zap } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import InstancePanel from '@/components/factory/InstancePanel.vue'
  import FactoryDiagnostics from '@/components/factory/FactoryDiagnostics.vue'
  import FactoryPriority from '@/components/factory/FactoryPriority.vue'
  import FactoryTemplates from '@/components/factory/FactoryTemplates.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS, BUILDING_GROUP } from '@/config/factory/buildings'
  import { EQUIPMENT_ICON, SUIT_ICON } from '@/config/factory/equipment'
  import { PAYLOAD_ICON } from '@/config/factory/payloads'
  import { RECIPE_MAP } from '@/config/factory/recipes'
  import { TECH_MAP } from '@/config/factory/techs'
  import { MAX_INSTANCES, MAX_INSTANCES_PER_TYPE } from '@/config/factory/balance'
  import { storageCap } from '@/logic/factory/engine'
  import type { BuildingId, BuildingInstance, MaterialId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const panelOpen = ref(false)
  const activeId = ref<string | null>(null)
  const activeGroup = ref('全部')
  const search = ref('')
  const buildFilters = [
    { value: 'all', label: '全部' },
    { value: 'available', label: '可建' },
    { value: 'built', label: '已建' }
  ] as const
  const buildFilter = ref<(typeof buildFilters)[number]['value']>('all')

  const powerTags = computed(() => {
    const stats = store.factory.powerStats
    return [
      { key: 'thermal', label: '火电', color: 'text-orange-500', ...(stats?.thermal ?? { installed: 0, used: 0 }) },
      { key: 'solar', label: '光电', color: 'text-yellow-500', ...(stats?.solar ?? { installed: 0, used: 0 }) },
      { key: 'nuclear', label: '核电', color: 'text-emerald-500', ...(stats?.nuclear ?? { installed: 0, used: 0 }) }
    ]
  })
  const totalInstalled = computed(() => powerTags.value.reduce((sum, tag) => sum + tag.installed, 0))
  const totalUsed = computed(() => powerTags.value.reduce((sum, tag) => sum + tag.used, 0))
  function formatPower(value: number): string {
    if (value >= 1000) {
      const mw = value / 1000
      return `${mw >= 100 ? mw.toFixed(0) : mw.toFixed(1)}MW`
    }
    return `${Math.round(value)}kW`
  }
  const storage = computed(() => storageCap(store.factory))
  const runningCount = computed(() => store.factory.buildings.filter(b => b.enabled).length)

  const groups = computed(() => {
    const order = ['采掘', '冶炼', '制造', '电力', '科研', '军事', '物流', '特殊']
    const map = new Map<string, typeof BUILDINGS[BuildingId][]>()
    for (const b of Object.values(BUILDINGS)) {
      const g = BUILDING_GROUP[b.id] ?? '特殊'
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(b)
    }
    return order.filter(name => map.has(name)).map(name => ({ name, items: map.get(name)! }))
  })

  const groupTabs = computed(() => ['全部', ...groups.value.map(group => group.name)])
  const visibleGroups = computed(() => {
    const query = search.value.trim().toLowerCase()
    return groups.value
      .filter(group => activeGroup.value === '全部' || group.name === activeGroup.value)
      .map(group => ({
        ...group,
        items: group.items.filter(building => {
          if (query && !building.name.toLowerCase().includes(query) && !building.description.toLowerCase().includes(query)) return false
          if (buildFilter.value === 'built') return countOf(building.id) > 0
          if (buildFilter.value === 'available') return !locked(building.id) && affordable(building.baseCost)
          return true
        })
      }))
      .filter(group => group.items.length > 0)
  })

  function groupCount(name: string): number {
    return groups.value.find(group => group.name === name)?.items.length ?? 0
  }

  function locked(id: BuildingId): boolean {
    const def = BUILDINGS[id]
    if (def.defaultUnlocked) return false
    return !def.unlockedBy || !store.factory.techs.includes(def.unlockedBy)
  }

  function techName(id?: string): string {
    if (!id) return '未解锁'
    return TECH_MAP[id as keyof typeof TECH_MAP]?.name ?? '未解锁'
  }

  function countOf(id: BuildingId): number {
    return store.factory.buildings.filter(b => b.type === id).length
  }

  function hasSlots(id: BuildingId): boolean {
    return store.factory.buildings.some(building => building.type === id && building.slots.length > 0)
  }

  function batchBuilding(id: BuildingId, action: 'enable' | 'disable'): void {
    if (store.batchBuilding(id, action)) {
      toast.success(`${BUILDINGS[id].name}：已${action === 'enable' ? '全部启用' : '全部停用'}`)
    }
  }

  function clearBuildingSlots(id: BuildingId): void {
    if (store.batchBuilding(id, 'clearSlots')) {
      toast.success(`${BUILDINGS[id].name}：已清空全部槽位`)
    }
  }

  function instancesOf(id: BuildingId) {
    return store.factory.buildings.filter(b => b.type === id)
  }

  function instanceSlots(id: BuildingId): Array<BuildingInstance | null> {
    const list = instancesOf(id)
    return Array.from({ length: MAX_INSTANCES_PER_TYPE }, (_, index) => list[index] ?? null)
  }

  function slotIcons(inst: BuildingInstance): string[] {
    return Array.from({ length: 16 }, (_, index) => {
      if (index >= inst.slots.length) return 'locked'
      const slot = inst.slots[index]
      if (!slot?.recipeId) return slot?.powerMachine ?? 'empty'
      if (inst.type === 'mine' || inst.type === 'waterPump' || inst.type === 'oilWell') return slot.recipeId
      const recipe = RECIPE_MAP[slot.recipeId]
      if (!recipe) return 'placeholder'
      if (recipe.equipmentOutput) return EQUIPMENT_ICON[recipe.equipmentOutput] ?? 'placeholder'
      if (recipe.payloadOutput) return PAYLOAD_ICON[recipe.payloadOutput] ?? 'placeholder'
      if (recipe.suitOutput) return SUIT_ICON[recipe.suitOutput] ?? 'placeholder'
      if (recipe.randomOutput?.pool.length) return recipe.randomOutput.pool[0]!
      return Object.keys(recipe.outputs)[0] ?? 'placeholder'
    })
  }

  function atLimit(id: BuildingId): boolean {
    return countOf(id) >= MAX_INSTANCES_PER_TYPE || store.factory.buildings.length >= MAX_INSTANCES
  }

  function affordable(cost: Partial<Record<MaterialId, number>>): boolean {
    return Object.entries(cost).every(([id, n]) => (store.factory.stock[id as MaterialId] ?? 0) >= (n as number))
  }

  function onBuild(id: BuildingId) {
    if (locked(id)) {
      toast.error('建筑尚未解锁', { description: `需要先研究「${techName(BUILDINGS[id].unlockedBy)}」` })
      return
    }
    if (countOf(id) >= MAX_INSTANCES_PER_TYPE) {
      toast.error('建筑数量已达上限', { description: `${BUILDINGS[id].name} 最多建造 ${MAX_INSTANCES_PER_TYPE} 座` })
      return
    }
    if (store.factory.buildings.length >= MAX_INSTANCES) {
      toast.error('建筑实例已达上限', { description: `当前最多同时存在 ${MAX_INSTANCES} 座建筑` })
      return
    }
    if (!affordable(BUILDINGS[id].baseCost)) {
      toast.error('材料不足', { description: `无法建造 ${BUILDINGS[id].name}` })
      return
    }
    store.build(id)
  }

  function openInstance(id: string) {
    activeId.value = id
    panelOpen.value = true
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    return String(n)
  }

  // 工厂由 core/engine 的 tickPlayerPhase 统一推进，这里只负责离线检测与活跃时间
  onMounted(() => {
    store.normalize()
    store.touchActivity()
  })
  onUnmounted(() => {
    store.touchActivity()
  })
</script>
