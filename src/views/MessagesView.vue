<template>
  <div class="container mx-auto space-y-4 p-4 sm:space-y-6 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-semibold">消息中心</h1>
        <p class="text-xs text-muted-foreground">聊天记录与系统通知；旧战报/侦查/任务报告已随旧舰队系统下线。</p>
      </div>
      <div class="flex items-center gap-2">
        <Badge variant="secondary">{{ unreadCount }} 条未读</Badge>
        <Button size="sm" variant="outline" :disabled="unreadCount === 0" @click="markAllRead">全部已读</Button>
        <Button size="sm" variant="ghost" class="text-destructive hover:text-destructive" :disabled="messages.length === 0" @click="clearAll">
          清空
        </Button>
      </div>
    </div>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">聊天记录</CardTitle>
        <CardDescription class="text-xs">公共频道与私聊；联机模式下由服务端持久化。</CardDescription>
      </CardHeader>
      <CardContent>
        <div v-if="messages.length === 0" class="rounded-md border border-dashed p-8 text-center text-xs text-muted-foreground">
          暂无聊天记录
        </div>
        <div v-else class="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
          <div
            v-for="message in messages"
            :key="message.id"
            class="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs"
            :class="message.read ? 'bg-muted/30' : 'bg-primary/5'"
          >
            <div class="w-16 shrink-0 truncate text-muted-foreground">{{ message.fromName }}</div>
            <div class="min-w-0 flex-1">
              <div class="break-words">{{ message.text }}</div>
              <div class="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                <span>{{ formatDate(message.timestamp) }}</span>
                <Badge v-if="message.toId" variant="outline" class="text-[9px]">私聊</Badge>
                <span v-if="!message.read" class="text-primary">未读</span>
              </div>
            </div>
            <Button variant="ghost" size="icon-sm" class="shrink-0" @click="remove(message.id)">
              <X class="h-3 w-3" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { X } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { useGameStore } from '@/stores/gameStore'
  import { formatDate } from '@/utils/format'
  import { dispatchCommand } from '@/core/runtime'
  import { toast } from 'vue-sonner'

  const gameStore = useGameStore()
  const messages = computed(() => [...(gameStore.player.chatMessages ?? [])].sort((a, b) => b.timestamp - a.timestamp))
  const unreadCount = computed(() => messages.value.filter(message => !message.read).length)

  function markAllRead(): void {
    const result = dispatchCommand({ type: 'messages.markRead', collections: ['chatMessages'] })
    if (!result.ok) toast.error('标记已读失败')
  }

  function clearAll(): void {
    const result = dispatchCommand({ type: 'messages.clear', collections: ['chatMessages'] })
    if (!result.ok) toast.error('清空失败')
  }

  function remove(id: string): void {
    const result = dispatchCommand({ type: 'messages.delete', collection: 'chatMessages', id })
    if (!result.ok) toast.error('删除失败')
  }
</script>
