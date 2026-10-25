<template>
  <header class="relative overflow-hidden rounded-xl border bg-gradient-to-br from-primary/[0.09] via-card to-card">
    <div class="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-primary/10 blur-2xl" />
    <div class="pointer-events-none absolute -bottom-20 left-1/3 h-40 w-40 rounded-full bg-sky-500/10 blur-3xl" />
    <div class="relative flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4" :class="compact ? 'lg:gap-2 lg:py-2' : ''">
      <div class="flex min-w-0 items-start gap-3">
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary shadow-sm" :class="compact ? 'lg:h-8 lg:w-8' : ''">
          <component :is="icon" class="h-5 w-5" :class="compact ? 'lg:h-4 lg:w-4' : ''" />
        </div>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="truncate text-lg font-semibold sm:text-xl" :class="compact ? 'lg:text-lg' : ''">{{ title }}</h2>
            <slot name="badges" />
          </div>
          <p v-if="description && !compact" class="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-muted-foreground sm:text-xs">{{ description }}</p>
        </div>
      </div>
      <div v-if="$slots.actions || (compact && $slots.stats)" class="flex shrink-0 flex-wrap items-center gap-2">
        <div v-if="compact && $slots.stats" class="hidden items-center gap-1.5 lg:flex">
          <slot name="stats" />
        </div>
        <slot name="actions" />
      </div>
    </div>
    <div v-if="!compact && $slots.stats" class="relative grid grid-cols-2 gap-1.5 border-t border-border/60 px-3 py-2 sm:grid-cols-4 sm:px-4">
      <slot name="stats" />
    </div>
    <div v-else-if="compact && $slots.stats" class="relative grid grid-cols-2 gap-1.5 border-t border-border/60 px-3 py-2 sm:grid-cols-4 lg:hidden">
      <slot name="stats" />
    </div>
  </header>
</template>

<script setup lang="ts">
  import type { Component } from 'vue'

  defineProps<{
    title: string
    description?: string
    icon: Component
    compact?: boolean
  }>()
</script>
