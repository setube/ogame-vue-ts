<template>
  <div :class="props.embedded ? 'flex h-full min-h-0 flex-col gap-2 overflow-hidden' : 'container mx-auto flex h-[calc(100svh-3.75rem)] flex-col gap-3 overflow-hidden p-4 sm:p-6'">
    <!-- 紧凑标题栏：与科技/前线等页面共用 -->
    <FactoryPageHeader
      class="shrink-0"
      title="生产中心"
      description="36×36 格子生产区：选择左侧建筑后点击空格放置；拖拽空白框选，Shift 多选，双击建筑打开配置。"
      :icon="Factory"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">{{ runningCount }} 运行中</Badge>
        <Badge variant="outline" class="text-[10px]">实体 {{ buildings.length }} / {{ MAX_INSTANCES }}</Badge>
      </template>
      <template #stats>
        <span class="hidden items-center gap-1 text-[10px] text-muted-foreground sm:flex"><Zap class="h-3 w-3 text-amber-500" />{{ formatPower(totalUsed) }} / {{ formatPower(totalInstalled) }}</span>
        <span class="hidden items-center gap-1 text-[10px] text-muted-foreground md:flex"><Warehouse class="h-3 w-3 text-sky-500" />{{ formatNumber(storage) }}</span>
        <span class="hidden items-center gap-1 text-[10px] text-muted-foreground lg:flex"><FlaskConical class="h-3 w-3 text-emerald-500" />{{ store.factory.techs.length }} / 42</span>
      </template>
      <template #actions>
        <FactoryToolDialog label="配给" title="配给优先级" :icon="ListOrdered">
          <FactoryPriority bare />
        </FactoryToolDialog>
        <FactoryToolDialog label="模板" title="产线模板" :icon="LayoutTemplate">
          <FactoryTemplates bare />
        </FactoryToolDialog>
        <FactoryToolDialog label="诊断" title="生产诊断" :icon="Activity">
          <FactoryDiagnostics bare />
        </FactoryToolDialog>
      </template>
    </FactoryPageHeader>

    <div class="flex min-h-0 flex-1 gap-2">
      <!-- 建筑库 -->
      <Card v-if="paletteVisible" class="flex h-full min-h-0 w-[300px] shrink-0 flex-col">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center justify-between text-sm">
            <span class="flex items-center gap-1.5"><LayoutGrid class="h-4 w-4 text-primary" />建筑库</span>
            <Badge variant="secondary" class="text-[10px]">{{ paletteCount }} 种</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent class="flex min-h-0 flex-1 flex-col space-y-2">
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

          <div class="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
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

      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <!-- 选择与操作工具栏 -->
        <div class="shrink-0 rounded-xl border bg-card/70 p-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :title="paletteVisible ? '收起建筑库' : '展开建筑库'" @click="togglePalette">
              <LayoutGrid class="h-3 w-3" />建筑库
            </Button>
            <Button size="sm" :variant="tool === 'select' ? 'secondary' : 'ghost'" class="h-6 gap-1 px-2 text-[10px]" title="框选/放置模式" @click="tool = 'select'">
              <MousePointer2 class="h-3 w-3" />选择
            </Button>
            <Button size="sm" :variant="tool === 'pan' ? 'secondary' : 'ghost'" class="h-6 gap-1 px-2 text-[10px]" title="拖动平移画布" @click="tool = 'pan'">
              <Hand class="h-3 w-3" />平移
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
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="batchConfigOpen = true">
              <Settings2 class="h-3 w-3" />批量配置
            </Button>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="batchUpgrade">
              <ArrowUpCircle class="h-3 w-3" />批量升级
            </Button>
            <Button v-if="selectedBuildings.length === 1" size="sm" variant="outline" class="h-6 px-2 text-[10px]" @click="openSelected">
              配置
            </Button>
            <div class="ml-auto flex items-center gap-0.5">
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="缩小" @click="zoomBy(-4)">
                <ZoomOut class="h-3.5 w-3.5" />
              </Button>
              <span class="w-9 text-center text-[10px] tabular-nums text-muted-foreground">{{ zoomPercent }}%</span>
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="放大" @click="zoomBy(4)">
                <ZoomIn class="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="ghost" class="h-6 gap-1 px-1.5 text-[10px]" title="完整显示 36×36" @click="fitGrid">
                <Scan class="h-3 w-3" />全览
              </Button>
            </div>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
            <span v-if="selectedType" class="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-primary">
              正在建造：{{ selectedTypeName }}
              <button type="button" class="rounded p-0.5 hover:bg-primary/20" title="取消建造" @click="selectedType = null">
                <X class="h-3 w-3" />
              </button>
            </span>
            <span v-if="hoverCell" class="tabular-nums">坐标 ({{ hoverCell.x }}, {{ hoverCell.y }})</span>
            <span>左键选择 · Shift 多选 · 空白拖动框选 · 方向键移动 · 空格/平移模式拖动 · 滚轮缩放 · 双击配置 · Esc 取消</span>
          </div>
        </div>

        <!-- 36×36 格子画布：不套外层 Card，直接铺满剩余空间 -->
        <div
          ref="gridScroll"
          class="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-muted/10"
          style="background-image: radial-gradient(color-mix(in srgb, var(--border) 45%, transparent) 1px, transparent 1px); background-size: 24px 24px"
          :class="panMode ? (panning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'"
          @pointerdown="onCanvasPointerDown"
          @pointermove="onCanvasPointerMove"
          @pointerup="onCanvasPointerUp"
          @pointercancel="onCanvasPointerUp"
          @pointerleave="onCanvasPointerLeave"
          @wheel.prevent="onCanvasWheel"
          @contextmenu.prevent
        >
          <div
            ref="gridEl"
            class="absolute left-0 top-0 touch-none select-none will-change-transform"
            :style="gridStyle"
            role="grid"
            aria-label="36×36 生产格子图"
          >
            <button
              v-for="inst in visibleBuildings"
              :key="inst.id"
              type="button"
              class="absolute z-10 flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border text-[9px] leading-none transition-colors [&_img]:max-h-full [&_img]:max-w-full"
              :class="[statusClass(inst), selectedSet.has(inst.id) ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : '']"
              :style="buildingStyle(inst)"
              :title="buildingTitle(inst)"
              @pointerdown="onBuildingPointerDown(inst, $event)"
              @dblclick.stop="openPanel(inst)"
            >
              <FactoryIcon :id="inst.type" :size="cellSize >= 26 ? 'md' : cellSize >= 16 ? 'sm' : 'xs'" />
              <span v-if="cellSize >= 26" class="tabular-nums opacity-80">Lv{{ inst.level }}</span>
              <span class="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full" :class="statusDotClass(inst)" />
            </button>

            <div v-if="marquee" class="pointer-events-none absolute z-20 border-2 border-primary bg-primary/10" :style="marqueeStyle" />
            <div v-if="selectedType && hoverCell" class="pointer-events-none absolute z-20 border-2 border-primary/70 bg-primary/10" :style="hoverStyle" />
          </div>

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
    </div>

    <InstancePanel v-model:open="panelOpen" :instance-id="activeId" />
    <BatchConfigDialog
      v-model:open="batchConfigOpen"
      :buildings="selectedBuildings"
      @recipe="batchRecipe"
      @ore="batchOre"
      @module="batchModule"
      @copy="batchCopyConfig"
      @upgrade="batchUpgrade"
    />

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
    ArrowUpCircle,
    Check,
    Eraser,
    Factory,
    FlaskConical,
    Hand,
    LayoutGrid,
    LayoutTemplate,
    ListOrdered,
    Lock,
    MousePointer2,
    Move,
    Plus,
    Power,
    PowerOff,
    Scan,
    Search,
    Settings2,
    Trash2,
    Warehouse,
    X,
    Zap,
    ZoomIn,
    ZoomOut
  } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import BatchConfigDialog from '@/components/factory/BatchConfigDialog.vue'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import InstancePanel from '@/components/factory/InstancePanel.vue'
  import FactoryDiagnostics from '@/components/factory/FactoryDiagnostics.vue'
  import FactoryPriority from '@/components/factory/FactoryPriority.vue'
  import FactoryTemplates from '@/components/factory/FactoryTemplates.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS, BUILDING_GROUP, FACTORY_GRID_SIZE, MAX_INSTANCES } from '@/config/factory'
  import { RECIPE_MAP } from '@/config/factory/recipes'
  import { MATERIALS } from '@/config/factory/materials'
  import { RECIPES } from '@/config/factory/recipes'
  import { TECH_MAP } from '@/config/factory/techs'
  import { storageCap } from '@/logic/factory/engine'
  import type { BuildingId, BuildingInstance, MaterialId, ModuleType } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()

  const gridSize = FACTORY_GRID_SIZE
  const maxEntities = MAX_INSTANCES
  const buildings = computed(() => store.factory.buildings)
  const runningCount = computed(() => buildings.value.filter(inst => inst.enabled).length)

  const totalInstalled = computed(() => {
    const stats = store.factory.powerStats
    return (stats?.thermal.installed ?? 0) + (stats?.solar.installed ?? 0) + (stats?.nuclear.installed ?? 0)
  })
  const totalUsed = computed(() => {
    const stats = store.factory.powerStats
    return (stats?.thermal.used ?? 0) + (stats?.solar.used ?? 0) + (stats?.nuclear.used ?? 0)
  })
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
  const paletteVisible = ref(false)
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
    if (panMode.value || event.button === 1 || event.button === 2) return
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

  /* ------------------------------- 格子画布 ------------------------------- */
  type CanvasTool = 'select' | 'pan'
  const MIN_CELL = 6
  const MAX_CELL = 64
  const cellSize = ref(24)
  const tool = ref<CanvasTool>('select')
  const spaceDown = ref(false)
  const manualZoom = ref(false)
  const gridScroll = ref<HTMLElement | null>(null)
  const gridEl = ref<HTMLElement | null>(null)
  const viewportSize = ref({ w: 0, h: 0 })
  const offset = ref({ x: 0, y: 0 })
  const panning = ref<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const hoverCell = ref<{ x: number; y: number } | null>(null)
  const marqueeStart = ref<{ x: number; y: number } | null>(null)
  const marqueeEnd = ref<{ x: number; y: number } | null>(null)

  const gridPixels = computed(() => gridSize * cellSize.value)
  const fitCell = computed(() => Math.max(MIN_CELL, Math.floor(Math.min(viewportSize.value.w, viewportSize.value.h) / gridSize)))
  const coverCell = computed(() => Math.max(MIN_CELL, Math.ceil(Math.max(viewportSize.value.w, viewportSize.value.h) / gridSize)))
  const zoomPercent = computed(() => Math.max(100, Math.round((cellSize.value / fitCell.value) * 100)))
  const panMode = computed(() => tool.value === 'pan' || spaceDown.value)

  const gridStyle = computed(() => ({
    width: `${gridPixels.value}px`,
    height: `${gridPixels.value}px`,
    transform: `translate3d(${offset.value.x}px, ${offset.value.y}px, 0)`,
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

  function cellFromEvent(event: PointerEvent | WheelEvent): { x: number; y: number } | null {
    const el = gridEl.value
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const x = Math.floor((event.clientX - rect.left) / cellSize.value)
    const y = Math.floor((event.clientY - rect.top) / cellSize.value)
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return null
    return { x, y }
  }

  /** 限制平移：小于视口时居中，大于视口时不允许拖出空白 */
  function clampOffset(x: number, y: number): { x: number; y: number } {
    const vw = viewportSize.value.w
    const vh = viewportSize.value.h
    const size = gridPixels.value
    const nextX = size <= vw ? (vw - size) / 2 : Math.min(0, Math.max(vw - size, x))
    const nextY = size <= vh ? (vh - size) / 2 : Math.min(0, Math.max(vh - size, y))
    return { x: nextX, y: nextY }
  }

  function applyOffset(x: number, y: number): void {
    offset.value = clampOffset(x, y)
  }

  function updateViewport(): void {
    const el = gridScroll.value
    if (!el) return
    viewportSize.value = { w: el.clientWidth, h: el.clientHeight }
    if (!manualZoom.value) {
      cellSize.value = fitCell.value
      offset.value = clampOffset(0, 0)
      return
    }
    cellSize.value = Math.max(fitCell.value, Math.min(MAX_CELL, cellSize.value))
    offset.value = clampOffset(offset.value.x, offset.value.y)
  }

  /** 适应画布：完整显示 36×36 */
  function fitGrid(): void {
    const el = gridScroll.value
    if (!el) return
    viewportSize.value = { w: el.clientWidth, h: el.clientHeight }
    manualZoom.value = false
    cellSize.value = fitCell.value
    offset.value = clampOffset(0, 0)
  }

  /** 默认铺满画布：避免出现大面积不可点击的空白边 */
  function coverCanvas(): void {
    const el = gridScroll.value
    if (!el) return
    viewportSize.value = { w: el.clientWidth, h: el.clientHeight }
    manualZoom.value = true
    cellSize.value = coverCell.value
    offset.value = clampOffset(0, 0)
  }

  /** 以锚点为中心缩放，并在缩放后重新夹紧边界 */
  function zoomTo(nextCell: number, anchorX?: number, anchorY?: number): void {
    const el = gridScroll.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    const oldCell = cellSize.value
    const next = Math.max(fitCell.value, Math.min(MAX_CELL, Math.round(nextCell)))
    if (next === oldCell) return
    const ax = anchorX ?? rect.left + rect.width / 2
    const ay = anchorY ?? rect.top + rect.height / 2
    const gx = (ax - rect.left - offset.value.x) / oldCell
    const gy = (ay - rect.top - offset.value.y) / oldCell
    cellSize.value = next
    manualZoom.value = next > fitCell.value
    offset.value = clampOffset(ax - rect.left - gx * next, ay - rect.top - gy * next)
  }

  function zoomBy(delta: number): void {
    zoomTo(cellSize.value + delta)
  }

  function onCanvasWheel(event: WheelEvent): void {
    const factor = Math.exp(-event.deltaY * 0.0015)
    zoomTo(cellSize.value * factor, event.clientX, event.clientY)
  }

  function startPan(event: PointerEvent): void {
    if (!gridScroll.value) return
    panning.value = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.value.x,
      originY: offset.value.y
    }
    gridScroll.value.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function onCanvasPointerDown(event: PointerEvent): void {
    if (event.button === 1 || event.button === 2 || panMode.value) {
      startPan(event)
      return
    }
    if (event.button !== 0) return
    const cell = cellFromEvent(event)
    if (!cell) {
      // 全览时格子外的画布留白仍可操作：点击空白处清空选择
      selectedIds.value = []
      resetPointer()
      return
    }
    hoverCell.value = cell
    if (selectedType.value) {
      placeAt(cell.x, cell.y)
      event.preventDefault()
      return
    }
    marqueeStart.value = cell
    marqueeEnd.value = cell
    gridScroll.value?.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function onCanvasPointerMove(event: PointerEvent): void {
    if (panning.value) {
      applyOffset(panning.value.originX + event.clientX - panning.value.startX, panning.value.originY + event.clientY - panning.value.startY)
      return
    }
    const cell = cellFromEvent(event)
    hoverCell.value = cell
    if (marqueeStart.value && cell) marqueeEnd.value = cell
  }

  function onCanvasPointerUp(event: PointerEvent): void {
    if (panning.value) {
      if (gridScroll.value?.hasPointerCapture(event.pointerId)) gridScroll.value.releasePointerCapture(event.pointerId)
      panning.value = null
      return
    }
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

  function onCanvasPointerLeave(): void {
    if (!panning.value) hoverCell.value = null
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

  function resetPointer(): void {
    marqueeStart.value = null
    marqueeEnd.value = null
    hoverCell.value = null
  }

  function togglePalette(): void {
    paletteVisible.value = !paletteVisible.value
    void nextTick(updateViewport)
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
  const batchConfigOpen = ref(false)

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

  function batchUpgrade(): void {
    let count = 0
    for (const inst of selectedBuildings.value) {
      if (store.upgrade(inst.id).ok) count += 1
    }
    if (count > 0) toast.success(`已升级 ${count} 座建筑`)
    else toast.error('批量升级失败', { description: '材料不足，或所选建筑都已满级' })
  }

  function batchRecipe(recipeId: string, slotMode: 'all' | 'empty'): void {
    const recipe = RECIPE_MAP[recipeId]
    if (!recipe) return
    let applied = 0
    let compatible = 0
    for (const inst of selectedBuildings.value) {
      const def = BUILDINGS[inst.type]
      if (!def.categories.includes(recipe.category)) continue
      compatible += 1
      for (let index = 0; index < inst.slots.length; index += 1) {
        if (slotMode === 'empty' && inst.slots[index]!.recipeId !== null) continue
        if (store.setSlot(inst.id, index, recipeId).ok) applied += 1
      }
    }
    if (applied > 0) toast.success(`已为 ${compatible} 座建筑设置 ${recipe.name}`, { description: `共 ${applied} 个槽位` })
    else toast.error('批量配方未生效', { description: '所选建筑没有兼容槽位，或配方尚未解锁' })
  }

  function batchOre(ore: MaterialId): void {
    let applied = 0
    for (const inst of selectedBuildings.value) {
      if (inst.type !== 'mine' && inst.type !== 'waterPump' && inst.type !== 'oilWell' && inst.type !== 'ventValve') continue
      for (let index = 0; index < inst.slots.length; index += 1) {
        if (store.assignOre(inst.id, index, ore).ok) applied += 1
      }
    }
    if (applied > 0) toast.success(`已设置 ${applied} 个采掘槽为 ${MATERIALS[ore].name}`)
    else toast.error('批量矿种未生效', { description: '所选建筑没有可用的采掘槽' })
  }

  function batchModule(type: ModuleType, count: number): void {
    let applied = 0
    for (const inst of selectedBuildings.value) {
      if (!BUILDINGS[inst.type].moduleSlots) continue
      if (store.setModule(inst.id, type, count).ok) applied += 1
    }
    if (applied > 0) toast.success(`已为 ${applied} 座建筑配置模块`, { description: count > 0 ? '会从仓库扣除对应模块' : '已移除该类型模块' })
    else toast.error('批量模块未生效', { description: '仓库模块不足，或所选建筑没有模块槽' })
  }

  function batchCopyConfig(): void {
    const source = selectedBuildings.value[0]
    if (!source) return
    const targets = selectedBuildings.value.filter(inst => inst.id !== source.id && inst.type === source.type)
    if (targets.length === 0) {
      toast.error('没有同类型目标', { description: '复制配置只会作用于与第一座建筑同类型的选中建筑' })
      return
    }
    let applied = 0
    for (const target of targets) {
      const def = BUILDINGS[target.type]
      let changed = false
      const slots = Math.min(source.slots.length, target.slots.length)
      for (let index = 0; index < slots; index += 1) {
        const from = source.slots[index]!
        const to = target.slots[index]!
        if (from.recipeId) {
          const result =
            def.yieldPerSlot || target.type === 'ventValve'
              ? store.assignOre(target.id, index, from.recipeId as MaterialId).ok
              : RECIPE_MAP[from.recipeId]
                ? store.setSlot(target.id, index, from.recipeId).ok
                : false
          if (result) changed = true
        } else if (to.recipeId) {
          const result = def.yieldPerSlot || target.type === 'ventValve' ? store.assignOre(target.id, index, null).ok : store.setSlot(target.id, index, null).ok
          if (result) changed = true
        }
        if (def.powerSlots && from.powerMachine) {
          if (store.setPowerMachine(target.id, index, from.powerMachine)) changed = true
        }
      }
      if (changed) applied += 1
    }
    if (applied > 0) toast.success(`已把配置复制到 ${applied} 座 ${BUILDINGS[source.type].name}`)
    else toast.error('复制配置未生效', { description: '目标建筑没有可用的兼容槽位' })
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
    if (event.code === 'Space') {
      spaceDown.value = true
      event.preventDefault()
      return
    }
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

  function onKeyup(event: KeyboardEvent): void {
    if (event.code === 'Space') spaceDown.value = false
  }

  let resizeObserver: ResizeObserver | null = null

  onMounted(() => {
    store.normalize()
    store.touchActivity()
    void nextTick(() => {
      coverCanvas()
      resizeObserver = new ResizeObserver(updateViewport)
      if (gridScroll.value) resizeObserver.observe(gridScroll.value)
    })
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('keyup', onKeyup)
  })

  onUnmounted(() => {
    resizeObserver?.disconnect()
    store.touchActivity()
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('keyup', onKeyup)
  })
</script>
