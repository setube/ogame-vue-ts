<template>
  <Dialog v-model:open="open">
    <DialogTrigger as-child>
      <Button
        :variant="variant"
        :size="iconOnly ? 'icon' : 'sm'"
        :class="iconOnly ? '' : 'gap-1.5'"
        :title="label"
      >
        <component :is="icon" :class="iconOnly ? 'h-4 w-4' : 'h-4 w-4'" />
        <span v-if="!iconOnly">{{ label }}</span>
      </Button>
    </DialogTrigger>
    <DialogContent class="max-h-[88vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <component :is="icon" class="h-5 w-5 text-primary" />
          {{ title }}
        </DialogTitle>
        <DialogDescription v-if="description">{{ description }}</DialogDescription>
      </DialogHeader>
      <slot />
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { ref, type Component } from 'vue'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

  withDefaults(
    defineProps<{
      label: string
      title: string
      description?: string
      icon: Component
      iconOnly?: boolean
      variant?: 'default' | 'outline' | 'secondary' | 'ghost'
    }>(),
    { iconOnly: false, variant: 'outline' }
  )

  const open = ref(false)
</script>
