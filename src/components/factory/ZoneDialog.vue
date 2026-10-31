<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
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
  import { Map } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
  import { Input } from '@/components/ui/input'
  import { DEFAULT_ZONE_COLOR, ZONE_COLORS } from '@/config/factory/zoneColors'
  import type { FactoryZone } from '@/types/factory'

  const open = defineModel<boolean>('open', { default: false })
  const props = defineProps<{ cells: string[]; zones: FactoryZone[] }>()
  const emit = defineEmits<{ create: [payload: { name: string; color: string; mergeInto?: string }] }>()

  const name = ref('')
  const color = ref(DEFAULT_ZONE_COLOR)
  const mergeInto = ref('')

  watch(open, value => {
    if (!value) return
    name.value = `区域 ${props.zones.length + 1}`
    color.value = ZONE_COLORS[props.zones.length % ZONE_COLORS.length]?.color ?? DEFAULT_ZONE_COLOR
    mergeInto.value = ''
  })

  const canSubmit = computed(() => Boolean(mergeInto.value || name.value.trim()))

  function submit(): void {
    if (!canSubmit.value) return
    emit('create', {
      name: name.value.trim(),
      color: color.value,
      mergeInto: mergeInto.value || undefined
    })
    open.value = false
  }
</script>
