<template>
  <div class="space-y-3">
    <template v-if="!store.offlineSeconds && !report">
      <div class="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
        暂无待结算的离线收益
      </div>
    </template>

    <template v-else-if="!report">
      <div class="rounded-md border p-3 text-xs text-muted-foreground">
        离线 {{ formatDuration(store.offlineSeconds ?? 0) }}，超过 30 分钟才会进入待结算。
        单次结算上限 12 小时，超过部分可消耗 100 暗物质延长。
      </div>
      <div class="flex flex-wrap gap-2">
        <Button size="sm" @click="settle(0)">领取结算</Button>
        <Button
          v-if="canExtend"
          size="sm"
          variant="outline"
          :disabled="store.darkMatter < OFFLINE_EXTEND_DARK_MATTER"
          @click="settle(OFFLINE_EXTEND_HOURS)"
        >
          延长 12 小时（{{ OFFLINE_EXTEND_DARK_MATTER }} 暗物质）
        </Button>
      </div>
    </template>

    <template v-else>
      <div class="grid grid-cols-2 gap-2 text-center text-xs">
        <div class="rounded-md border p-2">
          <div class="text-muted-foreground">结算时长</div>
          <div class="font-medium tabular-nums">{{ formatDuration(report.seconds) }}</div>
        </div>
        <div class="rounded-md border p-2">
          <div class="text-muted-foreground">材料变化</div>
          <div class="font-medium tabular-nums" :class="report.materialsGained >= 0 ? 'text-primary' : 'text-destructive'">
            {{ report.materialsGained >= 0 ? '+' : '' }}{{ formatNum(report.materialsGained) }}
          </div>
        </div>
        <div class="rounded-md border p-2">
          <div class="text-muted-foreground">星币变化</div>
          <div class="font-medium tabular-nums">{{ report.creditsGained >= 0 ? '+' : '' }}{{ formatNum(report.creditsGained) }}</div>
        </div>
        <div class="rounded-md border p-2">
          <div class="text-muted-foreground">完成科技</div>
          <div class="font-medium tabular-nums">{{ report.techsGained }} 项</div>
        </div>
      </div>
      <Button size="sm" @click="emit('done')">完成</Button>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { toast } from 'vue-sonner'
  import { Button } from '@/components/ui/button'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { OFFLINE_EXTEND_DARK_MATTER, OFFLINE_EXTEND_HOURS } from '@/config/factory/balance'
  import { formatDuration, offlineCapSeconds, type OfflineReport } from '@/logic/factory/offline'

  const emit = defineEmits<{ done: [] }>()
  const store = useFactoryStore()
  const report = ref<OfflineReport | null>(null)

  const canExtend = computed(() => (store.offlineSeconds ?? 0) > offlineCapSeconds(0))

  function settle(extendHours: number) {
    if (extendHours > 0 && !store.payOfflineExtend()) {
      toast.error('暗物质不足')
      return
    }
    report.value = store.applyOffline(extendHours)
  }

  function formatNum(n: number): string {
    if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(1)}万`
    if (Number.isInteger(n)) return String(n)
    return n.toFixed(2)
  }
</script>
