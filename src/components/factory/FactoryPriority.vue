<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare" class="cursor-pointer pb-2" @click="open = !open">
      <CardTitle class="flex items-center justify-between text-sm">
        <span class="flex items-center gap-1.5">
          <ListOrdered class="h-4 w-4 text-primary" />配给优先级
        </span>
        <ChevronDown class="h-4 w-4 text-muted-foreground transition-transform" :class="open ? 'rotate-180' : ''" />
      </CardTitle>
      <CardDescription class="text-xs">
        同一种材料被多个配方争用时，按这里从上到下依次满足；越靠前越优先。
      </CardDescription>
    </CardHeader>
    <CardContent v-if="open" class="space-y-3" :class="bare ? 'p-0' : ''">
      <div v-if="materials.length === 0" class="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
        还没有被多个配方共用的材料
      </div>
      <div v-for="material in materials" :key="material.id" class="rounded-md border p-2">
        <div class="mb-1.5 flex items-center justify-between">
          <span class="flex items-center gap-1.5 text-xs font-medium">
            <MaterialToken :id="material.id" :amount="0" size="xs" />{{ MATERIALS[material.id].name }}
          </span>
          <span class="text-[10px] text-muted-foreground">{{ material.recipes.length }} 个配方</span>
        </div>
        <div class="space-y-1">
          <div
            v-for="(recipe, index) in material.recipes"
            :key="recipe.id"
            class="flex items-center gap-2 rounded bg-muted/40 px-2 py-1 text-xs"
          >
            <span class="w-4 shrink-0 text-center tabular-nums text-muted-foreground">{{ index + 1 }}</span>
            <span class="min-w-0 flex-1 truncate">{{ recipe.name }}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="index === 0"
              @click="move(material.id, index, -1)"
            >
              <ChevronUp class="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="index === material.recipes.length - 1"
              @click="move(material.id, index, 1)"
            >
              <ChevronDown class="h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { ChevronDown, ChevronUp, ListOrdered } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { RECIPES } from '@/config/factory/recipes'
  import type { MaterialId } from '@/types/factory'

  const store = useFactoryStore()
  const props = withDefaults(defineProps<{ defaultOpen?: boolean; bare?: boolean }>(), { defaultOpen: false, bare: false })
  const open = ref(props.bare || props.defaultOpen)

  interface PriorityMaterial {
    id: MaterialId
    recipes: Array<{ id: string; name: string }>
  }

  const materials = computed<PriorityMaterial[]>(() => {
    const consumers = new Map<MaterialId, Array<{ id: string; name: string }>>()
    for (const recipe of RECIPES) {
      for (const [material, amount] of Object.entries(recipe.inputs)) {
        if ((amount as number) <= 0) continue
        const id = material as MaterialId
        const list = consumers.get(id) ?? []
        list.push({ id: recipe.id, name: recipe.name })
        consumers.set(id, list)
      }
    }

    return [...consumers.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([id, list]) => {
        const saved = store.factory.priority[id] ?? []
        const ordered = [
          ...saved.map(recipeId => list.find(item => item.id === recipeId)).filter(Boolean),
          ...list.filter(item => !saved.includes(item.id))
        ] as Array<{ id: string; name: string }>
        return { id, recipes: ordered }
      })
  })

  function move(material: MaterialId, index: number, offset: number): void {
    const current = materials.value.find(item => item.id === material)
    if (!current) return
    const next = [...current.recipes]
    const target = index + offset
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    store.setPriority(
      material,
      next.map(item => item.id)
    )
  }
</script>
