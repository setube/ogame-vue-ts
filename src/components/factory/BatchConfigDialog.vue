<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <Settings2 class="h-4 w-4 text-primary" />批量配置
          <Badge variant="secondary" class="text-[10px]">{{ buildings.length }} 座已选</Badge>
        </DialogTitle>
        <DialogDescription class="text-[11px]">
          对选中建筑批量设置配方、矿种、模块，或把第一座建筑的槽位配置复制到同类型建筑。
        </DialogDescription>
      </DialogHeader>

      <div class="max-h-[65vh] space-y-3 overflow-y-auto py-1">
        <!-- 配方 -->
        <section class="rounded-lg border p-2.5">
          <div class="mb-1.5 flex items-center justify-between">
            <span class="text-xs font-medium">批量配方</span>
            <span class="text-[10px] text-muted-foreground">{{ compatibleRecipes.length }} 种可用</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <select v-model="recipeId" class="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs" :disabled="compatibleRecipes.length === 0">
              <option value="">{{ compatibleRecipes.length ? '选择配方…' : '选中建筑没有可用配方' }}</option>
              <option v-for="recipe in compatibleRecipes" :key="recipe.id" :value="recipe.id">{{ recipe.name }} · {{ recipe.category }}</option>
            </select>
            <select v-model="slotMode" class="h-8 rounded-md border bg-background px-2 text-[11px]">
              <option value="all">全部槽位</option>
              <option value="empty">只填空槽</option>
            </select>
            <Button size="sm" class="h-8 text-[11px]" :disabled="!recipeId" @click="applyRecipe">应用</Button>
          </div>
          <p class="mt-1 text-[10px] text-muted-foreground">只对配方类别兼容且已解锁的槽位生效，不消耗材料。</p>
        </section>

        <!-- 矿种 -->
        <section v-if="oreOptions.length > 0" class="rounded-lg border p-2.5">
          <div class="mb-1.5 text-xs font-medium">批量矿种</div>
          <div class="flex flex-wrap items-center gap-1.5">
            <select v-model="ore" class="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs">
              <option value="">选择矿种/流体…</option>
              <option v-for="item in oreOptions" :key="item" :value="item">{{ MATERIALS[item].name }}</option>
            </select>
            <Button size="sm" class="h-8 text-[11px]" :disabled="!ore" @click="applyOre">应用到采掘槽</Button>
          </div>
        </section>

        <!-- 模块 -->
        <section class="rounded-lg border p-2.5">
          <div class="mb-1.5 flex items-center justify-between">
            <span class="text-xs font-medium">批量模块</span>
            <span class="text-[10px] text-muted-foreground">会消耗仓库模块</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <select v-model="moduleType" class="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs">
              <option value="speed">速度模块</option>
              <option value="productivity">产能模块</option>
              <option value="efficiency">节能模块</option>
            </select>
            <Input v-model.number="moduleCount" type="number" min="0" max="8" class="h-8 w-16 text-xs" />
            <Button size="sm" class="h-8 text-[11px]" @click="applyModule">应用</Button>
          </div>
        </section>

        <!-- 复制与升级 -->
        <section class="grid gap-2 rounded-lg border p-2.5 sm:grid-cols-2">
          <div>
            <div class="text-xs font-medium">复制首个配置</div>
            <div class="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <FactoryIcon v-if="source" :id="source.type" size="sm" />
              <span class="truncate">{{ source ? BUILDINGS[source.type].name : '未选择' }} → 同类型 {{ sameTypeCount }} 座</span>
            </div>
            <Button size="sm" variant="outline" class="mt-1.5 h-7 text-[10px]" :disabled="sameTypeCount === 0" @click="emit('copy')">
              <Copy class="h-3 w-3" />复制配置
            </Button>
          </div>
          <div>
            <div class="text-xs font-medium">批量升级</div>
            <div class="mt-1 text-[10px] text-muted-foreground">逐座升级选中建筑，材料不足时停止。</div>
            <Button size="sm" variant="outline" class="mt-1.5 h-7 text-[10px]" @click="emit('upgrade')">
              <ArrowUpCircle class="h-3 w-3" />批量升级
            </Button>
          </div>
        </section>
      </div>

      <DialogFooter>
        <DialogClose as-child>
          <Button variant="outline" size="sm">关闭</Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { ArrowUpCircle, Copy, Settings2 } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { MATERIALS, MINEABLE } from '@/config/factory/materials'
  import { RECIPES } from '@/config/factory/recipes'
  import { isOreAllowedForBuilding, isRecipeUnlocked } from '@/logic/factory/engine'
  import type { BuildingInstance, MaterialId, ModuleType } from '@/types/factory'

  const store = useFactoryStore()
  const open = defineModel<boolean>('open', { default: false })
  const props = defineProps<{ buildings: BuildingInstance[] }>()
  const emit = defineEmits<{
    recipe: [recipeId: string, slotMode: 'all' | 'empty']
    ore: [ore: MaterialId]
    module: [type: ModuleType, count: number]
    copy: []
    upgrade: []
  }>()

  const recipeId = ref('')
  const slotMode = ref<'all' | 'empty'>('all')
  const ore = ref('')
  const moduleType = ref<ModuleType>('speed')
  const moduleCount = ref(1)

  watch(open, value => {
    if (!value) return
    recipeId.value = ''
    ore.value = ''
  })

  const source = computed(() => props.buildings[0] ?? null)
  const sameTypeCount = computed(() => {
    if (!source.value) return 0
    return props.buildings.filter(inst => inst.id !== source.value!.id && inst.type === source.value!.type).length
  })

  const selectedCategories = computed(() => {
    const categories = new Set<string>()
    for (const inst of props.buildings) {
      for (const category of BUILDINGS[inst.type].categories) categories.add(category)
    }
    return categories
  })

  const compatibleRecipes = computed(() =>
    RECIPES.filter(recipe => selectedCategories.value.has(recipe.category) && isRecipeUnlocked(store.factory, recipe.id)).sort((a, b) => a.name.localeCompare(b.name))
  )

  const oreOptions = computed(() => {
    const options = new Set<MaterialId>()
    for (const inst of props.buildings) {
      if (inst.type === 'mine') for (const id of MINEABLE) if (isOreAllowedForBuilding(store.factory, inst.type, id)) options.add(id)
      if (inst.type === 'waterPump') options.add('water')
      if (inst.type === 'oilWell') options.add('crudeOil')
      if (inst.type === 'ventValve') {
        for (const id of Object.keys(MATERIALS) as MaterialId[]) {
          if (MATERIALS[id].fluid && isOreAllowedForBuilding(store.factory, inst.type, id)) options.add(id)
        }
      }
    }
    return [...options]
  })

  function applyRecipe(): void {
    if (!recipeId.value) return
    emit('recipe', recipeId.value, slotMode.value)
  }

  function applyOre(): void {
    if (!ore.value) return
    emit('ore', ore.value as MaterialId)
  }

  function applyModule(): void {
    emit('module', moduleType.value, Math.max(0, Math.min(8, Math.floor(moduleCount.value || 0))))
  }
</script>
