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

    <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <!-- 选择与操作工具栏 -->
        <div class="shrink-0 rounded-xl border bg-card/70 p-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedCells.length === 0" @click="openBuildDialogForSelection">
              <Plus class="h-3 w-3" />新建
            </Button>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedRegionCells.length === 0" @click="openZoneDialog">
              <MapPinned class="h-3 w-3" />区域
            </Button>
            <Button size="sm" :variant="tool === 'select' ? 'secondary' : 'ghost'" class="h-6 gap-1 px-2 text-[10px]" title="框选模式" @click="tool = 'select'">
              <MousePointer2 class="h-3 w-3" />选择
            </Button>
            <Button size="sm" :variant="tool === 'pan' ? 'secondary' : 'ghost'" class="h-6 gap-1 px-2 text-[10px]" title="拖动平移画布" @click="tool = 'pan'">
              <Hand class="h-3 w-3" />平移
            </Button>
            <Badge variant="secondary" class="h-6 gap-1 text-[10px]">
              <Check class="h-3 w-3" />已选 {{ selectedIds.length }}<span v-if="selectedCells.length"> · 空格 {{ selectedCells.length }}</span>
            </Badge>
            <Button size="sm" variant="outline" class="h-6 gap-1 px-2 text-[10px]" :disabled="selectedIds.length === 0" @click="selectSameType">
              <LayoutGrid class="h-3 w-3" />同种类型
            </Button>
            <Button size="sm" variant="outline" class="h-6 px-2 text-[10px]" :disabled="buildings.length === 0" @click="selectAll">
              全选
            </Button>
            <Button size="sm" variant="ghost" class="h-6 px-2 text-[10px]" :disabled="selectedIds.length === 0 && selectedCells.length === 0" @click="clearSelection">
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
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="缩小（不小于铺满视口）" :disabled="cellSize <= minCell" @click="zoomBy(-4)">
                <ZoomOut class="h-3.5 w-3.5" />
              </Button>
              <span class="w-12 text-center text-[10px] tabular-nums text-muted-foreground">{{ zoomPercent }}%</span>
              <Button size="sm" variant="ghost" class="h-6 w-6 p-0" title="放大" @click="zoomBy(4)">
                <ZoomIn class="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="ghost" class="h-6 gap-1 px-1.5 text-[10px]" title="复位画布（铺满视口）" @click="resetCanvas">
                <Scan class="h-3 w-3" />复位
              </Button>
            </div>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
            <span v-if="selectedCells.length" class="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-primary">
              已选 {{ selectedCells.length }} 个空格，可批量新建
            </span>
            <span v-if="hoverCell" class="tabular-nums">坐标 ({{ hoverCell.x }}, {{ hoverCell.y }})</span>
            <span>左键选择 · Shift 多选/框选 · 双击空格新建 · 双击建筑配置 · 空格拖动平移 · 滚轮缩放 · Esc 取消</span>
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
          @dblclick="onCanvasDoubleClick"
          @contextmenu.prevent="onCanvasContextMenu"
        >
          <div
            ref="gridEl"
            class="absolute left-0 top-0 touch-none select-none will-change-transform"
            :style="gridStyle"
            role="grid"
            aria-label="36×36 生产格子图"
          >
            <!-- 区域颜色遮罩：悬停区域时隐藏，让玩家看清该区域 -->
            <div
              v-for="zone in zones"
              v-show="hoveredZoneId !== zone.id"
              :key="`zone-fill-${zone.id}`"
              class="pointer-events-none absolute inset-0 z-[1]"
            >
              <div v-for="key in zone.cells" :key="`${zone.id}-${key}`" class="absolute" :style="zoneCellStyle(key, zone.color)" />
            </div>

            <button
              v-for="inst in visibleBuildings"
              :key="inst.id"
              type="button"
              class="absolute z-10 flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border text-[9px] leading-none transition-colors [&_img]:max-h-full [&_img]:max-w-full"
              :class="[
                statusClass(inst),
                selectedSet.has(inst.id) ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : '',
                dragTargetIds.has(inst.id) ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-background' : ''
              ]"
              :style="buildingStyle(inst)"
              :aria-label="buildingTitle(inst)"
              :data-instance-id="inst.id"
              @pointerenter="showBuildingTooltip(inst, $event)"
              @pointermove="moveBuildingTooltip"
              @pointerleave="hideBuildingTooltip"
              @contextmenu.prevent.stop="openContextMenu(inst, $event)"
            >
              <FactoryIcon :id="inst.type" :size="cellSize >= 26 ? 'md' : cellSize >= 16 ? 'sm' : 'xs'" />
              <span v-if="cellSize >= 26" class="tabular-nums opacity-80">Lv{{ inst.level }}</span>
              <span class="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full" :class="statusDotClass(inst)" />
            </button>

            <!-- 区域外边界：相邻区域各自向内缩进，边框不重合 -->
            <svg class="pointer-events-none absolute inset-0 z-[12]" :width="gridPixels" :height="gridPixels" :viewBox="`0 0 ${gridPixels} ${gridPixels}`">
              <path
                v-for="zone in zones"
                :key="`zone-border-${zone.id}`"
                :d="zoneBorderPath(zone)"
                fill="none"
                :stroke="zone.color"
                stroke-width="1.6"
                stroke-linecap="round"
                opacity="0.92"
              />
            </svg>

            <!-- 区域名称：悬停区域时隐藏，始终浮在遮罩之上 -->
            <div
              v-for="zone in zones"
              v-show="hoveredZoneId !== zone.id"
              :key="`zone-label-${zone.id}`"
              class="pointer-events-none absolute z-[13] flex max-w-48 items-center justify-center text-[10px] font-medium text-foreground"
              :class="zone.icon ? 'p-0.5' : 'rounded px-1.5 py-0.5 shadow-sm'"
              :style="{
                ...zoneLabelStyle(zone),
                backgroundColor: zone.icon ? 'transparent' : 'color-mix(in srgb, var(--background) 88%, transparent)',
                border: zone.icon ? 'none' : `1px solid ${zone.color}`
              }"
              :title="zone.name"
            >
              <FactoryIcon v-if="zone.icon" :id="zone.icon" size="2xl" class="drop-shadow-lg" />
              <span v-else class="truncate">{{ zone.name }}</span>
            </div>

            <div
              v-for="ghost in dragGhosts"
              :key="ghost.id"
              class="pointer-events-none absolute z-30 rounded-md border-2 border-primary bg-primary/15"
              :style="ghost.style"
            />
            <div
              v-for="cell in selectedCellList"
              :key="cell.key"
              class="pointer-events-none absolute z-[9] rounded-sm border-2 border-primary/60 bg-primary/10"
              :style="cellOverlayStyle(cell)"
            />
            <div v-if="marquee" class="pointer-events-none absolute z-20 border-2 border-primary bg-primary/10" :style="marqueeStyle" />
          </div>

          <div
            v-if="buildings.length === 0"
            class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6 text-center"
          >
            <div class="rounded-lg border border-dashed bg-background/80 px-4 py-3 text-xs text-muted-foreground">
              双击空白格打开建筑库；也可以先框选多个空格再批量建造
            </div>
          </div>
        </div>
      </div>

    <InstancePanel v-model:open="panelOpen" :instance-id="activeId" />
    <BuildLibraryDialog v-model:open="buildDialogOpen" :cells="buildCells" @build="buildFromLibrary" />
    <ZoneDialog v-model:open="zoneDialogOpen" :cells="zoneCells" :zones="zones" @create="createZoneFromDialog" />
    <BatchConfigDialog
      v-model:open="batchConfigOpen"
      :buildings="selectedBuildings"
      @recipe="batchRecipe"
      @ore="batchOre"
      @module="batchModule"
      @copy="batchCopyConfig"
      @upgrade="batchUpgrade"
    />

    <!-- 实例悬浮提示 -->
    <Teleport to="body">
      <div
        v-if="tooltipInstance && !dragState && !contextMenu"
        class="pointer-events-none fixed z-[80] w-60 rounded-lg border bg-popover/95 px-2.5 py-2 text-popover-foreground shadow-xl backdrop-blur-sm"
        :style="tooltipStyle"
      >
        <div class="flex items-center gap-1.5">
          <FactoryIcon :id="tooltipInstance.type" size="sm" />
          <span class="truncate text-xs font-medium">{{ BUILDINGS[tooltipInstance.type].name }}</span>
          <Badge variant="secondary" class="ml-auto text-[9px]">Lv{{ tooltipInstance.level }}</Badge>
        </div>
        <div class="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
          <span class="tabular-nums">坐标 ({{ tooltipInstance.x }}, {{ tooltipInstance.y }})</span>
          <span>{{ STATUS_LABEL[statusOf(tooltipInstance)] }}</span>
        </div>
        <div class="mt-1 text-[10px] text-muted-foreground">
          槽位 {{ activeSlotCount(tooltipInstance) }} / {{ tooltipInstance.slots.length }}
          <span v-if="tooltipInstance.modules.length"> · 模块 {{ tooltipInstance.modules.length }}</span>
        </div>
        <div class="mt-1.5 grid grid-cols-8 gap-0.5">
          <div
            v-for="(slot, index) in tooltipSlotCells"
            :key="index"
            class="flex h-5 items-center justify-center rounded border"
            :class="slotCellClass(slot)"
          >
            <FactoryIcon v-if="slotIconId(slot)" :id="slotIconId(slot)!" size="xs" />
          </div>
        </div>
        <div class="mt-1.5 flex items-center justify-between border-t pt-1 text-[9px] text-muted-foreground">
          <span>双击打开配置</span>
          <span>右键更多</span>
        </div>
      </div>
    </Teleport>
    <Teleport to="body">
      <div v-if="contextMenu" class="fixed inset-0 z-[90]" @pointerdown.self="closeContextMenu">
        <div class="fixed w-56 rounded-xl border bg-popover p-1 text-popover-foreground shadow-xl" :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }" @contextmenu.prevent>
          <div class="flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-medium">
            <FactoryIcon v-if="contextMenuInstance" :id="contextMenuInstance.type" size="sm" />
            <span class="truncate">{{ contextMenuInstance ? BUILDINGS[contextMenuInstance.type].name : '' }}</span>
            <Badge variant="outline" class="ml-auto text-[9px]">格 ({{ contextMenuInstance?.x }}, {{ contextMenuInstance?.y }})</Badge>
          </div>
          <div class="my-1 h-px bg-border" />
          <button
            v-if="selectedCells.length"
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent"
            @click="openBuildFromSelection"
          >
            <Plus class="h-3.5 w-3.5" />新建建筑（{{ selectedCells.length }} 空格）
          </button>
          <button
            v-if="selectedRegionCells.length"
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent"
            @click="openZoneDialogFromContext"
          >
            <MapPinned class="h-3.5 w-3.5" />创建区域（{{ selectedRegionCells.length }} 格）
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="openContextInstance">
            <Settings2 class="h-3.5 w-3.5" />打开配置
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="copyContextConfig">
            <Copy class="h-3.5 w-3.5" />复制配置
          </button>
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent disabled:opacity-40"
            :disabled="!canPasteContext"
            @click="pasteContextConfig"
          >
            <ClipboardPaste class="h-3.5 w-3.5" />粘贴到此建筑
          </button>
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent disabled:opacity-40"
            :disabled="contextSelectionTargets.length === 0"
            @click="pasteContextToSelection"
          >
            <ClipboardPaste class="h-3.5 w-3.5" />粘贴到选中同类型（{{ contextSelectionTargets.length }}）
          </button>
          <div class="my-1 h-px bg-border" />
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="toggleContextEnabled">
            <Power v-if="contextMenuInstance?.enabled" class="h-3.5 w-3.5" />
            <PowerOff v-else class="h-3.5 w-3.5" />
            {{ contextMenuInstance?.enabled ? '停用' : '启用' }}
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="upgradeContext">
            <ArrowUpCircle class="h-3.5 w-3.5" />升级
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="clearContextSlots">
            <Eraser class="h-3.5 w-3.5" />清空槽位
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="selectContextType">
            <LayoutGrid class="h-3.5 w-3.5" />选择同种类型
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="focusContextInstance">
            <Crosshair class="h-3.5 w-3.5" />居中显示
          </button>
          <div class="my-1 h-px bg-border" />
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] text-destructive hover:bg-destructive/10" @click="demolishContext">
            <Trash2 class="h-3.5 w-3.5" />拆除
          </button>
        </div>
      </div>
    </Teleport>

    <!-- 空格右键菜单 -->
    <Teleport to="body">
      <div v-if="cellContextMenu" class="fixed inset-0 z-[90]" @pointerdown.self="closeCellContextMenu">
        <div class="fixed w-52 rounded-xl border bg-popover p-1 text-popover-foreground shadow-xl" :style="{ left: `${cellContextMenu.x}px`, top: `${cellContextMenu.y}px` }" @contextmenu.prevent>
          <div class="px-2 py-1.5 text-[11px] font-medium">空格 × {{ cellContextMenu.cells.length }}</div>
          <div class="my-1 h-px bg-border" />
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="openBuildFromCellMenu">
            <Plus class="h-3.5 w-3.5" />新建建筑
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="openZoneDialogFromCellMenu">
            <MapPinned class="h-3.5 w-3.5" />创建区域（{{ cellContextMenu.cells.length }} 格）
          </button>
          <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-accent" @click="clearCellContextSelection">
            <X class="h-3.5 w-3.5" />取消选择
          </button>
        </div>
      </div>
    </Teleport>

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
    ClipboardPaste,
    Copy,
    Crosshair,
    Eraser,
    Factory,
    FlaskConical,
    Hand,
    LayoutGrid,
    LayoutTemplate,
    ListOrdered,
    MapPinned,
    MousePointer2,
    Move,
    Plus,
    Power,
    PowerOff,
    Scan,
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
  import BuildLibraryDialog from '@/components/factory/BuildLibraryDialog.vue'
  import ZoneDialog from '@/components/factory/ZoneDialog.vue'
  import InstancePanel from '@/components/factory/InstancePanel.vue'
  import FactoryDiagnostics from '@/components/factory/FactoryDiagnostics.vue'
  import FactoryPriority from '@/components/factory/FactoryPriority.vue'
  import FactoryTemplates from '@/components/factory/FactoryTemplates.vue'
  import FactoryToolDialog from '@/components/factory/FactoryToolDialog.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { useTheme } from '@/composables/useTheme'
  import { BUILDINGS, BUILDING_GROUP, FACTORY_GRID_SIZE, MAX_INSTANCES } from '@/config/factory'
  import { RECIPE_MAP } from '@/config/factory/recipes'
  import { MATERIALS } from '@/config/factory/materials'
  import { isInsideGrid, storageCap } from '@/logic/factory/engine'
  import type { BuildingId, BuildingInstance, MaterialId, ModuleType, PowerMachine, Slot } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()
  const { isDark } = useTheme()

  const gridSize = FACTORY_GRID_SIZE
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

  /* ------------------------------- 选择与建造 ------------------------------- */
  const selectedIds = ref<string[]>([])
  const selectedSet = computed(() => new Set(selectedIds.value))
  const selectedBuildings = computed(() => buildings.value.filter(inst => selectedSet.value.has(inst.id)))
  const selectedCells = ref<string[]>([])
  const selectedCellSet = computed(() => new Set(selectedCells.value))
  const selectedCellList = computed(() => {
    const occupied = new Set(buildings.value.map(inst => `${inst.x},${inst.y}`))
    return selectedCells.value
      .map(key => {
        const [x, y] = key.split(',').map(Number)
        return { key, x: x ?? 0, y: y ?? 0 }
      })
      .filter(cell => !occupied.has(cell.key))
  })
  const selectedRegionCells = computed(() => {
    const set = new Set(selectedCells.value)
    for (const inst of selectedBuildings.value) set.add(`${inst.x},${inst.y}`)
    return [...set]
  })
  const zones = computed(() => store.factory.zones ?? [])
  const zoneDialogOpen = ref(false)
  const zoneCells = ref<string[]>([])
  const buildDialogOpen = ref(false)
  const buildCells = ref<Array<{ x: number; y: number }>>([])
  const cellContextMenu = ref<{ x: number; y: number; cells: Array<{ x: number; y: number }> } | null>(null)
  const lastEmptyClick = ref<{ key: string; time: number } | null>(null)

  watch(buildings, list => {
    const alive = new Set(list.map(inst => inst.id))
    const next = selectedIds.value.filter(id => alive.has(id))
    if (next.length !== selectedIds.value.length) selectedIds.value = next
    const occupied = new Set(list.map(inst => `${inst.x},${inst.y}`))
    const cells = selectedCells.value.filter(key => !occupied.has(key))
    if (cells.length !== selectedCells.value.length) selectedCells.value = cells
    if (tooltipInstance.value && !alive.has(tooltipInstance.value.id)) tooltipInstance.value = null
  })

  function toggleSelected(id: string): void {
    selectedIds.value = selectedSet.value.has(id) ? selectedIds.value.filter(item => item !== id) : [...selectedIds.value, id]
  }

  function toggleCell(key: string): void {
    selectedCells.value = selectedCellSet.value.has(key) ? selectedCells.value.filter(item => item !== key) : [...selectedCells.value, key]
  }

  function clearSelection(): void {
    selectedIds.value = []
    selectedCells.value = []
  }

  function selectAll(): void {
    selectedIds.value = buildings.value.map(inst => inst.id)
    selectedCells.value = []
  }

  function selectSameType(): void {
    const first = selectedBuildings.value[0]
    if (!first) return
    selectedIds.value = buildings.value.filter(inst => inst.type === first.type).map(inst => inst.id)
    selectedCells.value = []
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
  const MAX_CELL = 512
  const cellSize = ref(24)
  const tool = ref<CanvasTool>('select')
  const spaceDown = ref(false)
  const gridScroll = ref<HTMLElement | null>(null)
  const gridEl = ref<HTMLElement | null>(null)
  const viewportSize = ref({ w: 0, h: 0 })
  const offset = ref({ x: 0, y: 0 })
  const panning = ref<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const hoverCell = ref<{ x: number; y: number } | null>(null)
  const marqueeStart = ref<{ x: number; y: number } | null>(null)
  const marqueeEnd = ref<{ x: number; y: number } | null>(null)
  const marqueeCandidate = ref<string | null>(null)
  const marqueeCandidateCell = ref<string | null>(null)
  const marqueeMoved = ref(false)
  interface DragState {
    ids: string[]
    anchorX: number
    anchorY: number
    origins: Record<string, { x: number; y: number }>
    pointerId: number
    moved: boolean
  }
  const dragState = ref<DragState | null>(null)
  const dragCell = ref<{ x: number; y: number } | null>(null)
  const tooltipInstance = ref<BuildingInstance | null>(null)
  const tooltipPoint = ref({ x: 0, y: 0 })
  const contextMenu = ref<{ instanceId: string; x: number; y: number } | null>(null)
  const clipboard = ref<{ type: BuildingId; slots: Array<{ recipeId: string | null; powerMachine?: PowerMachine }> } | null>(null)

  const gridPixels = computed(() => gridSize * cellSize.value)
  /** 最小缩放 = 36 列横向刚好铺满，左右不露白也不截断 */
  const minCell = computed(() => (viewportSize.value.w > 0 ? Math.max(MIN_CELL, viewportSize.value.w / gridSize) : 24))
  const zoomPercent = computed(() => Math.round((cellSize.value / minCell.value) * 100))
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

  const hoveredZoneId = computed(() => {
    const cell = hoverCell.value
    if (!cell) return null
    const key = `${cell.x},${cell.y}`
    return zones.value.find(zone => zone.cells.includes(key))?.id ?? null
  })

  function zoneCellStyle(key: string, color: string): Record<string, string> {
    const [x, y] = key.split(',').map(Number)
    const alpha = isDark.value ? '42' : '2a'
    return {
      left: `${(x ?? 0) * cellSize.value}px`,
      top: `${(y ?? 0) * cellSize.value}px`,
      width: `${cellSize.value}px`,
      height: `${cellSize.value}px`,
      backgroundColor: `${color}${alpha}`
    }
  }

  function zoneLabelStyle(zone: { cells: string[] }): Record<string, string> {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const key of zone.cells) {
      const [x = 0, y = 0] = key.split(',').map(Number)
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return {}
    return {
      left: `${((minX + maxX + 1) / 2) * cellSize.value}px`,
      top: `${((minY + maxY + 1) / 2) * cellSize.value}px`,
      transform: 'translate(-50%, -50%)',
      maxWidth: `${Math.max(120, cellSize.value * 8)}px`
    }
  }

  /** 只画区域外边界，并向内缩进；相邻区域边框之间保留缝隙，避免重叠 */
  function zoneBorderPath(zone: { cells: string[] }): string {
    const cells = new Set(zone.cells)
    const inset = Math.max(1, Math.min(2.2, cellSize.value * 0.04))
    const parts: string[] = []
    const unit = cellSize.value
    for (const key of zone.cells) {
      const [x, y] = key.split(',').map(Number)
      if (x === undefined || y === undefined) continue
      const left = x * unit
      const top = y * unit
      const right = left + unit
      const bottom = top + unit
      if (!cells.has(`${x},${y - 1}`)) parts.push(`M ${left + inset} ${top + inset} L ${right - inset} ${top + inset}`)
      if (!cells.has(`${x},${y + 1}`)) parts.push(`M ${left + inset} ${bottom - inset} L ${right - inset} ${bottom - inset}`)
      if (!cells.has(`${x - 1},${y}`)) parts.push(`M ${left + inset} ${top + inset} L ${left + inset} ${bottom - inset}`)
      if (!cells.has(`${x + 1},${y}`)) parts.push(`M ${right - inset} ${top + inset} L ${right - inset} ${bottom - inset}`)
    }
    return parts.join(' ')
  }

  function openZoneDialog(): void {
    const cells = selectedRegionCells.value
    if (cells.length === 0) {
      toast.info('请先选择要划分的格子')
      return
    }
    zoneCells.value = cells
    zoneDialogOpen.value = true
  }

  function createZoneFromDialog(payload: { name: string; color: string; icon?: string; mergeInto?: string }): void {
    const result = store.createZone(zoneCells.value, payload.name, payload.color, payload.icon, payload.mergeInto)
    if (result.ok) toast.success(payload.mergeInto ? '已合并区域' : `已创建区域「${payload.name}」`)
    else toast.error('创建区域失败')
    zoneDialogOpen.value = false
  }

  function openZoneDialogFromContext(): void {
    closeContextMenu()
    openZoneDialog()
  }

  function openZoneDialogFromCellMenu(): void {
    const menuCells = cellContextMenu.value?.cells
    closeCellContextMenu()
    const cells = menuCells ? menuCells.map(cell => `${cell.x},${cell.y}`) : selectedRegionCells.value
    if (cells.length === 0) {
      toast.info('请先选择要划分的格子')
      return
    }
    zoneCells.value = cells
    zoneDialogOpen.value = true
  }

  function openBuildDialogForSelection(): void {
    const cells = selectedCellList.value.map(cell => ({ x: cell.x, y: cell.y }))
    if (cells.length === 0) {
      toast.info('请先选择空白格')
      return
    }
    buildCells.value = cells
    buildDialogOpen.value = true
  }

  function openBuildDialogForCell(cell: { x: number; y: number }): void {
    const key = `${cell.x},${cell.y}`
    const cells = selectedCells.value.includes(key) && selectedCellList.value.length > 0
      ? selectedCellList.value.map(item => ({ x: item.x, y: item.y }))
      : [{ x: cell.x, y: cell.y }]
    selectedCells.value = cells.map(item => `${item.x},${item.y}`)
    selectedIds.value = []
    buildCells.value = cells
    buildDialogOpen.value = true
  }

  function buildFromLibrary(type: BuildingId): void {
    const cells = buildCells.value.filter(cell => !buildingMap.value.has(`${cell.x},${cell.y}`))
    if (cells.length === 0) {
      buildDialogOpen.value = false
      toast.info('没有可建造的空格')
      return
    }
    const result = store.buildBatch(type, cells)
    buildDialogOpen.value = false
    if (result.ok) {
      const built = result.batchBuild?.built ?? 0
      const skipped = result.batchBuild?.skipped ?? 0
      toast.success(`已建造 ${built} 座 ${BUILDINGS[type].name}`, skipped > 0 ? { description: `${skipped} 个格子已占用或材料不足` } : undefined)
      selectedCells.value = []
    } else {
      toast.error('建造失败', { description: '材料不足、建筑未解锁或实体数量已达上限' })
    }
  }

  function openBuildFromSelection(): void {
    closeContextMenu()
    openBuildDialogForSelection()
  }

  function openBuildFromCellMenu(): void {
    const cells = cellContextMenu.value?.cells ?? []
    closeCellContextMenu()
    if (cells.length === 0) return
    buildCells.value = cells
    buildDialogOpen.value = true
  }

  function clearCellContextSelection(): void {
    selectedCells.value = []
    selectedIds.value = []
    closeCellContextMenu()
  }

  function onCanvasContextMenu(event: MouseEvent): void {
    const cell = cellFromEvent(event)
    if (!cell) return
    const key = `${cell.x},${cell.y}`
    if (buildingMap.value.has(key)) return
    let cells: Array<{ x: number; y: number }>
    if (selectedCells.value.includes(key) && selectedCellList.value.length > 0) {
      cells = selectedCellList.value.map(item => ({ x: item.x, y: item.y }))
    } else {
      selectedIds.value = []
      selectedCells.value = [key]
      cells = [{ x: cell.x, y: cell.y }]
    }
    closeContextMenu()
    cellContextMenu.value = {
      cells,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 230)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 170))
    }
  }

  function closeCellContextMenu(): void {
    cellContextMenu.value = null
  }

  function cellOverlayStyle(cell: { x: number; y: number }): Record<string, string> {
    return {
      left: `${cell.x * cellSize.value + 0.5}px`,
      top: `${cell.y * cellSize.value + 0.5}px`,
      width: `${cellSize.value - 1}px`,
      height: `${cellSize.value - 1}px`
    }
  }

  function buildingStyle(inst: BuildingInstance): Record<string, string> {
    const gap = 1
    return {
      left: `${inst.x * cellSize.value + gap}px`,
      top: `${inst.y * cellSize.value + gap}px`,
      width: `${cellSize.value - gap * 2}px`,
      height: `${cellSize.value - gap * 2}px`
    }
  }

  const dragPlacements = computed<Array<{ id: string; x: number; y: number }>>(() => {
    const state = dragState.value
    const cell = dragCell.value
    if (!state || !cell) return []
    const dx = cell.x - state.anchorX
    const dy = cell.y - state.anchorY
    if (dx === 0 && dy === 0) return []
    return state.ids.map(id => {
      const origin = state.origins[id]!
      return { id, x: origin.x + dx, y: origin.y + dy }
    })
  })
  const dragTargetIds = computed(() => {
    const state = dragState.value
    if (!state) return new Set<string>()
    const moving = new Set(state.ids)
    const ids = new Set<string>()
    for (const placement of dragPlacements.value) {
      const inst = buildingMap.value.get(`${placement.x},${placement.y}`)
      if (inst && !moving.has(inst.id)) ids.add(inst.id)
    }
    return ids
  })
  const dragGhosts = computed(() =>
    dragPlacements.value.map(placement => ({
      id: placement.id,
      style: {
        left: `${placement.x * cellSize.value + 1}px`,
        top: `${placement.y * cellSize.value + 1}px`,
        width: `${cellSize.value - 2}px`,
        height: `${cellSize.value - 2}px`
      }
    }))
  )
  const tooltipStyle = computed(() => {
    if (typeof window === 'undefined') return {}
    return {
      left: `${Math.max(8, Math.min(tooltipPoint.value.x + 14, window.innerWidth - 252))}px`,
      top: `${Math.max(8, Math.min(tooltipPoint.value.y + 14, window.innerHeight - 210))}px`
    }
  })
  const tooltipSlotCells = computed<Array<Slot | null>>(() => {
    const cells: Array<Slot | null> = (tooltipInstance.value?.slots ?? []).slice(0, 16)
    while (cells.length < 16) cells.push(null)
    return cells
  })

  function slotIconId(slot: Slot | null): string | null {
    if (!slot) return null
    if (slot.recipeId) {
      if (MATERIALS[slot.recipeId as MaterialId]) return slot.recipeId
      const recipe = RECIPE_MAP[slot.recipeId]
      const output = recipe ? Object.keys(recipe.outputs)[0] : undefined
      return output ?? slot.outputItem ?? null
    }
    if (slot.techId) return 'automationPack'
    if (slot.powerMachine) return slot.powerMachine
    return null
  }

  function slotCellClass(slot: Slot | null): string {
    if (!slot) return 'border-dashed border-border/40 bg-muted/10'
    if (slot.recipeId) return 'border-primary/30 bg-primary/10'
    if (slot.techId) return 'border-sky-500/30 bg-sky-500/10'
    if (slot.powerMachine) return 'border-amber-500/30 bg-amber-500/10'
    return 'border-border/50 bg-muted/20'
  }
  const contextMenuInstance = computed(() => (contextMenu.value ? buildings.value.find(inst => inst.id === contextMenu.value!.instanceId) ?? null : null))
  const contextSelectionTargets = computed(() => {
    const data = clipboard.value
    if (!data) return []
    return selectedBuildings.value.filter(inst => inst.type === data.type)
  })
  const canPasteContext = computed(() => Boolean(contextMenuInstance.value && clipboard.value && clipboard.value.type === contextMenuInstance.value.type))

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
  function cellFromEvent(event: MouseEvent | PointerEvent | WheelEvent): { x: number; y: number } | null {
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
    cellSize.value = Math.max(minCell.value, Math.min(MAX_CELL, cellSize.value))
    offset.value = clampOffset(offset.value.x, offset.value.y)
  }

  /** 复位画布：铺满视口，避免左右或上下出现大片不可操作空白 */
  function resetCanvas(): void {
    const el = gridScroll.value
    if (!el) return
    viewportSize.value = { w: el.clientWidth, h: el.clientHeight }
    cellSize.value = minCell.value
    offset.value = clampOffset(0, 0)
  }

  /** 以锚点为中心缩放，并在缩放后重新夹紧边界 */
  function zoomTo(nextCell: number, anchorX?: number, anchorY?: number): void {
    const el = gridScroll.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    const oldCell = cellSize.value
    const next = Math.max(minCell.value, Math.min(MAX_CELL, Math.round(nextCell)))
    if (next === oldCell) return
    const ax = anchorX ?? rect.left + rect.width / 2
    const ay = anchorY ?? rect.top + rect.height / 2
    const gx = (ax - rect.left - offset.value.x) / oldCell
    const gy = (ay - rect.top - offset.value.y) / oldCell
    cellSize.value = next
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
    hideBuildingTooltip()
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

  function capturePointer(event: PointerEvent): void {
    gridScroll.value?.setPointerCapture(event.pointerId)
  }

  function releasePointer(event: PointerEvent): void {
    if (gridScroll.value?.hasPointerCapture(event.pointerId)) gridScroll.value.releasePointerCapture(event.pointerId)
  }

  function beginMarquee(cell: { x: number; y: number }, candidate: string | null, event: PointerEvent): void {
    hideBuildingTooltip()
    marqueeStart.value = cell
    marqueeEnd.value = cell
    marqueeCandidate.value = candidate
    marqueeCandidateCell.value = candidate ? null : `${cell.x},${cell.y}`
    marqueeMoved.value = false
    capturePointer(event)
  }

  function onCanvasPointerDown(event: PointerEvent): void {
    if (event.button === 1 || panMode.value) {
      startPan(event)
      return
    }
    if (event.button !== 0) return
    const cell = cellFromEvent(event)
    if (!cell) {
      selectedIds.value = []
      resetPointer()
      return
    }
    hoverCell.value = cell
    const target = buildingMap.value.get(`${cell.x},${cell.y}`) ?? null

    // Shift + 拖动：在画布任意位置（包括建筑上）框选
    if (event.shiftKey) {
      beginMarquee(cell, target?.id ?? null, event)
      return
    }

    if (target) {
      if (event.ctrlKey || event.metaKey) {
        toggleSelected(target.id)
        return
      }
      const group = selectedSet.value.has(target.id) && selectedIds.value.length > 1
      if (!group) selectedIds.value = [target.id]
      if (!group) selectedCells.value = []
      const ids = group ? selectedBuildings.value.map(inst => inst.id) : [target.id]
      const origins: Record<string, { x: number; y: number }> = {}
      for (const id of ids) {
        const inst = buildings.value.find(item => item.id === id)
        if (inst) origins[id] = { x: inst.x, y: inst.y }
      }
      hideBuildingTooltip()
      dragState.value = { ids, anchorX: cell.x, anchorY: cell.y, origins, pointerId: event.pointerId, moved: false }
      dragCell.value = { ...cell }
      capturePointer(event)
      return
    }

    beginMarquee(cell, null, event)
  }

  function onCanvasPointerMove(event: PointerEvent): void {
    if (panning.value) {
      applyOffset(panning.value.originX + event.clientX - panning.value.startX, panning.value.originY + event.clientY - panning.value.startY)
      return
    }
    const cell = cellFromEvent(event)
    if (dragState.value) {
      hoverCell.value = cell
      if (cell) {
        dragCell.value = cell
        if (cell.x !== dragState.value.anchorX || cell.y !== dragState.value.anchorY) dragState.value.moved = true
      }
      return
    }
    hoverCell.value = cell
    if (marqueeStart.value && cell) {
      marqueeEnd.value = cell
      if (cell.x !== marqueeStart.value.x || cell.y !== marqueeStart.value.y) marqueeMoved.value = true
    }
  }

  function onCanvasPointerUp(event: PointerEvent): void {
    if (panning.value) {
      releasePointer(event)
      panning.value = null
      return
    }

    if (dragState.value) {
      const drag = dragState.value
      const cell = cellFromEvent(event)
      const placements = dragPlacements.value
      dragState.value = null
      dragCell.value = null
      releasePointer(event)
      if (!cell || placements.length === 0) return
      const moving = new Set(drag.ids)
      if (placements.some(placement => !isInsideGrid(placement.x, placement.y))) {
        toast.error('目标区域越界')
        return
      }
      const targetCells = new Set(placements.map(placement => `${placement.x},${placement.y}`))
      if (targetCells.size !== placements.length) {
        toast.error('目标区域重叠')
        return
      }

      // 目标格全部为空（或只被正在移动的自己占用）：整组平移
      const blocked = placements.filter(placement => {
        const occupant = buildingMap.value.get(`${placement.x},${placement.y}`)
        return occupant && !moving.has(occupant.id)
      })
      if (blocked.length > 0) {
        // 目标格必须全部被其它建筑占据，才能整组交换
        if (blocked.length !== placements.length) {
          toast.error('无法移动选中建筑', { description: '目标区域必须全部为空，或全部被其它建筑占据' })
          return
        }
        const result = store.swapGroups(placements.map(placement => ({ instanceId: placement.id, x: placement.x, y: placement.y })))
        const swapped = result.ok ? (result.batchAction?.buildings ?? 0) : 0
        if (result.ok && swapped === placements.length) {
          if (placements.length === 1) toast.success('已交换位置')
          else toast.success(`已交换 ${swapped} 座建筑的位置`)
        } else {
          toast.error('交换位置失败', { description: `仅完成 ${swapped} / ${placements.length} 座` })
        }
        return
      }

      const result = store.layout(placements.map(placement => ({ instanceId: placement.id, x: placement.x, y: placement.y })))
      if (result.ok) {
        if (placements.length === 1 && placements[0]) toast.success(`已移动到 (${placements[0].x}, ${placements[0].y})`)
        else toast.success(`已移动 ${placements.length} 座建筑`)
      } else {
        toast.error('移动失败', { description: '目标区域不可用' })
      }
      return
    }

    const rect = marquee.value
    if (!rect) {
      resetPointer()
      return
    }
    const inside = visibleBuildings.value.filter(inst => inst.x >= rect.minX && inst.x <= rect.maxX && inst.y >= rect.minY && inst.y <= rect.maxY)
    const emptyCells: string[] = []
    for (let y = rect.minY; y <= rect.maxY; y += 1) {
      for (let x = rect.minX; x <= rect.maxX; x += 1) {
        const key = `${x},${y}`
        if (!buildingMap.value.has(key)) emptyCells.push(key)
      }
    }
    if (event.shiftKey) {
      if (!marqueeMoved.value && marqueeCandidate.value) {
        toggleSelected(marqueeCandidate.value)
      } else if (!marqueeMoved.value && marqueeCandidateCell.value) {
        toggleCell(marqueeCandidateCell.value)
      } else {
        const next = new Set(selectedIds.value)
        for (const inst of inside) next.add(inst.id)
        selectedIds.value = [...next]
        const nextCells = new Set(selectedCells.value)
        for (const key of emptyCells) nextCells.add(key)
        selectedCells.value = [...nextCells]
      }
    } else {
      const singleKey = rect.minX === rect.maxX && rect.minY === rect.maxY ? `${rect.minX},${rect.minY}` : null
      // 点击已选中的空格时保留多选，方便双击其中任意一格批量建造
      const keepCellSelection = Boolean(singleKey && selectedCells.value.includes(singleKey) && selectedCells.value.length > 1)
      if (!keepCellSelection) {
        selectedIds.value = inside.map(inst => inst.id)
        selectedCells.value = emptyCells
      }
      if (singleKey && !buildingMap.value.has(singleKey)) {
        registerEmptyClick({ x: rect.minX, y: rect.minY })
      }
    }
    resetPointer()
  }

  function onCanvasPointerLeave(): void {
    if (!panning.value && !dragState.value) hoverCell.value = null
  }

  function onCanvasDoubleClick(event: MouseEvent): void {
    const cell = cellFromEvent(event)
    if (!cell) return
    const inst = buildingMap.value.get(`${cell.x},${cell.y}`)
    if (inst) {
      selectedCells.value = []
      openPanel(inst)
    }
  }

  function registerEmptyClick(cell: { x: number; y: number }): void {
    const key = `${cell.x},${cell.y}`
    const now = performance.now()
    if (lastEmptyClick.value && lastEmptyClick.value.key === key && now - lastEmptyClick.value.time < 500) {
      lastEmptyClick.value = null
      openBuildDialogForCell(cell)
      return
    }
    lastEmptyClick.value = { key, time: now }
  }

  function resetPointer(): void {
    marqueeStart.value = null
    marqueeEnd.value = null
    marqueeCandidate.value = null
    marqueeCandidateCell.value = null
    marqueeMoved.value = false
    hoverCell.value = null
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

  function activeSlotCount(inst: BuildingInstance): number {
    return inst.slots.filter(slot => Boolean(slot.recipeId || slot.techId || slot.powerMachine)).length
  }

  function showBuildingTooltip(inst: BuildingInstance, event: PointerEvent): void {
    if (dragState.value || panning.value) return
    tooltipInstance.value = inst
    tooltipPoint.value = { x: event.clientX, y: event.clientY }
  }

  function moveBuildingTooltip(event: PointerEvent): void {
    if (!tooltipInstance.value || dragState.value || panning.value) return
    tooltipPoint.value = { x: event.clientX, y: event.clientY }
  }

  function hideBuildingTooltip(): void {
    tooltipInstance.value = null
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
    if (selectedIds.value.length === 0) return
    const result = store.batchUpgrade(selectedIds.value)
    const count = result.ok ? (result.batchAction?.buildings ?? 0) : 0
    if (result.ok && count > 0) toast.success(`已升级 ${count} 座建筑`)
    else toast.error('批量升级失败', { description: '材料不足，或所选建筑都已满级' })
  }

  function batchRecipe(recipeId: string, slotMode: 'all' | 'empty'): void {
    const recipe = RECIPE_MAP[recipeId]
    if (!recipe || selectedIds.value.length === 0) return
    const result = store.batchRecipe(selectedIds.value, recipeId, slotMode)
    const buildings = result.ok ? (result.batchAction?.buildings ?? 0) : 0
    const slots = result.ok ? (result.batchAction?.slots ?? 0) : 0
    if (result.ok && buildings > 0) toast.success(`已为 ${buildings} 座建筑设置 ${recipe.name}`, { description: `共 ${slots} 个槽位` })
    else toast.error('批量配方未生效', { description: '所选建筑没有兼容槽位，或配方尚未解锁' })
  }

  function batchOre(ore: MaterialId): void {
    if (selectedIds.value.length === 0) return
    const result = store.batchOre(selectedIds.value, ore)
    const slots = result.ok ? (result.batchAction?.slots ?? 0) : 0
    if (result.ok && slots > 0) toast.success(`已设置 ${slots} 个采掘槽为 ${MATERIALS[ore].name}`)
    else toast.error('批量矿种未生效', { description: '所选建筑没有可用的采掘槽' })
  }

  function batchModule(type: ModuleType, count: number): void {
    if (selectedIds.value.length === 0) return
    const result = store.batchModule(selectedIds.value, type, count)
    const buildings = result.ok ? (result.batchAction?.buildings ?? 0) : 0
    if (result.ok && buildings > 0) toast.success(`已为 ${buildings} 座建筑配置模块`, { description: count > 0 ? '会从仓库扣除对应模块' : '已移除该类型模块' })
    else toast.error('批量模块未生效', { description: '仓库模块不足，或所选建筑没有模块槽' })
  }

  interface ConfigSource {
    type: BuildingId
    slots: Array<{ recipeId: string | null; powerMachine?: PowerMachine }>
  }

  function applyConfigToTargets(source: ConfigSource, targets: BuildingInstance[]): number {
    const ids = targets.filter(target => target.type === source.type).map(target => target.id)
    if (ids.length === 0) return 0
    const slots = source.slots.map(slot => ({ recipeId: slot.recipeId, powerMachine: slot.powerMachine }))
    const result = store.batchConfigure(ids, source.type, slots)
    return result.ok ? (result.batchConfig?.buildings ?? ids.length) : 0
  }

  function batchCopyConfig(): void {
    const source = selectedBuildings.value[0]
    if (!source) return
    const targets = selectedBuildings.value.filter(inst => inst.id !== source.id && inst.type === source.type)
    if (targets.length === 0) {
      toast.error('没有同类型目标', { description: '复制配置只会作用于与第一座建筑同类型的选中建筑' })
      return
    }
    const applied = applyConfigToTargets(source, targets)
    if (applied > 0) toast.success(`已把配置复制到 ${applied} 座 ${BUILDINGS[source.type].name}`)
    else toast.error('复制配置未生效', { description: '目标建筑没有可用的兼容槽位' })
  }

  /* ------------------------------- 右键菜单 ------------------------------- */
  function openContextMenu(inst: BuildingInstance, event: MouseEvent): void {
    hideBuildingTooltip()
    if (selectedIds.value.length === 0) selectedIds.value = [inst.id]
    else if (!selectedSet.value.has(inst.id)) selectedIds.value = [...selectedIds.value, inst.id]
    contextMenu.value = {
      instanceId: inst.id,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 236)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 420))
    }
  }

  function closeContextMenu(): void {
    contextMenu.value = null
  }

  function openContextInstance(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (inst) openPanel(inst)
  }

  function copyContextConfig(): void {
    const inst = contextMenuInstance.value
    if (!inst) return
    clipboard.value = { type: inst.type, slots: inst.slots.map(slot => ({ recipeId: slot.recipeId, powerMachine: slot.powerMachine })) }
    closeContextMenu()
    toast.success(`已复制 ${BUILDINGS[inst.type].name} 的槽位配置`)
  }

  function pasteContextConfig(): void {
    const target = contextMenuInstance.value
    const data = clipboard.value
    closeContextMenu()
    if (!target || !data || target.type !== data.type) return
    const applied = applyConfigToTargets(data, [target])
    if (applied > 0) toast.success('配置已粘贴')
    else toast.error('粘贴失败', { description: '没有可覆盖的兼容槽位' })
  }

  function pasteContextToSelection(): void {
    const data = clipboard.value
    const targets = contextSelectionTargets.value
    closeContextMenu()
    if (!data || targets.length === 0) return
    const applied = applyConfigToTargets(data, targets)
    if (applied > 0) toast.success(`已粘贴配置到 ${applied} / ${targets.length} 座同类型建筑`)
    else toast.error('批量粘贴失败', { description: '没有可覆盖的兼容槽位' })
  }

  function toggleContextEnabled(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    const result = store.batchSelection([inst.id], inst.enabled ? 'disable' : 'enable')
    if (!result.ok) toast.error('切换启用状态失败')
  }

  function upgradeContext(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    if (store.upgrade(inst.id).ok) toast.success(`已升级 ${BUILDINGS[inst.type].name}`)
    else toast.error('升级失败', { description: '材料不足或已满级' })
  }

  function clearContextSlots(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    if (store.batchSelection([inst.id], 'clearSlots').ok) toast.success('已清空槽位')
    else toast.error('清空槽位失败')
  }

  function selectContextType(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    selectedIds.value = buildings.value.filter(item => item.type === inst.type).map(item => item.id)
  }

  function focusContextInstance(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    const el = gridScroll.value
    if (!el) return
    const vw = el.clientWidth
    const vh = el.clientHeight
    const targetX = vw / 2 - (inst.x + 0.5) * cellSize.value
    const targetY = vh / 2 - (inst.y + 0.5) * cellSize.value
    applyOffset(targetX, targetY)
  }

  function demolishContext(): void {
    const inst = contextMenuInstance.value
    closeContextMenu()
    if (!inst) return
    selectedIds.value = [inst.id]
    requestDemolish()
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

  const autoSortGroupOrder = ['采掘', '冶炼', '制造', '电力', '科研', '军事', '物流', '特殊']

  function autoSort(): void {
    const list = [...buildings.value]
    if (list.length === 0) return
    const groupIndex = new Map(autoSortGroupOrder.map((name, index) => [name, index]))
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
      if (contextMenu.value) {
        closeContextMenu()
        return
      }
      if (dragState.value) {
        dragState.value = null
        dragCell.value = null
        return
      }
      if (cellContextMenu.value) {
        closeCellContextMenu()
        return
      }
      selectedIds.value = []
      selectedCells.value = []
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
      resetCanvas()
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
