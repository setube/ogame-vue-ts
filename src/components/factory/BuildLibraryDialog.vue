<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[86vh] w-[min(760px,96vw)] max-w-none flex-col gap-0 overflow-hidden p-0">
      <DialogHeader class="border-b px-4 py-3">
        <DialogTitle class="flex flex-wrap items-center gap-2 text-base">
          <LayoutGrid class="h-4 w-4 text-primary" />建筑库
          <Badge variant="secondary" class="text-[10px]">{{ cells.length }} 个空格</Badge>
          <span class="text-[10px] font-normal text-muted-foreground">选择建筑后将直接建造；已有建筑会跳过</span>
        </DialogTitle>
        <DialogDescription class="sr-only">选择建筑分类与建筑图标进行建造</DialogDescription>
      </DialogHeader>

      <!-- 分类图标 -->
      <div class="flex gap-1.5 overflow-x-auto border-b px-3 py-2">
        <button
          v-for="group in groups"
          :key="group.name"
          type="button"
          class="flex w-14 shrink-0 flex-col items-center gap-1 rounded-lg border px-1 py-1.5 transition-colors"
          :class="activeGroup === group.name ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card hover:border-primary/40'"
          :title="group.name"
          @click="activeGroup = group.name"
        >
          <FactoryIcon :id="group.icon" size="md" />
          <span class="text-[9px] leading-none">{{ group.name }}</span>
        </button>
      </div>

      <!-- 建筑图标 -->
      <div class="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div class="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
          <button
            v-for="building in activeBuildings"
            :key="building.id"
            type="button"
            class="relative flex aspect-square items-center justify-center rounded-lg border bg-card transition-colors"
            :class="
              isLocked(building.id)
                ? 'cursor-not-allowed border-border/40 bg-muted/30 opacity-35 grayscale'
                : missingCost(building.id).length > 0 || full
                  ? 'cursor-not-allowed border-border/50 bg-muted/25 opacity-45 grayscale'
                  : 'border-border hover:border-primary hover:bg-primary/10'
            "
            :title="`${building.name} · ${building.description}`"
            :disabled="isLocked(building.id) || missingCost(building.id).length > 0 || full"
            @mouseenter="hovered = building.id"
            @focus="hovered = building.id"
            @click="choose(building.id)"
          >
            <FactoryIcon :id="building.id" size="lg" />
            <Lock v-if="isLocked(building.id)" class="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-muted-foreground" />
            <span v-else-if="missingCost(building.id).length > 0" class="absolute right-0.5 top-0.5 rounded bg-amber-500/15 px-0.5 text-[8px] text-amber-600">缺料</span>
          </button>
        </div>
        <div v-if="activeBuildings.length === 0" class="py-8 text-center text-xs text-muted-foreground">该分类暂无建筑</div>
      </div>

      <!-- 悬停预览 -->
      <div class="border-t px-3 py-2">
        <div v-if="hoveredDef" class="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span class="flex items-center gap-1.5 font-medium"><FactoryIcon :id="hoveredDef.id" size="sm" />{{ hoveredDef.name }}</span>
          <span class="text-muted-foreground">{{ hoveredDef.description }}</span>
          <span class="flex flex-wrap items-center gap-1">
            <MaterialToken v-for="(amount, id) in hoveredDef.baseCost" :key="id" :id="id as MaterialId" :amount="amount" size="xs" />
          </span>
          <span v-if="isLocked(hoveredDef.id)" class="text-muted-foreground">需「{{ techName(hoveredDef.unlockedBy) }}」</span>
          <span v-else-if="missingCost(hoveredDef.id).length" class="text-amber-600 dark:text-amber-400">缺料：{{ missingCost(hoveredDef.id).join('、') }}</span>
          <span v-else class="text-emerald-600 dark:text-emerald-400">可建 {{ affordableCount(hoveredDef.id) }} 座</span>
        </div>
        <div v-else class="min-h-10 text-[11px] text-muted-foreground">悬停建筑查看名称、成本与解锁条件；点击图标直接建造。</div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { LayoutGrid, Lock } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS, BUILDING_GROUP, MAX_INSTANCES, TECH_MAP } from '@/config/factory'
  import { MATERIALS } from '@/config/factory/materials'
  import type { BuildingId, MaterialId } from '@/types/factory'

  const store = useFactoryStore()
  const open = defineModel<boolean>('open', { default: false })
  const props = defineProps<{ cells: Array<{ x: number; y: number }> }>()
  const emit = defineEmits<{ build: [type: BuildingId] }>()

  const groupOrder = ['采掘', '冶炼', '制造', '电力', '科研', '军事', '物流', '特殊']
  const activeGroup = ref('采掘')
  const hovered = ref<BuildingId | null>(null)

  const groups = computed(() =>
    groupOrder
      .map(name => {
        const items = Object.values(BUILDINGS).filter(building => (BUILDING_GROUP[building.id] ?? '特殊') === name)
        return { name, items, icon: items[0]?.id ?? 'assembler' }
      })
      .filter(group => group.items.length > 0)
  )
  const activeBuildings = computed(() => groups.value.find(group => group.name === activeGroup.value)?.items ?? [])
  const hoveredDef = computed(() => (hovered.value ? BUILDINGS[hovered.value] : null))
  const full = computed(() => store.factory.buildings.length >= MAX_INSTANCES)

  watch(open, value => {
    if (!value) return
    hovered.value = null
    if (!groups.value.some(group => group.name === activeGroup.value)) activeGroup.value = groups.value[0]?.name ?? '采掘'
  })

  function isLocked(type: BuildingId): boolean {
    const def = BUILDINGS[type]
    return !def.defaultUnlocked && (!def.unlockedBy || !store.factory.techs.includes(def.unlockedBy))
  }

  function techName(id?: string): string {
    if (!id) return '未解锁'
    return TECH_MAP[id as keyof typeof TECH_MAP]?.name ?? '未解锁'
  }

  function missingCost(type: BuildingId): string[] {
    const def = BUILDINGS[type]
    return Object.entries(def.baseCost)
      .filter(([id, amount]) => (store.factory.stock[id as MaterialId] ?? 0) < (amount ?? 0))
      .map(([id]) => MATERIALS[id as MaterialId]?.name ?? id)
  }

  function affordableCount(type: BuildingId): number {
    const def = BUILDINGS[type]
    const ratios = Object.entries(def.baseCost).map(([id, amount]) => Math.floor((store.factory.stock[id as MaterialId] ?? 0) / Math.max(1, amount ?? 1)))
    const byMaterial = ratios.length ? Math.min(...ratios) : 0
    return Math.max(0, Math.min(props.cells.length, byMaterial))
  }

  function choose(type: BuildingId): void {
    if (isLocked(type) || missingCost(type).length > 0 || full.value) return
    emit('build', type)
  }
</script>
