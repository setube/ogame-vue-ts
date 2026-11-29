<template>
  <div v-if="requirements.length" class="space-y-1 text-xs">
    <p class="font-medium text-muted-foreground">{{ t('common.nextLevelRequirements', { level: targetLevel }) }}</p>
    <ul class="space-y-1">
      <li v-for="requirement in requirements" :key="requirement.name" class="flex items-start gap-1.5" :class="requirement.met ? 'text-muted-foreground' : 'text-destructive'">
        <Check v-if="requirement.met" :size="14" class="shrink-0 mt-0.5" aria-hidden="true" />
        <X v-else :size="14" class="shrink-0 mt-0.5" aria-hidden="true" />
        <span>{{ requirement.name }} Lv {{ requirement.requiredLevel }} ({{ t('common.current') }}: Lv {{ requirement.currentLevel }})</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { Check, X } from '@lucide/vue'
  import { useI18n } from '@/composables/useI18n'

  defineProps<{
    targetLevel: number
    requirements: Array<{ name: string; requiredLevel: number; currentLevel: number; met: boolean }>
  }>()
  const { t } = useI18n()
</script>
