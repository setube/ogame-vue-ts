<template>
  <canvas ref="canvasEl" class="pointer-events-none absolute inset-0 z-[11]" aria-hidden="true" />
</template>

<script setup lang="ts">
  import { onMounted, ref, watchEffect } from 'vue'
  import type { BuildingInstance } from '@/types/factory'

  const props = defineProps<{ buildings: BuildingInstance[]; cellSize: number }>()
  const canvasEl = ref<HTMLCanvasElement | null>(null)

  type StatusKey = 'running' | 'starved' | 'blocked' | 'undervolt' | 'idle'

  const STATUS_COLORS: Record<StatusKey, string> = {
    running: '#10b981',
    starved: '#f59e0b',
    blocked: '#f97316',
    undervolt: '#ef4444',
    idle: '#94a3b8'
  }

  function statusOf(inst: BuildingInstance): StatusKey {
    if (!inst.enabled) return 'idle'
    const statuses = inst.slots.map(slot => slot.status)
    if (statuses.includes('undervolt')) return 'undervolt'
    if (statuses.includes('starved')) return 'starved'
    if (statuses.includes('blocked')) return 'blocked'
    if (statuses.includes('running')) return 'running'
    return 'idle'
  }

  function draw(): void {
    const canvas = canvasEl.value
    if (!canvas) return
    const unit = props.cellSize
    const pixels = Math.max(1, Math.round(unit * 36))
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.round(pixels * dpr)
    if (canvas.width !== width || canvas.height !== width) {
      canvas.width = width
      canvas.height = width
      canvas.style.width = `${pixels}px`
      canvas.style.height = `${pixels}px`
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, pixels, pixels)
    const inset = Math.max(1.2, unit * 0.035)
    const dotRadius = Math.max(1.4, unit * 0.045)
    const dotOffset = Math.max(3, unit * 0.09)

    for (const inst of props.buildings) {
      const key = statusOf(inst)
      const left = inst.x * unit
      const top = inst.y * unit
      const color = STATUS_COLORS[key]
      if (key !== 'idle') {
        ctx.globalAlpha = 0.14
        ctx.fillStyle = color
        ctx.fillRect(left + inset, top + inset, unit - inset * 2, unit - inset * 2)
        ctx.globalAlpha = 0.55
        ctx.strokeStyle = color
        ctx.lineWidth = 0.8
        ctx.strokeRect(left + inset, top + inset, unit - inset * 2, unit - inset * 2)
      }
      ctx.globalAlpha = inst.enabled ? 0.95 : 0.45
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(left + unit - dotOffset, top + dotOffset, dotRadius, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // draw() 内部读取 buildings / slots / cellSize，自动建立依赖
  watchEffect(draw)

  onMounted(draw)
</script>
