<template>
  <div v-if="missingRequirements.length" class="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs space-y-1" role="status">
    <p class="font-medium">{{ t('common.requirementsNotMet') }}</p>
    <p v-for="requirement in missingRequirements" :key="requirement.key" class="break-words text-muted-foreground">
      {{ requirement.name }}: Lv {{ requirement.requiredLevel }} ({{ t('common.current') }}: Lv {{ requirement.currentLevel }})
    </p>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { BuildingType, TechnologyType } from '@/types/game'
  import { useGameStore } from '@/stores/gameStore'
  import { useGameConfig } from '@/composables/useGameConfig'
  import { useI18n } from '@/composables/useI18n'

  const props = defineProps<{ requirements?: Partial<Record<BuildingType | TechnologyType, number>> }>()
  const gameStore = useGameStore()
  const { BUILDINGS, TECHNOLOGIES } = useGameConfig()
  const { t } = useI18n()
  const missingRequirements = computed(() => {
    const planet = gameStore.currentPlanet
    if (!planet) return []
    return Object.entries(props.requirements || {}).flatMap(([key, requiredLevel]) => {
      const building = BUILDINGS.value[key as BuildingType]
      if (planet.isMoon && building?.planetOnly) return []
      const currentLevel = building ? planet.buildings[key as BuildingType] || 0 : gameStore.player.technologies[key as TechnologyType] || 0
      if (currentLevel >= requiredLevel) return []
      return [{ key, name: building?.name || TECHNOLOGIES.value[key as TechnologyType]?.name || key, requiredLevel, currentLevel }]
    })
  })
</script>
