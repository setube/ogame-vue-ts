<template>
  <img
    v-if="!failed"
    :src="src"
    :class="[sizeClass, 'inline-block shrink-0 object-contain']"
    alt=""
    aria-hidden="true"
    draggable="false"
    loading="lazy"
    decoding="async"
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
  import { iconCandidates } from '@/config/factory/icons'

  const props = withDefaults(defineProps<{ id: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' }>(), { size: 'sm' })

  const index = ref(0)
  const failed = ref(false)

  watch(
    () => props.id,
    () => {
      index.value = 0
      failed.value = false
    }
  )

  const candidates = computed(() => iconCandidates(props.id))
  const src = computed(() => candidates.value[index.value] ?? '')
  const initial = computed(() => props.id.slice(0, 1).toUpperCase())

  function onError() {
    if (index.value < candidates.value.length - 1) index.value += 1
    else failed.value = true
  }

  const sizeClass = computed(
    () =>
      ({
        xs: 'h-3 w-3',
        sm: 'h-3.5 w-3.5',
        md: 'h-4 w-4',
        lg: 'h-6 w-6',
        xl: 'h-14 w-14',
        '2xl': 'h-10 w-10'
      })[props.size]
  )
</script>
