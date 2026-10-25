<template>
  <!-- 沉浸式昼夜场景：仅在动态主题 + 背景动画同时开启时显示 -->
  <ScenicBackground v-if="immersive" :phase="factoryStore.lastTickAt" />

  <!-- 首页：无侧边栏/头部 -->
  <template v-if="isHomePage">
    <div class="relative z-10">
      <RouterView />
    </div>
  </template>

  <!-- 其他页面：完整布局（含侧边栏） -->
  <SidebarProvider v-else :open="sidebarOpen" class="relative z-10" @update:open="handleSidebarOpenChange">
    <Sidebar collapsible="icon">
      <!-- 标志 -->
      <SidebarHeader class="border-b">
        <button
          type="button"
          class="flex w-full items-center justify-center p-4 transition-colors hover:bg-muted/50 group-data-[collapsible=icon]:p-2"
          :title="t('online.mainMenu')"
          @click="router.push('/')"
        >
          <BrandLogo class="w-10 group-data-[collapsible=icon]:w-8" />
          <h1 class="text-xl font-bold ml-2 group-data-[collapsible=icon]:hidden">{{ pkg.title }}</h1>
        </button>
      </SidebarHeader>

      <SidebarContent>
        <!-- 星球信息 -->
        <SidebarGroup v-if="planet" class="border-b group-data-[collapsible=icon]:hidden">
          <div class="px-4 py-3 space-y-2 text-sm">
            <!-- 星球切换器 -->
            <Popover>
              <PopoverTrigger as-child>
                <Button
                  data-tutorial="planet-selector"
                  variant="outline"
                  class="w-full justify-between h-auto px-3 py-2.5 border-2 hover:bg-accent hover:border-primary transition-colors"
                >
                  <div class="flex items-start gap-2.5 flex-1 min-w-0">
                    <Globe class="h-5 w-5 shrink-0 mt-0.5 text-primary" />
                    <div class="flex-1 min-w-0 text-left">
                      <div class="text-[10px] text-muted-foreground uppercase tracking-wider mb-0.5">
                        {{ t('planet.currentPlanet') }}
                      </div>
                      <div class="flex items-center gap-1.5 mb-0.5">
                        <span class="truncate font-semibold text-sm">
                          {{ planet.name }}
                          [{{ planet.position.galaxy }}:{{ planet.position.system }}:{{ planet.position.position }}]
                        </span>
                      </div>
                    </div>
                  </div>
                  <ChevronsUpDown class="h-4 w-4 shrink-0 text-muted-foreground ml-2" />
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-70 p-0" side="bottom" align="start">
                <div class="p-2">
                  <div class="px-2 py-1.5 mb-1 text-xs font-semibold text-muted-foreground">
                    {{ t('planet.switchPlanet') }}
                  </div>
                  <div class="space-y-0.5 max-h-80 overflow-y-auto">
                    <div v-for="p in gameStore.player.planets" :key="p.id" class="flex items-center gap-1">
                      <Button
                        @click="switchToPlanet(p.id)"
                        :variant="p.id === planet.id ? 'secondary' : 'ghost'"
                        class="flex-1 justify-start h-auto py-2 px-2"
                        size="sm"
                      >
                        <div class="flex items-start gap-2 w-full min-w-0">
                          <Globe class="h-4 w-4 shrink-0 mt-0.5" :class="p.id === planet.id ? 'text-primary' : ''" />
                          <div class="flex-1 min-w-0 text-left">
                            <div class="flex items-center gap-1.5 mb-0.5">
                              <span class="truncate font-medium text-sm">
                                {{ p.name }}
                                [{{ p.position.galaxy }}:{{ p.position.system }}:{{ p.position.position }}]
                              </span>
                              <Button
                                variant="ghost"
                                size="sm"
                                class="h-2 w-2 p-0 shrink-0"
                                @click.stop="openRenameDialog(p.id, p.name)"
                                :title="t('planet.renamePlanet')"
                              >
                                <Pencil class="h-2 w-2" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </Button>
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger as-child>
                <button type="button" class="flex w-full items-center justify-between gap-2 rounded-md border border-border/60 bg-background/50 px-2 py-1 text-left text-[11px] transition-colors hover:bg-background">
                  <span class="flex items-center gap-1 text-muted-foreground"><Boxes class="h-3.5 w-3.5" />星球储量</span>
                  <span class="tabular-nums" :class="coalReserve <= 0 ? 'text-destructive' : ''">煤 {{ formatNumber(coalReserve) }}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent class="w-72 p-3" side="right" align="start">
                <div class="mb-2 flex items-center justify-between">
                  <span class="text-xs font-medium">星球资源总储量</span>
                  <span class="text-[10px] text-muted-foreground">剩余 / 初始</span>
                </div>
                <div class="space-y-2">
                  <div v-for="entry in planetReserves" :key="entry.id">
                    <div class="mb-0.5 flex items-center justify-between text-[11px]">
                      <span>{{ entry.name }}</span>
                      <span class="tabular-nums" :class="entry.percent <= 0 ? 'text-destructive' : entry.percent < 20 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'">
                        {{ formatNumber(entry.current) }} / {{ formatNumber(entry.max) }}
                      </span>
                    </div>
                    <div class="h-1 overflow-hidden rounded-full bg-muted">
                      <div
                        class="h-full rounded-full"
                        :class="entry.percent <= 0 ? 'bg-destructive' : entry.percent < 20 ? 'bg-amber-500' : 'bg-primary'"
                        :style="{ width: `${Math.min(100, entry.percent)}%` }"
                      />
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            <!-- 工厂周目信息 -->
            <div class="bg-muted/50 rounded-lg p-2">
              <div class="flex items-center justify-between">
                <span class="text-xs text-muted-foreground">当前周目</span>
                <span class="text-sm font-bold text-primary">{{ factoryStore.cycle.cycle }}</span>
              </div>
              <div class="mt-1 flex items-center justify-between gap-2">
                <span class="flex items-center gap-1 text-xs text-muted-foreground">
                  <Sun v-if="!isNightTime" class="h-3.5 w-3.5 text-amber-500" />
                  <Moon v-else class="h-3.5 w-3.5 text-sky-400" />
                  {{ isNightTime ? '夜晚' : '白天' }}
                </span>
                <span class="text-xs font-medium tabular-nums" :title="'游戏内时间'">
                  第 {{ gameDay }} 天 {{ gameClock }}
                </span>
              </div>

              <div class="mt-1 flex items-center justify-between">
                <span class="text-xs text-muted-foreground">工厂建筑</span>
                <span class="text-sm font-bold">{{ factoryStore.factory.buildings.length }}</span>
              </div>
            </div>
          </div>
        </SidebarGroup>

        <!-- 导航菜单 -->
        <SidebarGroup data-tutorial="navigation">
          <SidebarMenu>
            <SidebarMenuItem v-for="item in navItems" :key="item.path">
              <SidebarMenuButton
                :data-nav-path="item.path"
                :is-active="$route.path === item.path"
                :tooltip="item.name.value"
                @click="navigateTo(item.path)"
              >
                <component :is="item.icon" />
                <span>{{ item.name.value }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <!-- 底部设置 -->
      <SidebarFooter class="border-t">
        <SidebarMenu>
          <!-- 夜间模式切换 -->
          <SidebarMenuItem>
            <SidebarMenuButton
              :disabled="gameStore.dayNightTheme"
              :tooltip="gameStore.dayNightTheme ? '昼夜动态主题开启时固定为日间模式' : isDark ? t('sidebar.lightMode') : t('sidebar.darkMode')"
              :class="gameStore.dayNightTheme ? 'opacity-40' : ''"
              @click="!gameStore.dayNightTheme && (isDark = !isDark)"
            >
              <Sun v-if="isDark" />
              <Moon v-else />
              <span>{{ gameStore.dayNightTheme ? '日间模式已锁定' : isDark ? t('sidebar.lightMode') : t('sidebar.darkMode') }}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <!-- 折叠按钮 -->
          <SidebarMenuItem class="hidden sm:inline">
            <SidebarMenuButton @click="toggleSidebar" :tooltip="sidebarOpen ? t('sidebar.collapse') : t('sidebar.expand')">
              <ChevronsLeft class="group-data-[state=collapsed]:rotate-180 transition-transform" />
              <span>{{ t('sidebar.collapse') }}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>

    <!-- 主内容区 -->
    <SidebarInset>
      <div class="flex flex-col h-full pt-[60px]">
        <!-- 顶部资源栏 - 固定定位 -->
        <header
          v-if="planet"
          ref="header"
          class="fixed top-0 right-0 left-0 z-40 bg-card border-b px-4 sm:px-6 shadow-md"
          :class="[
            sidebarOpen ? 'md:left-[var(--sidebar-width)]' : 'md:left-[var(--sidebar-width-icon)]',
            'py-3'
          ]"
        >
          <div class="flex items-center gap-2 sm:gap-3">
            <SidebarTrigger class="h-9 w-9 shrink-0 [&_svg]:h-5 [&_svg]:w-5" data-tutorial="mobile-menu" />
            <ResourceBar :sidebar-open="sidebarOpen" class="min-w-0 flex-1" />
          </div>
        </header>

        <!-- 内容区域 -->
        <main class="flex-1">
          <Transition name="page" mode="out-in">
            <div :key="$route.fullPath" class="h-full">
              <!-- 背景动画开启时（沉浸式场景由全局 ScenicBackground 提供） -->
              <template v-if="gameStore.player.backgroundEnabled && !immersive">
                <StarsBackground v-if="isDark" :factor="0.05" :speed="50" star-color="#fff" class="h-full">
                  <div class="relative z-10 h-full">
                    <RouterView />
                  </div>
                </StarsBackground>

                <div v-else class="relative h-full w-full overflow-hidden">
                  <div class="relative z-10 h-full">
                    <RouterView />
                  </div>

                  <ParticlesBg class="absolute inset-0 z-0" :quantity="100" :ease="100" color="#000" :staticity="10" refresh />
                </div>
              </template>

              <!-- 背景动画关闭或沉浸式：内容直接覆盖在场景/背景之上 -->
              <div v-else class="h-full">
                <RouterView />
              </div>
            </div>
          </Transition>
        </main>
      </div>
    </SidebarInset>

    <!-- 右下角固定通知按钮 -->
    <div class="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      <!-- 返回顶部 -->
      <BackToTop />

      <!-- 右下角工具浮窗 -->
      <FloatingPanel
        id="offline"
        label="离线结算"
        title="离线结算"
        :icon="Clock"
        :badge="offlinePending ? '!' : undefined"
      >
        <template #default="{ close }">
          <FactoryOfflineContent @done="close" />
        </template>
      </FloatingPanel>

      <FloatingPanel id="equipment" label="工程服装备" title="工程服装备" :icon="Backpack">
        <FactoryEquipment bare />
      </FloatingPanel>

      <FloatingPanel id="progress" label="进度" title="进度" :icon="ListChecks" :badge="progressBadge || undefined">
        <template #toolbar>
          <div class="grid grid-cols-3 gap-1">
            <Button
              v-for="tab in progressTabs"
              :key="tab.id"
              variant="ghost"
              size="sm"
              class="relative h-8 gap-1 text-[11px]"
              :class="progressTab === tab.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground'"
              @click="progressTab = tab.id"
            >
              <component :is="tab.icon" class="h-3.5 w-3.5" />
              {{ tab.label }}
              <Badge v-if="tab.badge" variant="destructive" class="ml-0.5 h-4 min-w-4 px-1 text-[9px]">{{ tab.badge }}</Badge>
            </Button>
          </div>
        </template>
        <FactoryCampaign v-if="progressTab === 'campaign'" bare />
        <FactoryAchievements v-else-if="progressTab === 'achievements'" bare />
        <FactoryLeaderboard v-else bare />
      </FloatingPanel>

      <FloatingPanel id="recipes" label="配方" title="配方图鉴" :icon="BookOpen">
        <FactoryRecipeCatalog />
      </FloatingPanel>

      <!-- 星际通讯站（仅联机模式） -->
      <ChatPanel v-if="netStore.enabled" />
    </div>

    <!-- 确认对话框 -->
    <AlertDialog :open="confirmDialogOpen" @update:open="confirmDialogOpen = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ confirmDialogTitle }}</AlertDialogTitle>
          <AlertDialogDescription class="whitespace-pre-line">
            {{ confirmDialogMessage }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t('common.cancel') }}</AlertDialogCancel>
          <AlertDialogAction @click="handleConfirmDialogConfirm">{{ t('common.confirm') }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <!-- 更新弹窗已移除：不再检测远端版本 -->
    <!-- 弱引导提示系统 -->
    <HintToast />
    <!-- Toast 通知 -->
    <Sonner position="top-center" />
    <!-- 重命名星球对话框 -->
    <Dialog v-model:open="renameDialogOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t('planet.renamePlanetTitle') }}</DialogTitle>
          <DialogDescription class="sr-only">{{ t('planet.renamePlanetTitle') }}</DialogDescription>
        </DialogHeader>
        <div class="py-4">
          <Input v-model="newPlanetName" :placeholder="t('planet.planetNamePlaceholder')" @keyup.enter="confirmRenamePlanet" />
        </div>
        <DialogFooter>
          <Button variant="outline" @click="renameDialogOpen = false">
            {{ t('common.cancel') }}
          </Button>
          <Button @click="confirmRenamePlanet" :disabled="!newPlanetName.trim()">
            {{ t('planet.rename') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </SidebarProvider>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, computed, ref, watch } from 'vue'
  import { RouterView, useRouter } from 'vue-router'
  import { useGameStore } from '@/stores/gameStore'
  import { useUniverseStore } from '@/stores/universeStore'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { createFactoryAccount, normalizeFactoryAccount } from '@/logic/factory/account'
  import { useNetStore } from '@/stores/netStore'
  import { useTheme } from '@/composables/useTheme'
  import { useDayNightTheme } from '@/composables/useDayNightTheme'
  import { useI18n } from '@/composables/useI18n'
  import { useGameConfig } from '@/composables/useGameConfig'
  import { Button } from '@/components/ui/button'
  import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
  import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
  import { Input } from '@/components/ui/input'
  import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger
  } from '@/components/ui/sidebar'
  import ResourceBar from '@/components/layout/ResourceBar.vue'
  import { LOGO_URL } from '@/config/assets'
  import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
  } from '@/components/ui/alert-dialog'
  import HintToast from '@/components/notifications/HintToast.vue'
  import BackToTop from '@/components/common/BackToTop.vue'
  import BrandLogo from '@/components/common/BrandLogo.vue'
  import FloatingPanel from '@/components/factory/FloatingPanel.vue'
  import { useFloatingPanel } from '@/composables/useFloatingPanel'
  import { useAppUpdate } from '@/composables/useAppUpdate'
  import FactoryOfflineContent from '@/components/factory/FactoryOfflineContent.vue'
  import FactoryEquipment from '@/components/factory/FactoryEquipment.vue'
  import FactoryCampaign from '@/components/factory/FactoryCampaign.vue'
  import FactoryAchievements from '@/components/factory/FactoryAchievements.vue'
  import FactoryLeaderboard from '@/components/factory/FactoryLeaderboard.vue'
  import FactoryRecipeCatalog from '@/components/factory/FactoryRecipeCatalog.vue'
  import ScenicBackground from '@/components/layout/ScenicBackground.vue'
  import { ACHIEVEMENT_MAP } from '@/config/factory/achievements'
  import { componentToastIcon } from '@/utils/toastIcons'
  import ChatPanel from '@/components/chat/ChatPanel.vue'
  import Sonner from '@/components/ui/sonner/Sonner.vue'
  import { BuildingType, TechnologyType } from '@/types/game'
  import { DAY_SECONDS, NIGHT_SECONDS } from '@/config/factory/balance'
  import { MATERIALS } from '@/config/factory/materials'
  import { formatNumber } from '@/utils/format'
  import type { MaterialId } from '@/types/factory'
  import {
    Award,
    Backpack,
    BookOpen,
    Boxes,
    Clock,
    ListChecks,
    Moon,
    ScrollText,
    Sun,
    Trophy,
    Home,
    Building2,
    Globe,
    Settings,
    ChevronsLeft,
    ChevronsUpDown,
    Pencil
  } from 'lucide-vue-next'
  import * as gameLogic from '@/logic/gameLogic'
  import * as planetLogic from '@/logic/planetLogic'
  // 无头核心：游戏推进逻辑（可同时在浏览器与 Node 服务端运行）
  import { createWorld as createGameWorld } from '@/core/world'
  import { tick } from '@/core/engine'
  import { createEngineContext } from '@/core/types'
  import type { EngineEvent } from '@/core/types'
  import { dispatchCommand, setGameRuntime } from '@/core/runtime'
  import { saveStorage } from '@/services/saveStorage'
  import pkg from '../package.json'
  import { toast } from 'vue-sonner'
  import { StarsBackground } from '@/components/ui/bg-stars'
  import { ParticlesBg } from '@/components/ui/particles-bg'

  // 全量新存档：不再执行旧档迁移；启动时只清理已废弃的独立存储键
  saveStorage.removeItem(`${pkg.name}-npcs`)
  saveStorage.removeItem(`${pkg.name}-factory`)

  const router = useRouter()
  const gameStore = useGameStore()
  const universeStore = useUniverseStore()
  const factoryStore = useFactoryStore()
  const netStore = useNetStore()

  // 工厂状态已并入 Player：补全可能缺失的账户对象（新存档为幂等）
  if (!gameStore.player.factory) gameStore.player.factory = createFactoryAccount()
  normalizeFactoryAccount(gameStore.player.factory)
  const { isDark } = useTheme()
  useDayNightTheme(isDark)
  const { t } = useI18n()
  const { BUILDINGS, TECHNOLOGIES } = useGameConfig()
  // ConfirmDialog 状态
  const confirmDialogOpen = ref(false)
  const confirmDialogTitle = ref('')
  const confirmDialogMessage = ref('')
  const confirmDialogAction = ref<(() => void) | null>(null)
  // 侧边栏状态（不持久化，根据屏幕尺寸初始化）
  // PC端（≥1024px）默认打开，移动端默认关闭
  const sidebarOpen = ref(window.innerWidth >= 768)

  // 游戏循环定时器
  const gameLoop = ref<ReturnType<typeof setInterval> | null>(null)
  const konamiCleanup = ref<(() => void) | null>(null)
  const renameDialogOpen = ref(false)
  const renamingPlanetId = ref<string | null>(null)
  const newPlanetName = ref('')

  // 判断是否为首页
  const isHomePage = computed(() => router.currentRoute.value.path === '/')

  // 定义 planet computed（需要在 watch 之前定义）
  const planet = computed(() => gameStore.currentPlanet)

  const offlinePending = computed(() => (factoryStore.offlineSeconds ?? 0) > 0)
  const immersive = computed(() => Boolean(gameStore.dayNightTheme && gameStore.player.backgroundEnabled))
  const gameDay = computed(() => Math.floor(factoryStore.lastTickAt / DAY_SECONDS) + 1)
  const isNightTime = computed(() => factoryStore.lastTickAt % DAY_SECONDS >= DAY_SECONDS - NIGHT_SECONDS)
  const gameClock = computed(() => {
    const phase = ((factoryStore.lastTickAt % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
    const totalMinutes = Math.floor((phase / DAY_SECONDS) * 24 * 60)
    const hours = Math.floor(totalMinutes / 60) % 24
    const minutes = totalMinutes % 60
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  })

  const RESERVE_IDS: MaterialId[] = ['coal', 'ironOre', 'copperOre', 'stone', 'uraniumOre', 'crudeOil']
  const planetReserves = computed(() =>
    RESERVE_IDS.map(id => {
      const current = factoryStore.factory.oreReserve?.[id] ?? 0
      const max = factoryStore.factory.oreReserveMax?.[id] ?? current
      return {
        id,
        name: MATERIALS[id]?.name ?? id,
        current,
        max,
        percent: max > 0 ? (current / max) * 100 : 0
      }
    })
  )
  const coalReserve = computed(() => factoryStore.factory.oreReserve?.coal ?? 0)
  const campaignBadge = computed(() =>
    factoryStore.campaignReady.filter(id => !factoryStore.campaignClaimed.includes(id)).length
  )
  const achievementBadge = computed(() => Math.max(0, factoryStore.achievements.length - (gameStore.achievementSeen ?? 0)))
  const progressTab = ref<'campaign' | 'achievements' | 'leaderboard'>('campaign')
  const progressBadge = computed(() => campaignBadge.value + achievementBadge.value)
  const progressTabs = computed(() => [
    { id: 'campaign' as const, label: '任务', icon: ScrollText, badge: campaignBadge.value || undefined },
    { id: 'achievements' as const, label: '成就', icon: Award, badge: achievementBadge.value || undefined },
    { id: 'leaderboard' as const, label: '排行', icon: Trophy, badge: undefined }
  ])
  const { activeId: floatingPanelId } = useFloatingPanel()
  const appUpdate = useAppUpdate()
  watch([floatingPanelId, progressTab], ([id, tab]) => {
    if (id === 'progress' && tab === 'achievements') gameStore.achievementSeen = factoryStore.achievements.length
  })
  watch(campaignBadge, (next, previous) => {
    if (next > previous) toast.info(`有 ${next} 个任务可以领取奖励`)
  })
  watch(
    () => factoryStore.market.notices?.length ?? 0,
    (next, previous) => {
      if (next <= previous) return
      const notice = factoryStore.market.notices?.[next - 1]
      if (notice) toast.warning(notice.text)
    }
  )
  watch(
    () => factoryStore.achievements.length,
    (next, previous) => {
      if (next <= previous) return
      for (const id of factoryStore.achievements.slice(previous)) {
        const achievement = ACHIEVEMENT_MAP[id]
        if (!achievement) continue
        toast.success(`成就达成：${achievement.name}`, {
          description: '奖励已发放',
          icon: componentToastIcon(Award)
        })
      }
    }
  )
  const navItems = computed(() => [
    { name: computed(() => t('nav.overview')), path: '/overview', icon: Home },    { name: computed(() => t('nav.base')), path: '/base', icon: Building2 },
    { name: computed(() => t('nav.galaxy')), path: '/galaxy', icon: Globe },
    { name: computed(() => t('nav.settings')), path: '/settings', icon: Settings }
  ])

  const handleNotification = (type: string, itemType: string, level?: number) => {
    const settings = gameStore.notificationSettings
    if (!settings) return

    // 检查主开关
    if (!settings.browser && !settings.inApp) return

    // 检查具体类型开关
    let typeKey: 'construction' | 'research'
    let title = ''
    let body = ''

    if (type === 'building') {
      typeKey = 'construction'
      const buildingType = itemType as BuildingType
      const name = BUILDINGS.value[buildingType]?.name || itemType
      title = t('notifications.constructionComplete')
      body = `${name} Lv ${level}`
    } else if (type === 'technology') {
      typeKey = 'research'
      const technologyType = itemType as TechnologyType
      const name = TECHNOLOGIES.value[technologyType]?.name || itemType
      title = t('notifications.researchComplete')
      body = `${name} Lv ${level}`
    } else {
      return
    }

    if (!settings.types[typeKey as keyof typeof settings.types]) return

    // 浏览器通知
    if (settings.browser && 'Notification' in window && Notification.permission === 'granted') {
      const shouldSuppress = settings.suppressInFocus && document.hasFocus()
      if (!shouldSuppress) {
        new Notification(title, { body, icon: LOGO_URL })
      }
    }

    // 页面内 toast 通知
    if (settings.inApp) {
      toast.success(title, { description: body })
    }
  }

  // 处理解锁通知
  const handleUnlockNotification = (unlockedItems: Array<{ type: 'building' | 'technology'; id: string; name: string }>) => {
    const settings = gameStore.notificationSettings
    if (!settings) return

    // 检查主开关和解锁类型开关
    if (!settings.browser && !settings.inApp) return
    if (!settings.types.unlock) return

    unlockedItems.forEach(item => {
      const title = t('notifications.newUnlock')
      const typeLabel = item.type === 'building' ? t('notifications.building') : t('notifications.technology')
      const body = `${typeLabel}: ${item.name}`

      // 浏览器通知
      if (settings.browser && 'Notification' in window && Notification.permission === 'granted') {
        const shouldSuppress = settings.suppressInFocus && document.hasFocus()
        if (!shouldSuppress) {
          new Notification(title, { body, icon: LOGO_URL })
        }
      }

      // 页面内 toast 通知
      if (settings.inApp) {
        toast.info(title, { description: body })
      }
    })
  }

  const handleConfirmDialogConfirm = () => {
    if (confirmDialogAction.value) {
      confirmDialogAction.value()
    }
    confirmDialogOpen.value = false
  }

  const initGame = async () => {
    // 联机模式下世界由服务器下发，本地不做任何初始化/迁移
    if (netStore.enabled) return
    const shouldInit = gameLogic.shouldInitializeGame(gameStore.player.planets)
    if (!shouldInit) {
      // 全量新存档：已有存档只做工厂状态规范化，不再迁移旧资源/建筑/战役
      normalizeFactoryAccount(gameStore.player.factory)
      return
    }
    gameStore.player = gameLogic.initializePlayer(gameStore.player.id, t('common.playerName'))
    const initialPlanet = planetLogic.createInitialPlanet(gameStore.player.id, t('planet.homePlanet'))
    gameStore.player.planets = [initialPlanet]
    gameStore.currentPlanetId = initialPlanet.id
  }

  // ============================================================
  // 无头世界 + 引擎驱动
  // ------------------------------------------------------------
  // 游戏推进逻辑已抽取到 src/core 下，浏览器与服务端共用同一套代码。
  // 这里把 Pinia 中的对象引用交给引擎，引擎的就地修改会直接触发响应式更新。
  // ============================================================
  const world = createGameWorld({
    player: gameStore.player,
    planets: universeStore.planets,
    debrisFields: universeStore.debrisFields,
    locale: gameStore.locale,
    gameSpeed: gameStore.gameSpeed
  })

  // 把 store 侧可能变化的字段同步进 World（引擎不直接读取 store）
  const syncWorldFromStores = () => {
    world.player = gameStore.player
    world.locale = gameStore.locale
    world.gameSpeed = gameStore.gameSpeed
  }

  // 引擎事件 → UI 呈现（浏览器通知 / 应用内 toast）
  const handleEngineEvent = (event: EngineEvent) => {
    switch (event.kind) {
      case 'queueComplete':
        handleNotification(event.category, event.itemType, event.level)
        break
      case 'unlocks':
        handleUnlockNotification(event.items)
        break
      case 'toast': {
        const message = t(event.messageKey, event.messageParams)
        const description = event.descriptionKey ? t(event.descriptionKey, event.descriptionParams) : undefined
        const options = description ? { description } : undefined
        if (event.variant === 'success') toast.success(message, options)
        else if (event.variant === 'error') toast.error(message, options)
        else if (event.variant === 'warning') toast.warning(message, options)
        else toast.info(message, options)
        break
      }
      case 'achievement': {
        const tierName = t(`achievements.tiers.${event.tier}`)
        const achievementName = t(`achievements.names.${event.id}`)
        toast.success(t('achievements.unlocked'), { description: `${achievementName} (${tierName})` })
        break
      }
      case 'factoryMaterials': {
        const summary = Object.entries(event.materials)
          .map(([id, n]) => `${id} ×${n}`)
          .join('、')
        toast.success(t('galaxyMap.poiReward'), { description: summary })
        break
      }
    }
  }

  const engineContext = createEngineContext({ t, emit: handleEngineEvent })

  // 注册运行时：视图层通过 dispatchCommand 发起操作，不再直接改 store
  setGameRuntime({ world, ctx: engineContext, sync: syncWorldFromStores })

  // 联机模式：引擎事件与命令拒绝都从这里回到 UI
  netStore.setHandlers({
    onEvent: handleEngineEvent,
    onReject: reason => toast.error(t(reason ?? 'errors.unknown')),
    onError: message => toast.error(message)
  })

  // 防止一次 tick 未结束时重入（战斗结算为异步）
  let isTicking = false

  /** 在线自动锈群攻击：默认 30 分钟，间隔可在设置中修改 */
  const maybeAutoWave = () => {
    if (gameStore.isPaused) return
    const intervalMinutes = Math.max(1, Math.min(1440, Number(gameStore.autoWaveIntervalMinutes) || 30))
    const now = Date.now()
    if (!gameStore.lastAutoWaveAt) {
      gameStore.lastAutoWaveAt = now
      return
    }
    if (now - gameStore.lastAutoWaveAt < intervalMinutes * 60_000) return
    if (factoryStore.wave.battle && !factoryStore.wave.battle.finished) return

    const wave = factoryStore.nextAutoWave()
    if (wave == null) {
      gameStore.lastAutoWaveAt = now
      return
    }
    gameStore.lastAutoWaveAt = now
    if (factoryStore.startWave(wave)) {
      toast.warning(t('settings.autoWaveAttack', { wave }))
    }
  }

  const updateGame = async () => {
    maybeAutoWave()
    // 联机模式下世界由服务器推进：本地只更新时间戳供 UI 倒计时使用
    if (netStore.enabled) {
      gameStore.gameTime = Date.now()
      return
    }
    if (gameStore.isPaused || isTicking) return
    isTicking = true
    try {
      const now = Date.now()
      gameStore.gameTime = now
      syncWorldFromStores()
      await tick(world, engineContext, now, 1)
      // 工厂已并入核心 tick；这里同步真实活跃时间，供离线结算判断
      factoryStore.touchActivity()
    } finally {
      isTicking = false
    }
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && !netStore.enabled) factoryStore.checkOffline()
  }

  // 启动游戏循环
  const startGameLoop = () => {
    if (gameStore.isPaused) return
    // 清理旧的定时器
    if (gameLoop.value) {
      clearInterval(gameLoop.value)
    }
    // 游戏循环固定为1秒，避免高倍速时的卡顿
    // gameSpeed 只作用于资源产出和时间消耗的倍率
    const interval = 1000
    // 启动新的游戏循环
    gameLoop.value = setInterval(() => {
      updateGame()
    }, interval)
  }

  // 停止游戏循环
  const stopGameLoop = () => {
    if (gameLoop.value) {
      clearInterval(gameLoop.value)
      gameLoop.value = null
    }
  }

  // 科乐美秘籍：上上下下左左右右BA
  const setupKonamiCode = () => {
    const konamiCode = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'b', 'a']
    let konamiIndex = 0
    const handleKeyDown = (event: KeyboardEvent) => {
      // 如果已经激活GM模式，直接返回
      if (gameStore.player.isGMEnabled) return
      // 联机模式下禁用秘籍（调试后门不能出现在线上环境）
      if (netStore.enabled) return

      const key = event.key.toLowerCase()
      // 检查是否匹配当前秘籍序列
      if (key === konamiCode[konamiIndex] || event.key === konamiCode[konamiIndex]) {
        konamiIndex++
        // 如果完成整个秘籍序列
        if (konamiIndex === konamiCode.length) {
          gameStore.player.isGMEnabled = true
          // 显示成功消息
          toast.success(t('common.gmModeActivated'))
          konamiIndex = 0
        }
      } else {
        // 如果按错了键，重置序列
        konamiIndex = 0
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    // 返回清理函数
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }

  // 打开重命名对话框
  const openRenameDialog = (planetId: string, currentName: string) => {
    renamingPlanetId.value = planetId
    newPlanetName.value = currentName
    renameDialogOpen.value = true
  }

  // 确认重命名
  const confirmRenamePlanet = () => {
    if (!renamingPlanetId.value || !newPlanetName.value.trim()) return

    // 必须走命令层：联机模式下直接改本地 store 会被服务端补丁覆盖
    const result = dispatchCommand({
      type: 'planet.rename',
      planetId: renamingPlanetId.value,
      name: newPlanetName.value.trim()
    })
    console.log('[rename] 提交结果', { online: netStore.isOnline, result })

    if (!result.ok) {
      toast.error(t(result.reason ?? 'errors.unknown'))
      return
    }

    renameDialogOpen.value = false
    renamingPlanetId.value = null
    newPlanetName.value = ''
  }

  // 切换到指定星球
  const switchToPlanet = (planetId: string) => {
    gameStore.currentPlanetId = planetId
    router.push('/overview')
  }

  const navigateTo = (path: string): void => {
    // 星系页是沉浸式全屏页面，点击入口时先收起菜单，再进入页面
    if (path === '/galaxy') sidebarOpen.value = false
    router.push(path)
  }

  // 切换侧边栏
  const toggleSidebar = () => {
    sidebarOpen.value = !sidebarOpen.value
  }

  // 处理侧边栏打开/关闭状态变化
  const handleSidebarOpenChange = (open: boolean) => {
    sidebarOpen.value = open
  }

  // 监听暂停状态变化
  watch(
    () => gameStore.isPaused,
    isPaused => {
      if (isPaused) {
        stopGameLoop()
      } else {
        startGameLoop()
      }
    }
  )

  // 初始化游戏
  onMounted(async () => {
    try {
      // 目前只维护简体中文
      gameStore.locale = 'zh-CN'

      // 联机模式：由服务器下发世界状态，跳过单机初始化（避免覆盖服务器数据）
      const online = netStore.init()
      if (!online) {
        await initGame()
      }

      // 单机模式启动前检查离线时长；联机模式由服务端统一快进
      if (!netStore.enabled) factoryStore.checkOffline()
      document.addEventListener('visibilitychange', handleVisibilityChange)

      // 启动游戏循环（联机模式下只更新时间戳，不推进世界）
      startGameLoop()
      // 检测站点是否部署了新构建（版本号或构建时间变化）
      appUpdate.start()
      // 启动科乐美秘籍监听
      konamiCleanup.value = setupKonamiCode()
    } catch (error) {
      console.error('Error during game initialization:', error)
      // 即使初始化失败，也尝试启动基本的游戏循环
      startGameLoop()
      appUpdate.start()
    }
  })

  // 清理定时器
  onUnmounted(() => {
    if (gameLoop.value) clearInterval(gameLoop.value)
    if (konamiCleanup.value) konamiCleanup.value()
    appUpdate.stop()
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })
</script>

<style scoped>
  /* 平滑滚动 */
  main {
    scroll-behavior: smooth;
  }
</style>
