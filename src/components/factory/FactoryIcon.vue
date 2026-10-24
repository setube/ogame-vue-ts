<template>
  <img
    v-if="!failed"
    :src="src"
    :class="[sizeClass, 'inline-block shrink-0 object-contain']"
    alt=""
    aria-hidden="true"
    draggable="false"
    @error="onError"
  />
  <span
    v-else
    :class="[sizeClass, 'inline-flex shrink-0 items-center justify-center rounded bg-muted text-[8px] font-medium text-muted-foreground']"
    aria-hidden="true"
  >
    {{ initial }}
  </span>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { factoryIcon, PLACEHOLDER_ICON } from '@/config/factory/icons'

  const props = withDefaults(defineProps<{ id: string; size?: 'xs' | 'sm' | 'md' | 'lg' }>(), { size: 'sm' })

  const usePlaceholder = ref(false)
  const failed = ref(false)

  watch(
    () => props.id,
    () => {
      usePlaceholder.value = false
      failed.value = false
    }
  )

  const src = computed(() => (usePlaceholder.value ? PLACEHOLDER_ICON : factoryIcon(props.id)))
  const initial = computed(() => props.id.slice(0, 1).toUpperCase())

  function onError() {
    if (!usePlaceholder.value) usePlaceholder.value = true
    else failed.value = true
  }

  const sizeClass = computed(
    () =>
      ({
        xs: 'h-3 w-3',
        sm: 'h-3.5 w-3.5',
        md: 'h-4 w-4',
        lg: 'h-6 w-6'
      })[props.size]
  )
</script>
