<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare" class="cursor-pointer pb-2" @click="open = !open">
      <CardTitle class="flex items-center justify-between text-sm">
        <span class="flex items-center gap-1.5">
          <LayoutTemplate class="h-4 w-4 text-primary" />产线模板
        </span>
        <ChevronDown class="h-4 w-4 text-muted-foreground transition-transform" :class="open ? 'rotate-180' : ''" />
      </CardTitle>
      <CardDescription class="text-xs">保存当前母星全部生产槽位分配，最多 5 套；套用时按建筑类型逐实例填充。</CardDescription>
    </CardHeader>
    <CardContent v-if="open" class="space-y-3" :class="bare ? 'p-0' : ''">
      <div class="flex flex-wrap items-center gap-2">
        <Input v-model="name" :maxlength="20" placeholder="模板名称（可选）" class="h-8 max-w-xs flex-1" />
        <Button size="sm" variant="outline" :disabled="templates.length >= 5" @click="save">保存当前产线</Button>
      </div>

      <div v-if="templates.length === 0" class="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
        还没有模板
      </div>
      <div v-for="template in templates" :key="template.id" class="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
        <div class="min-w-0">
          <div class="truncate text-xs font-medium">{{ template.name }}</div>
          <div class="text-[10px] text-muted-foreground">
            {{ template.entries.length }} 座建筑 · {{ slotCount(template) }} 个槽位
          </div>
        </div>
        <div class="flex items-center gap-1">
          <Button size="sm" variant="outline" @click="apply(template.id)">套用</Button>
          <Button size="sm" variant="ghost" class="text-destructive hover:text-destructive" @click="remove(template.id)">
            删除
          </Button>
        </div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { ChevronDown, LayoutTemplate } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import { useFactoryStore } from '@/stores/factoryStore'
  import type { FactoryTemplate } from '@/types/factory'

  const store = useFactoryStore()
  const props = withDefaults(defineProps<{ defaultOpen?: boolean; bare?: boolean }>(), { defaultOpen: false, bare: false })
  const open = ref(props.bare || props.defaultOpen)
  const name = ref('')

  const templates = computed<FactoryTemplate[]>(() => store.factory.templates ?? [])

  function slotCount(template: FactoryTemplate): number {
    return template.entries.reduce((sum, entry) => sum + entry.recipes.length, 0)
  }

  function save(): void {
    const result = store.saveTemplate(name.value)
    if (result.ok) name.value = ''
  }

  function apply(id: string): void {
    store.applyTemplate(id)
  }

  function remove(id: string): void {
    store.deleteTemplate(id)
  }
</script>
