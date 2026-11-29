<template>
  <Button
    v-if="canAdd || count > 0"
    variant="outline"
    class="w-full min-h-11 h-auto flex-wrap whitespace-normal py-2"
    :disabled="!canAdd"
    :aria-label="`${t('queue.addToWaiting')} (${t('queue.waitingCount', { count })})`"
    @click="emit('click', $event)"
  >
    {{ t('queue.addToWaiting') }}
    <Badge variant="secondary" class="tabular-nums" aria-live="polite">{{ count }}</Badge>
  </Button>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { WaitingQueueItem } from '@/types/game'
  import { Button } from '@/components/ui/button'
  import { Badge } from '@/components/ui/badge'
  import { useI18n } from '@/composables/useI18n'
  import { countWaitingItems } from '@/logic/queueDisplayLogic'

  const props = defineProps<{
    queue?: WaitingQueueItem[]
    queueType: WaitingQueueItem['type']
    itemType: WaitingQueueItem['itemType']
    canAdd: boolean
  }>()
  const emit = defineEmits<{ click: [event: MouseEvent] }>()
  const { t } = useI18n()
  const count = computed(() => countWaitingItems(props.queue, props.queueType, props.itemType))
</script>
