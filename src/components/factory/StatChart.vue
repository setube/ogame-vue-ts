<template>
  <div class="relative">
    <svg viewBox="0 0 600 150" preserveAspectRatio="none" class="h-36 w-full overflow-visible" :style="{ color: toneColor }">
      <defs>
        <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="currentColor" stop-opacity="0.22" />
          <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line
        v-for="i in 4"
        :key="`grid-${i}`"
        x1="10"
        :y1="20 + (i - 1) * 40"
        x2="590"
        :y2="20 + (i - 1) * 40"
        stroke="currentColor"
        class="text-muted-foreground/20"
        stroke-width="0.6"
      />
      <path v-if="areaPath(points)" :d="areaPath(points)" :fill="`url(#${gradientId})`" stroke="none" />
      <polyline v-if="points.length" :points="linePoints(points)" fill="none" stroke="currentColor" stroke-width="2" />
      <polyline v-if="secondary && secondary.length" :points="linePoints(secondary)" fill="none" :stroke="secondaryColor" stroke-width="1.6" />
      <circle v-if="lastPoint" :cx="lastPoint.x" :cy="lastPoint.y" r="3" fill="currentColor" />
    </svg>
    <div v-if="!points.length" class="absolute inset-0 flex items-center justify-center text-[11px] text-muted-foreground">等待采样…</div>
    <div class="pointer-events-none absolute inset-x-3 top-0 flex justify-between text-[9px] tabular-nums text-muted-foreground/80">
      <span>{{ max.toFixed(1) }}</span>
      <span>{{ rangeLabel }}</span>
    </div>
    <div class="mt-0.5 flex justify-between text-[9px] text-muted-foreground">
      <span>{{ rangeLabel }}前</span>
      <span>现在</span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, useId } from 'vue'
  import type { StatPoint } from '@/logic/factory/statsHistory'

  const props = withDefaults(
    defineProps<{
      points: StatPoint[]
      max: number
      tone?: 'emerald' | 'orange' | 'amber'
      rangeLabel: string
      secondary?: StatPoint[]
      secondaryTone?: 'emerald' | 'orange' | 'amber'
    }>(),
    { tone: 'emerald', secondary: undefined, secondaryTone: 'emerald' }
  )

  const colors: Record<string, string> = {
    emerald: '#10b981',
    orange: '#f97316',
    amber: '#f59e0b'
  }

  const toneColor = computed(() => colors[props.tone] ?? colors.emerald!)
  const secondaryColor = computed(() => colors[props.secondaryTone] ?? colors.emerald!)
  const gradientId = `stat-chart-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  function coords(points: StatPoint[]): Array<{ x: number; y: number }> {
    if (points.length === 0) return []
    const count = Math.max(1, points.length - 1)
    return points.map((point, index) => {
      const x = 10 + (index / count) * 580
      const y = 140 - Math.max(0, Math.min(1, point.value / Math.max(0.01, props.max))) * 120
      return { x, y }
    })
  }

  const lastPoint = computed(() => {
    const list = coords(props.points)
    return list[list.length - 1] ?? null
  })

  function linePoints(points: StatPoint[]): string {
    const list = coords(points)
    if (list.length === 0) return ''
    if (list.length === 1) return `${list[0]!.x},${list[0]!.y} 590,${list[0]!.y}`
    return list.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
  }

  function areaPath(points: StatPoint[]): string {
    const list = coords(points)
    if (list.length === 0) return ''
    if (list.length === 1) return `M 10 140 L 10 ${list[0]!.y} L 590 ${list[0]!.y} L 590 140 Z`
    const line = list.map(point => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' L ')
    return `M 10 140 L ${line} L 590 140 Z`
  }
</script>
