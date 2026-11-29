<template>
  <AlertDialog :open="isOpen" @update:open="handleOpenChange">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('common.exitConfirmTitle') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ t(hasWebDAV ? 'common.exitConfirmWebDAVMessage' : 'common.exitConfirmMessage') }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
      <AlertDialogFooter class="sm:flex-wrap">
        <AlertDialogCancel class="min-h-11" :disabled="isExiting">{{ t('common.cancel') }}</AlertDialogCancel>
        <Button class="min-h-11" :variant="hasWebDAV ? 'outline' : 'default'" :disabled="isExiting" @click="exitApp(false)">
          {{ t(hasWebDAV ? 'common.exitWithoutUpload' : 'common.confirm') }}
        </Button>
        <Button v-if="hasWebDAV" class="min-h-11" :disabled="isExiting" @click="exitApp(true)">
          {{ t(isExiting ? 'settings.webdav.uploading' : 'common.uploadAndExit') }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref } from 'vue'
  import { App as CapacitorApp } from '@capacitor/app'
  import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
  import { useGameStore } from '@/stores/gameStore'
  import { useUniverseStore } from '@/stores/universeStore'
  import { useNPCStore } from '@/stores/npcStore'
  import { useI18n } from '@/composables/useI18n'
  import { uploadToWebDAV } from '@/services/webdavService'
  import { Button } from '@/components/ui/button'
  import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
  } from '@/components/ui/alert-dialog'
  import pkg from '../../../package.json'

  const gameStore = useGameStore()
  const universeStore = useUniverseStore()
  const npcStore = useNPCStore()
  const { t } = useI18n()
  const isOpen = ref(false)
  const isExiting = ref(false)
  const errorMessage = ref('')
  const hasWebDAV = computed(() => Boolean(gameStore.webdavConfig))
  let backButtonListener: PluginListenerHandle | undefined
  let uploadController: AbortController | undefined
  let disposed = false

  const handleOpenChange = (open: boolean) => {
    if (!isExiting.value) isOpen.value = open
  }

  const exitApp = async (upload: boolean) => {
    if (isExiting.value) return
    isExiting.value = true
    errorMessage.value = ''
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      // 立即写入当前状态，避免退出或读取导出数据早于持久化订阅。
      gameStore.$persist()
      universeStore.$persist()
      npcStore.$persist()

      if (upload && gameStore.webdavConfig) {
        const gameData = localStorage.getItem(pkg.name)
        if (!gameData) throw new Error(t('settings.exportFailed'))
        const data = JSON.stringify({
          game: gameData,
          npcs: localStorage.getItem(`${pkg.name}-npcs`),
          universe: localStorage.getItem(`${pkg.name}-universe`)
        }, null, 2)
        uploadController = new AbortController()
        timeout = setTimeout(() => uploadController?.abort(), 30000)
        const result = await uploadToWebDAV(gameStore.webdavConfig, data, undefined, uploadController.signal)
        if (!result.success) {
          errorMessage.value = t(result.messageKey, result.messageParams)
          return
        }
      }

      if (!disposed) await CapacitorApp.exitApp()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : t('settings.webdav.uploadFailed')
    } finally {
      if (timeout) clearTimeout(timeout)
      uploadController = undefined
      isExiting.value = false
    }
  }

  onMounted(async () => {
    if (Capacitor.getPlatform() !== 'android') return
    // 独立于游戏初始化和版本检查注册，离线或初始化失败时也能安全退出。
    try {
      const listener = await CapacitorApp.addListener('backButton', () => {
        if (isExiting.value) return
        errorMessage.value = ''
        isOpen.value = !isOpen.value
      })
      if (disposed) await listener.remove()
      else backButtonListener = listener
    } catch (error) {
      console.error('Unable to register Android back button handler:', error)
    }
  })

  onUnmounted(() => {
    disposed = true
    uploadController?.abort()
    void backButtonListener?.remove().catch(error => {
      console.error('Unable to remove Android back button handler:', error)
    })
  })
</script>
