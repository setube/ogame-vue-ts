<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <ScrollableDialogContent v-if="instance" container-class="sm:max-w-3xl max-h-[88vh]">
      <template #header>
        <DialogHeader>
          <DialogTitle class="flex flex-wrap items-center gap-2">
            <FactoryIcon :id="instance.type" size="md" class="text-foreground" />
            {{ def.name }}
            <Badge variant="secondary">Lv {{ instance.level }}</Badge>
            <Badge v-if="def.canElectrify" variant="outline">{{ instance.coalMode ? '燃煤' : '电驱' }}</Badge>
            <Badge v-else-if="def.coalPerSlot" variant="outline" class="gap-1 opacity-60"><Lock class="h-3 w-3" />仅燃煤</Badge>
          </DialogTitle>
          <DialogDescription>{{ def.description }}</DialogDescription>
        </DialogHeader>
      </template>

      <!-- 状态与操作 -->
      <div class="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" @click="store.toggleBuilding(instance.id)">
          {{ instance.enabled ? '停用' : '启用' }}
        </Button>
        <Button v-if="def.canElectrify" variant="outline" size="sm" @click="store.toggleCoalMode(instance.id)">
          切换为{{ instance.coalMode ? '电驱' : '燃煤' }}
        </Button>
        <Button v-else-if="def.coalPerSlot" variant="outline" size="sm" disabled class="gap-1 opacity-50">
          <Lock class="h-3.5 w-3.5" />仅燃煤
        </Button>
        <Button variant="outline" size="sm" :disabled="instance.level >= MAX_LEVEL" @click="onUpgrade">
          升级至 Lv{{ Math.min(instance.level + 1, MAX_LEVEL) }}
          <span class="ml-1 text-xs text-muted-foreground">{{ costText(upgradeCost(def.id, instance.level + 1)) }}</span>
        </Button>
        <Button variant="ghost" size="sm" class="text-destructive hover:text-destructive" @click="onDemolish">拆除</Button>
      </div>

      <!-- 采掘建筑：图标选择产出 -->
      <div v-if="isMiner" class="space-y-3">
        <div class="flex items-center justify-between">
          <div class="text-sm font-medium">{{ def.id === 'waterPump' ? '产出选择' : '矿种分配' }}</div>
          <div class="text-xs text-muted-foreground">{{ usedSlots }} / {{ instance.slots.length }} 槽</div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div v-for="(slot, index) in instance.slots" :key="index" class="rounded-lg border bg-muted/20 p-2">
            <div class="mb-1 flex items-center justify-between">
              <span class="text-[11px] text-muted-foreground">槽 {{ index + 1 }}</span>
              <Badge variant="outline" class="text-[10px]">{{ STATUS_LABEL[slot.status] }}</Badge>
            </div>

            <Popover>
              <PopoverTrigger as-child>
                <Button variant="outline" class="h-16 w-full flex-col gap-1 px-1">
                  <FactoryIcon v-if="slot.recipeId" :id="slot.recipeId" size="lg" />
                  <span class="max-w-full truncate text-[11px]">
                    {{ slot.recipeId ? MATERIALS[slot.recipeId as MaterialId].name : '选择产出' }}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-72 p-2" side="bottom" align="start">
                <div class="mb-2 text-[11px] text-muted-foreground">选择本槽产出</div>
                <div class="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto">
                  <button
                    v-for="ore in oreOptions"
                    :key="ore"
                    type="button"
                    class="flex items-center gap-2 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70 disabled:cursor-not-allowed disabled:opacity-40"
                    :class="slot.recipeId === ore ? 'border-primary/50 bg-primary/10' : ''"
                    :disabled="isOreLocked(ore)"
                    @click="onOre(index, ore)"
                  >
                    <FactoryIcon :id="ore" size="md" />
                    <span class="min-w-0 flex-1 truncate text-[11px]">{{ MATERIALS[ore].name }}</span>
                    <Lock v-if="isOreLocked(ore)" class="h-3 w-3 shrink-0" />
                  </button>
                </div>
                <Button variant="ghost" size="sm" class="mt-2 w-full text-xs" @click="onOre(index, 'none')">清空此槽</Button>
              </PopoverContent>
            </Popover>

            <Progress :model-value="progressOf(slot)" class="mt-2 h-1.5" />
            <div class="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>产出进度</span>
              <span class="tabular-nums">{{ progressOf(slot).toFixed(0) }}%</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 生产建筑：每个槽用图标选择配方 -->
      <div v-else-if="def.categories.length" class="space-y-3">
        <div class="flex items-center justify-between">
          <div class="text-sm font-medium">生产槽位</div>
          <div class="text-xs text-muted-foreground">{{ usedSlots }} / {{ instance.slots.length }} 槽</div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div v-for="(slot, index) in instance.slots" :key="index" class="rounded-lg border bg-muted/20 p-2">
            <div class="mb-1 flex items-center justify-between">
              <span class="text-[11px] text-muted-foreground">槽 {{ index + 1 }}</span>
              <Badge variant="outline" class="text-[10px]">{{ STATUS_LABEL[slot.status] }}</Badge>
            </div>

            <Popover>
              <PopoverTrigger as-child>
                <Button variant="outline" class="h-20 w-full flex-col gap-1 px-1">
                  <FactoryIcon v-if="slot.recipeId" :id="outputOf(slot.recipeId)" size="lg" />
                  <span class="max-w-full truncate text-[11px]">
                    {{ slot.recipeId ? recipeName(slot.recipeId) : '选择配方' }}
                  </span>
                  <span v-if="slot.recipeId" class="max-w-full truncate text-[10px] text-muted-foreground">
                    产出 {{ MATERIALS[outputOf(slot.recipeId)].name }}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-80 p-2" side="bottom" align="start">
                <div class="mb-2 text-[11px] text-muted-foreground">选择本槽配方</div>
                <div class="grid max-h-72 grid-cols-2 gap-1 overflow-y-auto">
                  <button
                    v-for="recipe in recipeOptions"
                    :key="recipe.id"
                    type="button"
                    class="flex items-center gap-2 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70"
                    :class="slot.recipeId === recipe.id ? 'border-primary/50 bg-primary/10' : ''"
                    @click="onRecipe(index, recipe.id)"
                  >
                    <FactoryIcon :id="outputOf(recipe.id)" size="md" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[11px]">{{ recipe.name }}</span>
                      <span class="block truncate text-[10px] text-muted-foreground">{{ CATEGORY_LABEL[recipe.category] }}</span>
                    </span>
                  </button>
                </div>
                <Button variant="ghost" size="sm" class="mt-2 w-full text-xs" @click="onRecipe(index, null)">清空此槽</Button>
              </PopoverContent>
            </Popover>

            <Progress :model-value="progressOf(slot)" class="mt-2 h-1.5" />
            <div class="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>产出进度</span>
              <span class="tabular-nums">{{ progressOf(slot).toFixed(0) }}%</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 模块 -->
      <div v-if="def.moduleSlots" class="mt-4 space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-sm font-medium">模块</div>
          <div class="text-xs text-muted-foreground">{{ instance.modules.length }} / {{ moduleCapacity }}</div>
        </div>
        <div class="grid gap-2 sm:grid-cols-3">
          <div v-for="m in MODULE_META" :key="m.type" class="rounded-md border p-2">
            <div class="mb-1 flex items-center justify-between text-xs">
              <span class="font-medium">{{ m.name }}</span>
              <span class="text-muted-foreground">{{ m.effect }}</span>
            </div>
            <div class="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" @click="onModule(m.type, countOf(m.type) - 1)">
                <Minus class="h-3 w-3" />
              </Button>
              <span class="w-6 text-center text-sm tabular-nums">{{ countOf(m.type) }}</span>
              <Button variant="outline" size="icon-sm" @click="onModule(m.type, countOf(m.type) + 1)">
                <Plus class="h-3 w-3" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </ScrollableDialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { Lock, Minus, Plus } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogDescription, DialogHeader, DialogTitle, ScrollableDialogContent } from '@/components/ui/dialog'
  import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
  import { Progress } from '@/components/ui/progress'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { MATERIALS, MINEABLE } from '@/config/factory/materials'
  import { RECIPES, RECIPE_MAP } from '@/config/factory/recipes'
  import { MAX_LEVEL } from '@/config/factory/balance'
  import { isRecipeUnlocked, upgradeCost } from '@/logic/factory/engine'
  import type { BuildingId, MaterialId, ModuleType, RecipeCategory, Slot, SlotStatus } from '@/types/factory'

  const props = defineProps<{ open: boolean; instanceId: string | null }>()
  const emit = defineEmits<{ 'update:open': [boolean] }>()

  const store = useFactoryStore()

  const instance = computed(() => store.factory.buildings.find(b => b.id === props.instanceId) ?? null)
  const def = computed(() => BUILDINGS[(instance.value?.type ?? 'mine') as BuildingId])
  const isMiner = computed(() => Boolean(def.value.yieldPerSlot))
  const hasNuclear = computed(() => store.factory.techs.includes('nuclear'))
  const oreOptions = computed<MaterialId[]>(() => {
    if (def.value.id === 'waterPump') return ['water']
    if (def.value.id === 'oilWell') return ['crudeOil']
    return MINEABLE
  })

  function isOreLocked(ore: MaterialId): boolean {
    return ore === 'uraniumOre' && !hasNuclear.value
  }

  const STATUS_LABEL: Record<SlotStatus, string> = {
    running: '运行',
    starved: '断料',
    blocked: '堵塞',
    undervolt: '欠压',
    throttled: '限流',
    idle: '空闲'
  }

  const CATEGORY_LABEL: Record<RecipeCategory, string> = {
    smelt: '冶炼',
    craft: '制造',
    chem: '化工',
    oil: '炼油',
    science: '科技包',
    military: '军事',
    salvage: '拆解',
    payload: '载荷',
    equipment: '装备'
  }

  const MODULE_META: { type: ModuleType; name: string; effect: string }[] = [
    { type: 'speed', name: '速度模块', effect: '速度 +20%' },
    { type: 'productivity', name: '产能模块', effect: '产出 +10%' },
    { type: 'efficiency', name: '效率模块', effect: '能耗 −30%' }
  ]

  const moduleCapacity = computed(() => Math.floor((instance.value?.level ?? 1) / 4) + (store.factory.techs.includes('robotLogistics') ? 1 : 0))
  const usedSlots = computed(() => instance.value?.slots.filter(s => s.recipeId).length ?? 0)

  const recipeOptions = computed(() =>
    RECIPES.filter(recipe => def.value.categories.includes(recipe.category) && isRecipeUnlocked(store.factory, recipe.id)).sort((a, b) =>
      a.name.localeCompare(b.name)
    )
  )

  function recipeName(recipeId: string): string {
    return RECIPE_MAP[recipeId]?.name ?? recipeId
  }

  function outputOf(recipeId: string): MaterialId {
    const outputs = RECIPE_MAP[recipeId]?.outputs
    return (Object.keys(outputs ?? {})[0] as MaterialId | undefined) ?? 'ironPlate'
  }

  function progressOf(slot: Slot): number {
    return Math.min(100, Math.max(0, (slot.progress ?? 0) * 100))
  }

  function onOre(index: number, ore: string) {
    if (!instance.value) return
    store.assignOre(instance.value.id, index, ore === 'none' ? null : (ore as MaterialId))
  }

  function onRecipe(index: number, recipeId: string | null) {
    if (!instance.value) return
    store.setSlot(instance.value.id, index, recipeId)
  }

  function onUpgrade() {
    if (instance.value) store.upgrade(instance.value.id)
  }

  function onDemolish() {
    if (!instance.value) return
    store.demolish(instance.value.id)
    emit('update:open', false)
  }

  function countOf(type: ModuleType) {
    return instance.value?.modules.filter(m => m === type).length ?? 0
  }

  function onModule(type: ModuleType, count: number) {
    if (instance.value) store.setModule(instance.value.id, type, count)
  }

  function costText(cost: Partial<Record<MaterialId, number>>): string {
    return Object.entries(cost)
      .map(([id, n]) => `${MATERIALS[id as MaterialId].name}${n}`)
      .join(' ')
  }
</script>
