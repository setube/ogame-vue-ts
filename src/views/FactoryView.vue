<template>
  <div :class="props.embedded ? 'space-y-3' : 'container mx-auto space-y-3 p-4 sm:p-6'">
    <FactoryPageHeader
      title="生产中心"
      description="36×36 格子生产区：选择左侧建筑后点击空格放置；拖拽空白框选，Shift 多选，双击建筑打开配置。"
      :icon="Factory"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">{{ runningCount }} 座运行中</Badge>
        <Badge variant="outline" class="text-[10px]">实体 {{ buildings.length }} / {{ MAX_INSTANCES }}</Badge>
        <Badge variant="outline" class="text-[10px]">科技 {{ store.factory.techs.length }} / 42</Badge>
      </template>
      <template #actions>
        <FactoryToolDialog label="配给优先级" title="配给优先级" :icon="ListOrdered">
          <FactoryPriority bare />
        </FactoryToolDialog>
        <FactoryToolDialog label="产线模板" title="产线模板" :icon="LayoutTemplate">
          <FactoryTemplates bare />
        </FactoryToolDialog>
        <FactoryToolDialog label="生产诊断" title="生产诊断" :icon="Activity">
          <FactoryDiagnostics bare />
        </FactoryToolDialog>
      </template>
      <template #stats>
        <FactoryMetric label="电力负载" :value="`${formatPower(totalUsed)} / ${formatPower(totalInstalled)}`" :icon="Zap" tone="amber" />
        <FactoryMetric label="仓储上限" :value="formatNumber(storage)" hint="每种" :icon="Warehouse" tone="sky" />
        <FactoryMetric label="实体总数" :value="`${buildings.length} / ${MAX_INSTANCES}`" :icon="Factory" tone="emerald" />
        <FactoryMetric label="已完成科技" :value="`${store.factory.techs.length} / 42`" :icon="FlaskConical" tone="primary" />
      </template>
    </FactoryPageHeader>

    <!-- 分来源电力明细 -->
    <div class="flex flex-wrap items-center gap-2 rounded-lg border bg-card/60 px-2.5 py-1.5 text-[10px] text-muted-foreground">
      <span class="font-medium text-foreground">电力明细</span>
      <span v-for="tag in powerTags" :key="tag.key" class="flex items-center gap-1 rounded-md border px-1.5 py-0.5">
        <Zap class="h-3 w-3" :class="tag.color" />
        {{ tag.label }}
        <span class="tabular-nums text-foreground">{{ formatPower(tag.used) }}/{{ formatPower(tag.installed) }}</span>
      </span>
    </div>

    <div :class="paletteVisible ? 'grid gap-3 xl:grid-cols-[300px_minmax(0,1fr)]' : 'space-y-3'">
      <!-- 建筑库 -->
      <Card v-if="paletteVisible" class="h-fit xl:sticky xl:top-4">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center justify-between text-sm">
            <span class="flex items-center gap-1.5"><LayoutGrid class="h-4 w-4 text-primary" />建筑库</span>
            <Badge variant="secondary" class="text-[10px]">{{ paletteCount }} 种</Badge>
          </CardTitle>
          <CardDescription class="text-[11px]">点击选中后，在右侧空格放置；不限制单种建筑数量。</CardDescription>
        </CardHeader>
        <CardContent class="space-y-2">
          <div class="relative">
            <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="paletteSearch" placeholder="搜索建筑…" class="h-8 pl-8 text-xs" />
          </div>
          <div class="flex flex-wrap gap-1">
            <Button
              v-for="name in groupTabs"
              :key="name"
              size="sm"
              :variant="activeGroup === name ? 'default' : 'outline'"
              class="h-6 px-2 text-[10px]"
              @click="activeGroup = name"
            >
              {{ name }}
            </Button>
          </div>
          <div class="flex items-center gap-1">
            <Button
              v-for="filter in buildFilters"
              :key="filter.value"
              size="sm"
              :variant="buildFilter === filter.value ? 'secondary' : 'ghost'"
              class="h-6 text-[10px]"
              @click="buildFilter = filter.value"
            >
              {{ filter.label }}
            </Button>
          </div>

          <div class="max-h-[58vh] space-y-1.5 overflow-y-auto pr-1">
            <div v-for="group in paletteGroups" :key="group.name" class="space-y-1.5">
              <div class="pt-1 text-[10px] font-medium text-muted-foreground">{{ group.name }}</div>
              <button
                v-for="b in group.items"
                :key="b.id"
                type="button"
                class="w-full rounded-lg border p-2 text-left transition-colors"
                :class="
                  selectedType === b.id
                    ? 'border-primary bg-primary/10'
                    : isLocked(b.id)
                      ? 'border-border/50 bg-muted/30 opacity-65'
                      : 'border-border bg-card hover:border-primary/40 hover:bg-accent/40'
                "
                @click="selectPalette(b.id)"
              >
                <div class="flex items-center gap-2">
                  <FactoryIcon :id="b.id" size="md" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <span class="truncate text-xs font-medium">{{ b.name }}</span>
                      <Lock v-if="isLocked(b.id)" class="h-3 w-3 shrink-0 text-muted-foreground" />
                    </div>
                    <div class="text-[10px] text-muted-foreground">
                      已建 {{ buildingCount(b.id) }}
                      <span v-if="isLocked(b.id)"> · 需「{{ techName(b.unlockedBy) }}」</span>
                    </div>
                  </div>
                  <Plus v-if="selectedType === b.id" class="h-3.5 w-3.5 shrink-0 text-primary" />
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MaterialToken v-for="(n, id) in b.baseCost" :key="id" :id="id as MaterialId" :amount="n" size="xs" />
                </div>
                <p v-if="missingCost(b.id).length" class="mt-1 text-[9px] leading-relaxed text-amber-600 dark:text-amber-400">
                  缺料：{{ missingCost(b.id).join('、') }}
                </p>
              </button>
            </div>
            <div v-if="paletteGroups.length === 0" class="rounded-md border border-dashed p-3 text-center text-[10px] text-muted-foreground">
              没有匹配的建筑
            </div>
          </div>
        </CardContent>
      </Card>

      <div class="min-w-0 space-y-3">
        <!-- 选择与操作工具栏 -->
        <div class="rounded-xl border bg-card/70 p-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :title="paletteVisible ? '收起建筑库' : '展开建筑库'" @click="togglePalette">
              <LayoutGrid class="h-3 w-3" />建筑库
            </Button>
            <Badge variant="secondary" class="h-6 gap-1 text-[10px]">
              <Check class="h-3 w-3" />已选 {{ selectedIds.length }}
            </Badge>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="selectSameType">
              <LayoutGrid class="h-3 w-3" />同种类型
            </Button>
            <Button size="sm" variant="outline" class="h-6 px-2 text-[10px]" :disabled="buildings.length === 0" @click="selectAll">
              全选
            </Button>
            <Button size="sm" variant="ghost" class="h-6 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="clearSelection">
              清空选择
            </Button>
            <span class="mx-0.5 h-4 w-px bg-border" />
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="applyBatch('enable')">
              <Power class="h-3 w-3" />启用
            </Button>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="applyBatch('disable')">
              <PowerOff class="h-3 w-3" />停用
            </Button>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="applyBatch('clearSlots')">
              <Eraser class="h-3 w-3" />清空槽位
            </Button>
            <Button size="sm" variant="destructive" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="requestDemolish">
              <Trash2 class="h-3 w-3" />拆除
            </Button>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="buildings.length === 0" @click="autoSort">
              <Move class="h-3 w-3" />自动整理
            </Button>
            <Button v-if="selectedBuildings.length === 1" size="sm" variant="outline" class="h-6 px-2 text-[10px]" @click="openSelected">
              配置
            </Button>

            <div class="ml-auto flex items-center gap-1">
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="缩小" @click="zoom(-2)">
                <Minus class="h-3.5 w-3.5" />
              </Button>
              <span class="w-8 text-center text-[10px] tabular-nums text-muted-foreground">{{ cellSize }}</span>
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="放大" @click="zoom(2)">
                <Plus class="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="ghost" class="h-6 px-1.5 text-[10px]" title="适应宽度" @click="fitGrid">适应</Button>
            </div>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
            <span v-if="selectedType" class="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-primary">
              正在建造：{{ selectedTypeName }}
              <button type="button" class="rounded p-0.5 hover:bg-primary/20" title="取消建造" @click="selectedType = null">
                <X class="h-3 w-3" />
              </button>
            </span>
            <span>左键选择 · Shift 多选 · 空白拖动框选 · 方向键移动 · 双击配置 · Esc 取消</span>
          </div>
        </div>

        <!-- 36×36 格子图 -->
        <Card>
          <CardHeader class="pb-2">
            <CardTitle class="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span class="flex items-center gap-1.5"><Grid3x3 class="h-4 w-4 text-primary" />36 × 36 生产区</span>
              <span class="text-[10px] font-normal text-muted-foreground">
                实体 {{ buildings.length }} / {{ MAX_INSTANCES }} · 空格 {{ gridSize * gridSize - buildings.length }}
              </span>
            </CardTitle>
            <CardDescription class="text-[11px]">
              每种建筑占 1 格；总实体数受 36×36 格子容量限制，不再限制单种建筑数量。
            </CardDescription>
          </CardHeader>
          <CardContent class="p-2">
            <div ref="gridScroll" class="relative max-h-[72vh] overflow-auto rounded-lg border bg-muted/20 p-2">
              <div
                ref="gridEl"
                class="relative mx-auto touch-none select-none"
                :style="gridStyle"
                role="grid"
                aria-label="36×36 生产格子图"
                @pointerdown="onGridPointerDown"
                @pointermove="onGridPointerMove"
                @pointerup="onGridPointerUp"
                @pointercancel="resetPointer"
                @pointerleave="hoverCell = null"
                @contextmenu.prevent
              >
                <button
                  v-for="inst in visibleBuildings"
                  :key="inst.id"
                  type="button"
                  class="absolute z-10 flex flex-col items-center justify-center gap-0.5 rounded-md border text-[9px] leading-none transition-colors"
                  :class="[statusClass(inst), selectedSet.has(inst.id) ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : '']"
                  :style="buildingStyle(inst)"
                  :title="buildingTitle(inst)"
                  @pointerdown.stop="onBuildingPointerDown(inst, $event)"
                  @dblclick.stop="openPanel(inst)"
                >
                  <FactoryIcon :id="inst.type" :size="cellSize >= 28 ? 'md' : 'sm'" />
                  <span v-if="cellSize >= 26" class="tabular-nums opacity-80">Lv{{ inst.level }}</span>
                  <span class="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full" :class="statusDotClass(inst)" />
                </button>

                <div v-if="marquee" class="pointer-events-none absolute z-20 border-2 border-primary bg-primary/10" :style="marqueeStyle" />
                <div v-if="selectedType && hoverCell" class="pointer-events-none absolute z-20 border-2 border-primary/70 bg-primary/10" :style="hoverStyle" />

                <div
                  v-if="buildings.length === 0 && !selectedType"
                  class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6 text-center"
                >
                  <div class="rounded-lg border border-dashed bg-background/80 px-4 py-3 text-xs text-muted-foreground">
                    {{ paletteVisible ? '从左侧建筑库选择一种建筑，然后点击格子开始建造' : '点击工具栏「建筑库」选择建筑，然后点击格子开始建造' }}
                  </div>
                </div>
              </div>
            </div>

            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
              <span v-if="hoverCell" class="tabular-nums">坐标 ({{ hoverCell.x }}, {{ hoverCell.y }})</span>
              <span v-else>悬停查看坐标</span>
              <span class="h-3 w-px bg-border" />
              <span class="flex items-center gap-1"><i class="h-2 w-2 rounded-full bg-primary" />运行</span>
              <span class="flex items-center gap-1"><i class="h-2 w-2 rounded-full bg-amber-500" />断料</span>
              <span class="flex items-center gap-1"><i class="h-2 w-2 rounded-full bg-destructive" />欠压</span>
              <span class="flex items-center gap-1"><i class="h-2 w-2 rounded-full bg-muted-foreground/50" />停用/空闲</span>
              <span class="ml-auto">已选 {{ selectedIds.length }} 座</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <InstancePanel v-model:open="panelOpen" :instance-id="activeId" />

    <AlertDialog :open="demolishOpen" @update:open="demolishOpen = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>拆除 {{ pendingDemolishIds.length }} 座建筑？</AlertDialogTitle>
          <AlertDialogDescription>
            拆除后返还 50% 基础材料，已安装模块退回仓库。此操作不可撤销。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel @click="demolishOpen = false">取消</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="confirmDemolish">确认拆除</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
  import { toast } from 'vue-sonner'
  import {
    Activity,
    Check,
    Eraser,
    Factory,
    FlaskConical,
    Grid3x3,
    LayoutGrid,
    LayoutTemplate,
    ListOrdered,
    Lock,
    Minus,
    Move,
    Plus,
    Power,
    PowerOff,
    Search,
    Trash2,
    Warehouse,
    X,
    Zap
  } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
  } from '@/components/ui/alert-dialog'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import InstancePanel from '@/components/factory/InstancePanel.vue'
  import FactoryDiagnostics from '@/components/factory/FactoryDiagnostics.vue'
  import FactoryPriority from '@/components/factory/FactoryPriority.vue'
  import FactoryTemplates from '@/components/factory/FactoryTemplates.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import FactoryMetric from '@/components/factory/FactoryMetric.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS, BUILDING_GROUP, FACTORY_GRID_SIZE, MAX_INSTANCES } from '@/config/factory'
  import { MATERIALS } from '@/config/factory/materials'
  import { RECIPES } from '@/config/factory/recipes'
  import { TECH_MAP } from '@/config/factory/techs'
  import { storageCap } from '@/logic/factory/engine'
  import type { BuildingId, BuildingInstance, MaterialId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const gridSize = FACTORY_GRID_SIZE
  const maxEntities = MAX_INSTANCES
  const buildings = computed(() => store.factory.buildings)
  const runningCount = computed(() => buildings.value.filter(inst => inst.enabled).length)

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
  const storage = computed(() => storageCap(store.factory))

  function formatPower(value: number): string {
    if (value >= 1000) {
      const mw = value / 1000
      return `${mw >= 100 ? mw.toFixed(0) : mw.toFixed(1)}MW`
    }
    return `${Math.round(value)}kW`
  }

  function formatNumber(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    if (Number.isInteger(n)) return String(n)
    return n.toFixed(1)
  }

  /* ------------------------------- 建筑库 ------------------------------- */
  const paletteVisible = ref(true)
  const paletteSearch = ref('')
  const activeGroup = ref('全部')
  const buildFilters = [
    { value: 'all', label: '全部' },
    { value: 'available', label: '可建' }
  ] as const
  const buildFilter = ref<(typeof buildFilters)[number]['value']>('all')

  const groupOrder = ['采掘', '冶炼', '制造', '电力', '科研', '军事', '物流', '特殊']
  const groupTabs = computed(() => ['全部', ...groupOrder.filter(name => buildingsInGroup(name).length > 0)])
  const paletteGroups = computed(() => {
    const query = paletteSearch.value.trim().toLowerCase()
    return groupOrder
      .map(name => ({
        name,
        items: buildingsInGroup(name).filter(building => {
          if (query && !building.name.toLowerCase().includes(query) && !building.description.toLowerCase().includes(query)) return false
          if (buildFilter.value === 'available') return !isLocked(building.id) && missingCost(building.id).length === 0
          return true
        })
      }))
      .filter(group => group.items.length > 0)
  })
  const paletteCount = computed(() => paletteGroups.value.reduce((sum, group) => sum + group.items.length, 0))

  function buildingsInGroup(name: string): (typeof BUILDINGS)[BuildingId][] {
    return Object.values(BUILDINGS).filter(building => (BUILDING_GROUP[building.id] ?? '特殊') === name)
  }

  function buildingCount(id: BuildingId): number {
    return buildings.value.filter(inst => inst.type === id).length
  }

  function techName(id?: string): string {
    if (!id) return '未解锁'
    return TECH_MAP[id as keyof typeof TECH_MAP]?.name ?? '未解锁'
  }

  function isLocked(id: BuildingId): boolean {
    const def = BUILDINGS[id]
    if (def.defaultUnlocked) return false
    return !def.unlockedBy || !store.factory.techs.includes(def.unlockedBy)
  }

  /** 缺料明细；材料配方未解锁时顺带标出所需科技 */
  function missingCost(id: BuildingId): string[] {
    const stock = store.factory.stock
    return Object.entries(BUILDINGS[id].baseCost)
      .filter(([material, need]) => (stock[material as MaterialId] ?? 0) < need)
      .map(([material, need]) => {
        const short = Math.ceil(need - (stock[material as MaterialId] ?? 0))
        const recipe = RECIPES.find(item => Object.keys(item.outputs).includes(material))
        const techHint =
          recipe?.unlockedBy && !store.factory.techs.includes(recipe.unlockedBy) ? `（需研究「${techName(recipe.unlockedBy)}」）` : ''
        return `${MATERIALS[material as MaterialId]?.name ?? material} ×${short}${techHint}`
      })
  }

  /* ------------------------------- 选择与建造 ------------------------------- */
  const selectedType = ref<BuildingId | null>(null)
  const selectedTypeName = computed(() => (selectedType.value ? BUILDINGS[selectedType.value].name : ''))
  const selectedIds = ref<string[]>([])
  const selectedSet = computed(() => new Set(selectedIds.value))
  const selectedBuildings = computed(() => buildings.value.filter(inst => selectedSet.value.has(inst.id)))

  watch(buildings, list => {
    const alive = new Set(list.map(inst => inst.id))
    const next = selectedIds.value.filter(id => alive.has(id))
    if (next.length !== selectedIds.value.length) selectedIds.value = next
  })

  function selectPalette(id: BuildingId): void {
    if (isLocked(id)) {
      toast.error('建筑尚未解锁', { description: `需要先研究「${techName(BUILDINGS[id].unlockedBy)}」` })
      return
    }
    if (buildings.value.length >= maxEntities) {
      toast.error('实体总数已满', { description: `36×36 格子最多容纳 ${maxEntities} 座建筑` })
      return
    }
    selectedType.value = selectedType.value === id ? null : id
    if (selectedType.value) selectedIds.value = []
  }

  function onBuildingPointerDown(inst: BuildingInstance, event: PointerEvent): void {
    event.stopPropagation()
    if (event.button !== 0) return
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      selectedIds.value = selectedSet.value.has(inst.id)
        ? selectedIds.value.filter(id => id !== inst.id)
        : [...selectedIds.value, inst.id]
    } else {
      selectedIds.value = [inst.id]
    }
  }

  function clearSelection(): void {
    selectedIds.value = []
  }

  function selectAll(): void {
    selectedIds.value = buildings.value.map(inst => inst.id)
  }

  function selectSameType(): void {
    const first = selectedBuildings.value[0]
    if (!first) return
    selectedIds.value = buildings.value.filter(inst => inst.type === first.type).map(inst => inst.id)
  }

  function openPanel(inst: BuildingInstance): void {
    activeId.value = inst.id
    panelOpen.value = true
  }

  function openSelected(): void {
    const first = selectedBuildings.value[0]
    if (first) openPanel(first)
  }

  /* ------------------------------- 格子图 ------------------------------- */
  const MIN_CELL = 28
  const MAX_CELL = 44
  const cellSize = ref(32)
  const gridScroll = ref<HTMLElement | null>(null)
  const gridEl = ref<HTMLElement | null>(null)
  const hoverCell = ref<{ x: number; y: number } | null>(null)
  const marqueeStart = ref<{ x: number; y: number } | null>(null)
  const marqueeEnd = ref<{ x: number; y: number } | null>(null)

  const gridPixels = computed(() => gridSize * cellSize.value)
  const gridStyle = computed(() => ({
    width: `${gridPixels.value}px`,
    height: `${gridPixels.value}px`,
    backgroundImage: [
      'linear-gradient(to right, color-mix(in srgb, var(--border) 90%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 90%, transparent) 1px, transparent 1px)',
      'linear-gradient(to right, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px)'
    ].join(','),
    backgroundSize: [
      `${cellSize.value * 6}px ${cellSize.value * 6}px`,
      `${cellSize.value * 6}px ${cellSize.value * 6}px`,
      `${cellSize.value}px ${cellSize.value}px`,
      `${cellSize.value}px ${cellSize.value}px`
    ].join(',')
  }))

  const visibleBuildings = computed(() =>
    buildings.value.filter(inst => Number.isInteger(inst.x) && Number.isInteger(inst.y) && inst.x >= 0 && inst.x < gridSize && inst.y >= 0 && inst.y < gridSize)
  )
  const buildingMap = computed(() => new Map(visibleBuildings.value.map(inst => [`${inst.x},${inst.y}`, inst])))

  function buildingStyle(inst: BuildingInstance): Record<string, string> {
    const gap = 1
    return {
      left: `${inst.x * cellSize.value + gap}px`,
      top: `${inst.y * cellSize.value + gap}px`,
      width: `${cellSize.value - gap * 2}px`,
      height: `${cellSize.value - gap * 2}px`
    }
  }

  const marquee = computed(() => {
    const start = marqueeStart.value
    const end = marqueeEnd.value
    if (!start || !end) return null
    return {
      minX: Math.min(start.x, end.x),
      minY: Math.min(start.y, end.y),
      maxX: Math.max(start.x, end.x),
      maxY: Math.max(start.y, end.y)
    }
  })
  const marqueeStyle = computed(() => {
    const rect = marquee.value
    if (!rect) return {}
    return {
      left: `${rect.minX * cellSize.value}px`,
      top: `${rect.minY * cellSize.value}px`,
      width: `${(rect.maxX - rect.minX + 1) * cellSize.value}px`,
      height: `${(rect.maxY - rect.minY + 1) * cellSize.value}px`
    }
  })
  const hoverStyle = computed(() => {
    const cell = hoverCell.value
    if (!cell) return {}
    return {
      left: `${cell.x * cellSize.value}px`,
      top: `${cell.y * cellSize.value}px`,
      width: `${cellSize.value}px`,
      height: `${cellSize.value}px`
    }
  })

  function cellFromEvent(event: PointerEvent): { x: number; y: number } | null {
    const el = gridEl.value
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const x = Math.floor((event.clientX - rect.left) / cellSize.value)
    const y = Math.floor((event.clientY - rect.top) / cellSize.value)
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return null
    return { x, y }
  }

  function placeAt(x: number, y: number): void {
    const type = selectedType.value
    if (!type) return
    const occupied = buildingMap.value.get(`${x},${y}`)
    if (occupied) {
      selectedIds.value = [occupied.id]
      return
    }
    if (buildings.value.length >= maxEntities) {
      toast.error('实体总数已满', { description: `最多 ${maxEntities} 座建筑` })
      return
    }
    const missing = missingCost(type)
    if (missing.length > 0) {
      toast.error('材料不足', { description: `还缺：${missing.join('、')}` })
      return
    }
    const result = store.build(type, 1, x, y)
    if (!result.ok) {
      toast.error('建造失败', { description: '该格子不可放置，或材料/上限条件已变化' })
    }
  }

  function onGridPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return
    const cell = cellFromEvent(event)
    if (!cell) return
    hoverCell.value = cell
    if (selectedType.value) {
      placeAt(cell.x, cell.y)
      event.preventDefault()
      return
    }
    marqueeStart.value = cell
    marqueeEnd.value = cell
    gridEl.value?.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function onGridPointerMove(event: PointerEvent): void {
    const cell = cellFromEvent(event)
    hoverCell.value = cell
    if (marqueeStart.value && cell) marqueeEnd.value = cell
  }

  function onGridPointerUp(event: PointerEvent): void {
    const rect = marquee.value
    if (!rect) {
      resetPointer()
      return
    }
    const inside = visibleBuildings.value.filter(inst => inst.x >= rect.minX && inst.x <= rect.maxX && inst.y >= rect.minY && inst.y <= rect.maxY)
    if (event.shiftKey) {
      const next = new Set(selectedIds.value)
      for (const inst of inside) next.add(inst.id)
      selectedIds.value = [...next]
    } else {
      selectedIds.value = inside.map(inst => inst.id)
    }
    resetPointer()
  }

  function resetPointer(): void {
    marqueeStart.value = null
    marqueeEnd.value = null
    hoverCell.value = null
  }

  function zoom(delta: number): void {
    cellSize.value = Math.max(MIN_CELL, Math.min(MAX_CELL, cellSize.value + delta))
  }

  function togglePalette(): void {
    paletteVisible.value = !paletteVisible.value
    void nextTick(fitGrid)
  }

  function fitGrid(): void {
    const el = gridScroll.value
    if (!el) return
    const available = el.clientWidth - 20
    cellSize.value = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(available / gridSize)))
  }

  /* ------------------------------- 状态样式 ------------------------------- */
  const STATUS_LABEL: Record<ReturnType<typeof statusOf>, string> = {
    running: '运行',
    starved: '断料',
    undervolt: '欠压',
    blocked: '堵塞',
    disabled: '停用',
    idle: '空闲'
  }

  function statusOf(inst: BuildingInstance): 'disabled' | 'undervolt' | 'starved' | 'blocked' | 'running' | 'idle' {
    if (!inst.enabled) return 'disabled'
    const statuses = inst.slots.map(slot => slot.status)
    if (statuses.includes('undervolt')) return 'undervolt'
    if (statuses.includes('starved')) return 'starved'
    if (statuses.includes('blocked')) return 'blocked'
    if (statuses.includes('running')) return 'running'
    return 'idle'
  }

  function statusClass(inst: BuildingInstance): string {
    switch (statusOf(inst)) {
      case 'running':
        return 'border-primary/50 bg-primary/15 text-foreground hover:bg-primary/25'
      case 'starved':
        return 'border-amber-500/50 bg-amber-500/15 text-foreground hover:bg-amber-500/25'
      case 'undervolt':
        return 'border-destructive/50 bg-destructive/10 text-foreground hover:bg-destructive/20'
      case 'blocked':
        return 'border-orange-500/50 bg-orange-500/15 text-foreground hover:bg-orange-500/25'
      case 'disabled':
        return 'border-border/60 bg-muted/50 text-muted-foreground opacity-60 hover:opacity-80'
      default:
        return 'border-border bg-card text-foreground hover:bg-accent/50'
    }
  }

  function statusDotClass(inst: BuildingInstance): string {
    switch (statusOf(inst)) {
      case 'running':
        return 'animate-pulse bg-primary'
      case 'starved':
        return 'bg-amber-500'
      case 'undervolt':
        return 'bg-destructive'
      case 'blocked':
        return 'bg-orange-500'
      case 'disabled':
        return 'bg-muted-foreground/40'
      default:
        return 'bg-muted-foreground/60'
    }
  }

  function buildingTitle(inst: BuildingInstance): string {
    return `(${inst.x}, ${inst.y}) ${BUILDINGS[inst.type].name} · Lv${inst.level} · ${STATUS_LABEL[statusOf(inst)]} · 双击配置`
  }

  /* ------------------------------- 批量操作 ------------------------------- */
  const demolishOpen = ref(false)
  const pendingDemolishIds = ref<string[]>([])
  const panelOpen = ref(false)
  const activeId = ref<string | null>(null)

  function applyBatch(action: 'enable' | 'disable' | 'clearSlots'): void {
    if (selectedIds.value.length === 0) return
    const count = selectedIds.value.length
    const result = store.batchSelection(selectedIds.value, action)
    const label = action === 'enable' ? '启用' : action === 'disable' ? '停用' : '清空槽位'
    if (result.ok) toast.success(`已${label} ${count} 座建筑`)
    else toast.error(`${label}失败`, { description: '部分建筑可能已不存在' })
  }

  function requestDemolish(): void {
    if (selectedIds.value.length === 0) return
    pendingDemolishIds.value = [...selectedIds.value]
    demolishOpen.value = true
  }

  function confirmDemolish(): void {
    const ids = pendingDemolishIds.value
    const count = ids.length
    const result = store.batchSelection(ids, 'demolish')
    demolishOpen.value = false
    pendingDemolishIds.value = []
    if (result.ok) {
      selectedIds.value = []
      toast.success(`已拆除 ${count} 座建筑`)
    } else {
      toast.error('拆除失败')
    }
  }

  function autoSort(): void {
    const list = [...buildings.value]
    if (list.length === 0) return
    const groupIndex = new Map(groupOrder.map((name, index) => [name, index]))
    const typeIndex = new Map(Object.keys(BUILDINGS).map((id, index) => [id, index]))
    list.sort((a, b) => {
      const ga = groupIndex.get(BUILDING_GROUP[a.type] ?? '特殊') ?? 99
      const gb = groupIndex.get(BUILDING_GROUP[b.type] ?? '特殊') ?? 99
      if (ga !== gb) return ga - gb
      const ta = typeIndex.get(a.type) ?? 0
      const tb = typeIndex.get(b.type) ?? 0
      if (ta !== tb) return ta - tb
      return b.level - a.level
    })
    const placements = list.map((inst, index) => ({
      instanceId: inst.id,
      x: index % gridSize,
      y: Math.floor(index / gridSize)
    }))
    if (placements.length > gridSize * gridSize) {
      toast.error('实体数量超过格子容量')
      return
    }
    const result = store.layout(placements)
    if (result.ok) toast.success(`已按类别整理 ${placements.length} 座建筑`)
    else toast.error('自动整理失败', { description: '请检查是否有建筑位置冲突' })
  }

  /* ------------------------------- 键盘与生命周期 ------------------------------- */
  function onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
    if (event.key === 'Escape') {
      if (selectedType.value) selectedType.value = null
      else selectedIds.value = []
      resetPointer()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      selectAll()
      return
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.value.length > 0) {
      event.preventDefault()
      requestDemolish()
      return
    }
    const directions: Record<string, { x: number; y: number }> = {
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 }
    }
    const direction = directions[event.key]
    if (direction && selectedIds.value.length > 0) {
      event.preventDefault()
      moveSelection(direction.x, direction.y)
    }
  }

  function moveSelection(dx: number, dy: number): void {
    const placements = selectedBuildings.value.map(inst => ({ instanceId: inst.id, x: inst.x + dx, y: inst.y + dy }))
    if (placements.length === 0) return
    const result = store.layout(placements)
    if (!result.ok) toast.error('无法移动选中建筑', { description: '目标格子越界或已被占用' })
  }

  onMounted(() => {
    store.normalize()
    store.touchActivity()
    void nextTick(fitGrid)
    window.addEventListener('keydown', onKeydown)
  })

  onUnmounted(() => {
    store.touchActivity()
    window.removeEventListener('keydown', onKeydown)
  })
</script>
