<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[88vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <Map class="h-4 w-4 text-primary" />{{ mergeInto ? '合并到区域' : '新建区域' }}
          <Badge variant="secondary" class="text-[10px]">{{ cells.length }} 格</Badge>
        </DialogTitle>
        <DialogDescription class="text-[11px]">
          支持异形区域；一个格子只归属一个区域，选择合并时会扩充已有区域。
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-[11px] text-muted-foreground">区域名称</label>
          <Input v-model="name" maxlength="24" placeholder="例如：采掘区、冶炼区、制作区" class="h-8 text-xs" :disabled="Boolean(mergeInto)" />
        </div>

        <div v-if="!mergeInto">
          <div class="mb-1 text-[11px] text-muted-foreground">区域颜色</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="item in ZONE_COLORS"
              :key="item.id"
              type="button"
              class="h-7 w-7 rounded-md border-2 transition-transform hover:scale-105"
              :class="color === item.color ? 'border-foreground' : 'border-transparent'"
              :style="{ backgroundColor: item.color }"
              :title="item.name"
              @click="color = item.color"
            />
          </div>
        </div>

        <div v-if="!mergeInto" class="space-y-2">
          <div class="flex items-center gap-2">
            <span class="text-[11px] text-muted-foreground">名称形式</span>
            <button type="button" class="rounded-md border px-2 py-1 text-[10px]" :class="!useIcon ? 'border-primary bg-primary/10 text-primary' : 'border-border'" @click="useIcon = false">文字</button>
            <button type="button" class="rounded-md border px-2 py-1 text-[10px]" :class="useIcon ? 'border-primary bg-primary/10 text-primary' : 'border-border'" @click="enableIconMode">游戏图标</button>
            <span v-if="useIcon" class="ml-auto text-[10px] text-muted-foreground">图标为文字 4 倍大小</span>
          </div>
          <div v-if="useIcon" class="space-y-1.5">
            <div class="relative">
              <Search class="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
              <Input v-model="iconSearch" placeholder="搜索材料或建筑图标…" class="h-7 pl-7 text-[11px]" />
            </div>
            <div class="grid max-h-36 grid-cols-8 gap-1 overflow-y-auto rounded-md border p-1">
              <button
                v-for="item in filteredIcons"
                :key="item.id"
                type="button"
                class="flex aspect-square items-center justify-center rounded border transition-colors"
                :class="icon === item.id ? 'border-primary bg-primary/10' : 'border-transparent hover:border-primary/40 hover:bg-accent'"
                :title="`${item.label} · ${item.kind}`"
                @click="icon = item.id"
              >
                <FactoryIcon :id="item.id" size="md" />
              </button>
            </div>
            <div v-if="selectedIconLabel" class="flex items-center gap-2 text-[10px] text-muted-foreground">
              <FactoryIcon :id="icon" size="2xl" class="rounded border bg-background p-0.5" />
              <span>{{ selectedIconLabel }} 将作为区域中心图标</span>
            </div>
          </div>
        </div>

        <div>
          <label class="mb-1 block text-[11px] text-muted-foreground">合并到已有区域</label>
          <select v-model="mergeInto" class="h-8 w-full rounded-md border bg-background px-2 text-xs">
            <option value="">不合并，创建新区域</option>
            <option v-for="zone in zones" :key="zone.id" :value="zone.id">{{ zone.name }}（{{ zone.cells.length }} 格）</option>
          </select>
          <p v-if="mergeInto" class="mt-1 text-[10px] text-amber-600 dark:text-amber-400">合并后沿用目标区域的名称与颜色。</p>
        </div>
      </div>

      <DialogFooter>
        <DialogClose as-child>
          <Button variant="outline" size="sm">取消</Button>
        </DialogClose>
        <Button size="sm" :disabled="!canSubmit" @click="submit">确定</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { Map, Search } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
  import { Input } from '@/components/ui/input'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { DEFAULT_ZONE_COLOR, ZONE_COLORS } from '@/config/factory/zoneColors'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { MATERIALS } from '@/config/factory/materials'
  import type { FactoryZone } from '@/types/factory'

  const open = defineModel<boolean>('open', { default: false })
  const props = defineProps<{ cells: string[]; zones: FactoryZone[] }>()
  const emit = defineEmits<{ create: [payload: { name: string; color: string; icon?: string; mergeInto?: string }] }>()

  const name = ref('')
  const color = ref(DEFAULT_ZONE_COLOR)
  const mergeInto = ref('')
  const useIcon = ref(false)
  const icon = ref('')
  const iconSearch = ref('')

  watch(open, value => {
    if (!value) return
    name.value = `区域 ${props.zones.length + 1}`
    color.value = ZONE_COLORS[props.zones.length % ZONE_COLORS.length]?.color ?? DEFAULT_ZONE_COLOR
    mergeInto.value = ''
    useIcon.value = false
    icon.value = ''
    iconSearch.value = ''
  })

  const iconOptions = computed(() => [
    ...Object.values(MATERIALS).map(material => ({ id: material.id, label: material.name, kind: '材料' })),
    ...Object.values(BUILDINGS).map(building => ({ id: building.id, label: building.name, kind: '建筑' }))
  ])
  const filteredIcons = computed(() => {
    const query = iconSearch.value.trim().toLowerCase()
    if (!query) return iconOptions.value
    return iconOptions.value.filter(item => item.label.toLowerCase().includes(query) || item.id.toLowerCase().includes(query))
  })
  const selectedIconLabel = computed(() => iconOptions.value.find(item => item.id === icon.value)?.label ?? '')

  const canSubmit = computed(() => Boolean(mergeInto.value || name.value.trim() || (useIcon.value && icon.value)))


  function enableIconMode(): void {
    useIcon.value = true
    if (!icon.value) icon.value = MATERIALS.ironPlate?.id ?? Object.keys(MATERIALS)[0] ?? ''
  }

  function submit(): void {
    if (!canSubmit.value) return
    emit('create', {
      name: name.value.trim() || selectedIconLabel.value || '图标区域',
      color: color.value,
      icon: useIcon.value && icon.value ? icon.value : undefined,
      mergeInto: mergeInto.value || undefined
    })
    open.value = false
  }
</script>
