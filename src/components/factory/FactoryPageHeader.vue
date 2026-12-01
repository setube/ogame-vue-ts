<template>
  <header class="relative shrink-0 overflow-hidden rounded-xl border bg-gradient-to-br from-primary/[0.09] via-card to-card">
    <div class="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-primary/10 blur-2xl" />
    <div class="relative flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5">
      <SidebarTrigger class="h-7 w-7 shrink-0 [&_svg]:h-4 [&_svg]:w-4" data-tutorial="mobile-menu" />
      <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
        <component :is="icon" class="h-4 w-4" />
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <h2 class="truncate text-sm font-semibold" :title="description">{{ title }}</h2>
        <slot name="badges" />
      </div>
      <div class="ml-auto flex flex-wrap items-center gap-1.5">
        <slot name="stats" />
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
  import type { Component } from 'vue'
  import { SidebarTrigger } from '@/components/ui/sidebar'

  defineProps<{
    title: string
    description?: string
    icon: Component
    /** 兼容旧调用；标题卡现在统一为紧凑单行 */
    compact?: boolean
  }>()
</script>
