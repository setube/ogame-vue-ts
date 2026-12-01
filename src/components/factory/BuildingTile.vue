<template>
  <button
    type="button"
    tabindex="-1"
    class="absolute z-10 flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border text-[9px] leading-none transition-colors [&_img]:max-h-full [&_img]:max-w-full"
    :class="tileClass"
    :style="tileStyle"
    :aria-label="label"
    :data-instance-id="building.id"
  >
    <FactoryIcon :id="building.type" :size="iconSize" />
    <span v-if="cellSize >= 26" class="tabular-nums opacity-80">Lv{{ building.level }}</span>
  </button>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { BUILDINGS } from '@/config/factory/buildings'
  import type { BuildingInstance } from '@/types/factory'

  const props = withDefaults(
    defineProps<{
      building: BuildingInstance
      cellSize: number
      selected?: boolean
      dragTarget?: boolean
    }>(),
    { selected: false, dragTarget: false }
  )

  const iconSize = computed(() => (props.cellSize >= 26 ? 'md' : props.cellSize >= 16 ? 'sm' : 'xs'))

  const tileStyle = computed(() => {
    const gap = 1
    return {
      left: `${props.building.x * props.cellSize + gap}px`,
      top: `${props.building.y * props.cellSize + gap}px`,
      width: `${props.cellSize - gap * 2}px`,
      height: `${props.cellSize - gap * 2}px`,
      contain: 'layout style'
    }
  })

  const tileClass = computed(() => [
    props.building.enabled
      ? 'border-border bg-card text-foreground hover:bg-accent/50'
      : 'border-border/60 bg-muted/50 text-muted-foreground opacity-60 hover:opacity-80',
    props.selected ? 'outline outline-2 outline-primary outline-offset-1' : '',
    props.dragTarget ? 'outline outline-2 outline-amber-500 outline-offset-1' : ''
  ])

  const label = computed(
    () =>
      `(${props.building.x}, ${props.building.y}) ${BUILDINGS[props.building.type].name} · Lv${props.building.level} · 双击配置`
  )
</script>
