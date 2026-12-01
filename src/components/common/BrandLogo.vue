<template>
  <img v-if="!failed" :src="src" :alt="alt" draggable="false" @error="onError" />
  <span v-else class="inline-flex items-center justify-center rounded bg-primary/15 font-bold text-primary">FV</span>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'

  withDefaults(defineProps<{ alt?: string }>(), { alt: 'Factorio Vue TS' })

  const base = import.meta.env.BASE_URL
  const candidates = [
    `${base}Logo.png`, `${base}Logo.svg`, `${base}Logo.webp`, `${base}Logo.jpg`, `${base}Logo.jpeg`,
    `${base}logo.png`, `${base}logo.svg`, `${base}logo.webp`, `${base}logo.jpg`, `${base}logo.jpeg`
  ]
  const index = ref(0)
  const failed = ref(false)
  const src = computed(() => candidates[index.value] ?? candidates[0])

  function onError() {
    if (index.value < candidates.length - 1) index.value += 1
    else failed.value = true
  }
</script>
