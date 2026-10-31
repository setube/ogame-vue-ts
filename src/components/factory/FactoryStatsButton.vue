<template>
  <Button variant="outline" size="icon" class="relative" title="资源统计" aria-label="资源统计" @click="open = true">
    <ChartSpline class="h-4 w-4" />
  </Button>
  <FactoryStatsDialog v-model:open="open" />
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { ChartSpline } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import FactoryStatsDialog from '@/components/factory/FactoryStatsDialog.vue'

  const open = ref(false)
</script>
