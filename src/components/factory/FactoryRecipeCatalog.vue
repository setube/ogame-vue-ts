<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2">
      <div class="relative min-w-0 flex-1">
        <Search class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="search" placeholder="搜索配方 / 产物…" class="h-8 pl-8 text-xs" />
      </div>
      <span class="shrink-0 text-[10px] text-muted-foreground">{{ filtered.length }} 个</span>
    </div>

    <div class="flex flex-wrap gap-1">
      <button
        v-for="category in categoryTabs"
        :key="category.value"
        type="button"
        class="rounded-md px-2 py-1 text-[11px] transition-colors"
        :class="activeCategory === category.value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'"
        @click="activeCategory = category.value"
      >
        {{ category.label }}
      </button>
    </div>

    <div class="flex gap-1">
      <button
        v-for="filter in unlockFilters"
        :key="filter.value"
        type="button"
        class="rounded-md px-2 py-1 text-[11px]"
        :class="unlockFilter === filter.value ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted'"
        @click="unlockFilter = filter.value"
      >
        {{ filter.label }}
      </button>
    </div>

    <div v-if="showSourcePaths" class="rounded-lg border border-dashed bg-muted/20 p-2">
      <div class="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium">
        <FactoryIcon id="rustWreck" size="sm" />
        原料来源 · 第二路径
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <div v-for="source in salvageSources" :key="source.id" class="flex min-w-0 items-center gap-2 rounded-md border bg-card p-1.5">
          <FactoryIcon :id="source.id" size="lg" />
          <div class="min-w-0">
            <div class="truncate text-[11px] font-medium">{{ source.name }}</div>
            <div class="truncate text-[10px] text-muted-foreground">矿脉开采 / 残骸拆解 {{ source.weight }}%</div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="filtered.length" class="grid gap-1.5">
      <div
        v-for="recipe in filtered"
        :key="recipe.id"
        class="rounded-lg border p-2 transition-colors"
        :class="isUnlocked(recipe.id) ? 'bg-card' : 'border-dashed bg-muted/20 opacity-65'"
      >
        <div class="flex items-center gap-2">
          <FactoryIcon :id="mainOutput(recipe.id)" size="lg" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="truncate text-xs font-medium">{{ recipe.name }}</span>
              <Badge variant="outline" class="shrink-0 text-[9px]">{{ CATEGORY_LABEL[recipe.category] }}</Badge>
            </div>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
              <span>{{ recipe.time }}s</span>
              <span>{{ recipe.energy }} 电力</span>
              <span v-if="recipe.unlockedBy && !isUnlocked(recipe.id)" class="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <Lock class="h-3 w-3" />{{ TECH_MAP[recipe.unlockedBy]?.name ?? recipe.unlockedBy }}
              </span>
            </div>
          </div>
          <Lock v-if="!isUnlocked(recipe.id)" class="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </div>

        <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span v-for="(amount, id) in recipe.inputs" :key="id" class="flex items-center gap-0.5 text-[10px] text-muted-foreground">
            <FactoryIcon :id="String(id)" size="xs" />
            <span>{{ amount }}</span>
          </span>
          <ArrowRight class="h-3 w-3 shrink-0 text-muted-foreground" />
          <span v-for="(amount, id) in recipe.outputs" :key="id" class="flex items-center gap-0.5 text-[10px] font-medium text-foreground">
            <FactoryIcon :id="String(id)" size="xs" />
            <span>{{ amount }}</span>
          </span>
        </div>

        <div v-if="salvageInputs(recipe).length" class="mt-1.5 flex flex-wrap items-center gap-1 border-t pt-1.5 text-[10px] text-muted-foreground">
          <FactoryIcon id="rustWreck" size="xs" />
          <span class="font-medium text-foreground">第二路径</span>
          <span>残骸拆解 →</span>
          <span v-for="item in salvageInputs(recipe)" :key="item.id" class="flex items-center gap-0.5">
            <FactoryIcon :id="item.id" size="xs" />
            {{ item.name }} {{ item.weight }}%
          </span>
        </div>
      </div>
    </div>
    <div v-else-if="!showSourcePaths" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
      没有匹配的配方
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { ArrowRight, Lock, Search } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { RECIPES, RECIPE_MAP } from '@/config/factory/recipes'
  import { EQUIPMENT_ICON, SUIT_ICON } from '@/config/factory/equipment'
  import { PAYLOAD_ICON } from '@/config/factory/payloads'
  import { MATERIALS } from '@/config/factory/materials'
  import { TECH_MAP } from '@/config/factory/techs'
  import { isRecipeUnlocked } from '@/logic/factory/engine'
  import { useFactoryStore } from '@/stores/factoryStore'
  import type { MaterialId, RecipeCategory } from '@/types/factory'

  const store = useFactoryStore()
  const search = ref('')
  const activeCategory = ref<RecipeCategory | 'all'>('all')
  const unlockFilter = ref<'all' | 'unlocked' | 'locked'>('all')

  const CATEGORY_LABEL: Record<RecipeCategory, string> = {
    smelt: '冶炼',
    craft: '制造',
    chem: '化工',
    oil: '炼油',
    centrifuge: '离心',
    science: '科技包',
    military: '军事',
    salvage: '拆解',
    payload: '载荷',
    equipment: '装备'
  }

  const categoryTabs: Array<{ value: RecipeCategory | 'all'; label: string }> = [
    { value: 'all', label: '全部' },
    ...(Object.entries(CATEGORY_LABEL) as Array<[RecipeCategory, string]>).map(([value, label]) => ({ value, label }))
  ]
  const unlockFilters = [
    { value: 'all', label: '全部' },
    { value: 'unlocked', label: '已解锁' },
    { value: 'locked', label: '未解锁' }
  ] as const

  function isUnlocked(id: string): boolean {
    return isRecipeUnlocked(store.factory, id)
  }

  function mainOutput(id: string): string {
    const recipe = RECIPE_MAP[id]
    if (recipe?.icon) return recipe.icon
    if (recipe?.equipmentOutput) return EQUIPMENT_ICON[recipe.equipmentOutput] ?? 'placeholder'
    if (recipe?.payloadOutput) return PAYLOAD_ICON[recipe.payloadOutput] ?? 'placeholder'
    if (recipe?.suitOutput) return SUIT_ICON[recipe.suitOutput] ?? 'placeholder'
    if (recipe?.randomOutput?.pool.length) return recipe.randomOutput.pool[0]!
    return (Object.keys(recipe?.outputs ?? {})[0] as MaterialId | undefined) ?? 'ironPlate'
  }

  const salvageRecipe = RECIPE_MAP.salvageWreck
  const salvagePool = (salvageRecipe?.randomOutput?.pool ?? []) as MaterialId[]
  const salvageWeights = salvageRecipe?.randomOutput?.weights ?? []
  const salvageSources = computed(() =>
    salvagePool.map((id, index) => ({
      id,
      name: MATERIALS[id]?.name ?? id,
      weight: salvageWeights[index] ?? 0
    }))
  )
  const showSourcePaths = computed(() => {
    if (activeCategory.value !== 'all' && activeCategory.value !== 'salvage') return false
    const query = search.value.trim().toLowerCase()
    if (!query) return true
    return '残骸拆解'.includes(query) || query.includes('残骸') || query.includes('拆解') || salvageSources.value.some(source => source.name.toLowerCase().includes(query))
  })

  function salvageInputs(recipe: (typeof RECIPES)[number]) {
    return Object.keys(recipe.inputs)
      .filter(id => salvagePool.includes(id as MaterialId))
      .map(id => ({
        id,
        name: MATERIALS[id as MaterialId]?.name ?? id,
        weight: salvageWeights[salvagePool.indexOf(id as MaterialId)] ?? 0
      }))
  }

  const filtered = computed(() => {
    const query = search.value.trim().toLowerCase()
    return RECIPES.filter(recipe => {
      if (recipe.id === 'salvageWreck') return false
      if (activeCategory.value !== 'all' && recipe.category !== activeCategory.value) return false
      if (unlockFilter.value === 'unlocked' && !isUnlocked(recipe.id)) return false
      if (unlockFilter.value === 'locked' && isUnlocked(recipe.id)) return false
      if (!query) return true
      return recipe.name.toLowerCase().includes(query) || recipe.id.toLowerCase().includes(query)
    }).sort((a, b) => Number(isUnlocked(b.id)) - Number(isUnlocked(a.id)) || a.name.localeCompare(b.name))
  })
</script>
