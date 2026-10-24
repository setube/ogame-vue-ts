<template>
  <Button
    variant="outline"
    size="icon"
    class="relative"
    :title="label"
    :aria-expanded="open"
    @click="toggle(props.id)"
  >
    <component :is="icon" class="h-4 w-4" />
    <Badge
      v-if="badge"
      variant="destructive"
      class="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center px-1 text-[10px] tabular-nums"
    >
      {{ badge }}
    </Badge>
  </Button>

  <Teleport to="body">
    <Transition name="factory-float">
      <div
        v-if="open"
        class="fixed bottom-4 right-16 z-50 flex max-h-[calc(100svh-6rem)] flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-2xl"
        :style="{ width: 'min(460px, calc(100vw - 5rem))' }"
      >
        <div class="flex h-10 shrink-0 items-center justify-between border-b bg-muted/60 px-3">
          <span class="flex items-center gap-2 text-sm font-medium">
            <component :is="icon" class="h-4 w-4 text-primary" />
            {{ title }}
          </span>
          <Button variant="ghost" size="icon-sm" :title="'关闭'" @click="close(props.id)">
            <X class="h-4 w-4" />
          </Button>
        </div>
        <div v-if="$slots.toolbar" class="shrink-0 border-b px-2 py-1.5">
          <slot name="toolbar" />
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-3">
          <slot :close="() => close(props.id)" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import { X } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Badge } from '@/components/ui/badge'
  import { useFloatingPanel } from '@/composables/useFloatingPanel'

  const props = defineProps<{
    id: string
    label: string
    title: string
    icon: Component
    badge?: string | number
  }>()

  const { activeId, toggle, close } = useFloatingPanel()
  const open = computed(() => activeId.value === props.id)
</script>

<style scoped>
  .factory-float-enter-active,
  .factory-float-leave-active {
    transition: opacity 0.15s ease, transform 0.15s ease;
  }
  .factory-float-enter-from,
  .factory-float-leave-to {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
</style>
