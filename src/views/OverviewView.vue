<template>
  <div v-if="planet" class="w-full space-y-5 p-4 sm:p-6">
    <!-- 顶部总览 -->
    <section class="overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-sm sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="mb-1 flex items-center gap-2 text-[11px] uppercase tracking-widest text-muted-foreground">
            <Globe class="h-3.5 w-3.5 text-primary" />
            当前星球
          </div>
          <h1 class="truncate text-2xl font-bold tracking-tight sm:text-3xl">{{ planet.name }}</h1>
          <p class="mt-1 text-xs text-muted-foreground sm:text-sm">
            [{{ planet.position.galaxy }}:{{ planet.position.system }}:{{ planet.position.position }}]
            · 第 {{ store.cycle.cycle }} 周目
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" class="gap-1">
            <Calendar class="h-3.5 w-3.5" />第 {{ store.cycle.cycle }} 周目
          </Badge>
          <Badge variant="outline" class="gap-1">
            <Zap class="h-3.5 w-3.5 text-emerald-500" />电力 {{ formatPower(totalUsed) }} / {{ formatPower(totalInstalled) }}
          </Badge>
        </div>
      </div>

      <div class="mt-5 flex flex-wrap gap-2">
        <Button size="sm" @click="go('factory')">
          <Factory class="mr-1.5 h-4 w-4" />进入生产
        </Button>
        <Button size="sm" variant="outline" @click="go('tech')">
          <FlaskConical class="mr-1.5 h-4 w-4" />继续研究
        </Button>
        <Button size="sm" variant="outline" @click="go('combat')">
          <Swords class="mr-1.5 h-4 w-4" />前线
        </Button>
        <Button size="sm" variant="outline" @click="go('market')">
          <Store class="mr-1.5 h-4 w-4" />市场
        </Button>
      </div>
    </section>

    <!-- 关键指标 -->
    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Factory class="h-3.5 w-3.5" />工厂建筑</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ buildingCount }}</div>
        <div class="text-[10px] text-muted-foreground">{{ runningCount }} 座运行中</div>
      </div>
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><FlaskConical class="h-3.5 w-3.5" />科技</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ techCount }} <span class="text-xs font-normal text-muted-foreground">/ 42</span></div>
        <div class="text-[10px] text-muted-foreground">已完成研究</div>
      </div>
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Globe class="h-3.5 w-3.5" />前哨</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ store.outposts.length }}</div>
        <div class="text-[10px] text-muted-foreground">已建立殖民地</div>
      </div>
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Ship class="h-3.5 w-3.5" />舰船池</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ shipsTotal }}</div>
        <div class="text-[10px] text-muted-foreground">可用舰船</div>
      </div>
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Rocket class="h-3.5 w-3.5" />累计发射</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ store.cycle.launchCount }}</div>
        <div class="text-[10px] text-muted-foreground">火箭发射次数</div>
      </div>
      <div class="rounded-xl border bg-card p-3 shadow-sm">
        <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Trophy class="h-3.5 w-3.5" />成就</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">{{ achievementCount }}</div>
        <div class="text-[10px] text-muted-foreground">/ {{ ACHIEVEMENTS.length }} 已解锁</div>
      </div>
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <!-- 当前目标 -->
      <Card class="xl:col-span-2">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center justify-between gap-2 text-base">
            <span class="flex items-center gap-2"><Target class="h-5 w-5 text-primary" />当前目标</span>
            <Badge v-if="currentQuest" variant="outline" class="text-[10px]">{{ currentQuest.id }}</Badge>
          </CardTitle>
          <CardDescription class="text-xs">主线任务会自动推进；完成主目标与全部子目标后即可领取奖励。</CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <template v-if="currentQuest">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="text-sm font-semibold">{{ currentQuest.name }}</div>
              <div class="flex items-center gap-2">
                <Badge :variant="currentStatus === 'ready' ? 'default' : 'secondary'" class="text-[10px]">
                  {{ currentStatus === 'ready' ? '可领取' : '进行中' }}
                </Badge>
                <Button v-if="currentStatus === 'ready'" size="sm" @click="claimCurrent">领取奖励</Button>
              </div>
            </div>
            <div v-if="guidance" class="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
              <Lock class="h-3.5 w-3.5 shrink-0" />
              <span class="min-w-0 flex-1">{{ guidance.text }}</span>
              <Button variant="outline" size="sm" class="h-6 shrink-0 px-2 text-[10px]" @click="go('tech')">去科技</Button>
            </div>
            <div v-if="currentQuest.id === '1-4'" class="rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5 text-[11px] text-muted-foreground">
              红色科技包就是自动化包：用装配机消耗铁齿轮 + 铜板生产，研究电力系统前需要先备好。
            </div>
            <div>
              <div class="mb-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
                <span>主目标：{{ goalLabel(currentQuest.main) }}</span>
                <span class="tabular-nums">{{ currentStatus === 'ready' ? '已完成' : progressText }}</span>
              </div>
              <Progress :model-value="currentPercent" class="h-2" />
            </div>
            <div v-if="currentQuest.sub.length" class="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
              <span v-for="(goal, index) in currentQuest.sub" :key="index" class="flex items-center gap-1">
                <CheckCircle2 v-if="currentStatus === 'ready' || isGoalMet(goal, store.campaignContext)" class="h-3.5 w-3.5 text-primary" />
                <Circle v-else class="h-3.5 w-3.5 text-muted-foreground" />
                {{ goalLabel(goal) }} <span class="text-muted-foreground">· {{ goalProgressText(goal) }}</span>
              </span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <span class="text-[11px] text-muted-foreground">奖励</span>
              <Badge v-for="(reward, index) in rewardLabels(currentQuest.reward)" :key="index" variant="outline" class="text-[10px]">{{ reward }}</Badge>
            </div>
          </template>
          <div v-else class="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
            全部主线任务已完成
          </div>
        </CardContent>
      </Card>

      <!-- 资源速览 -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><Boxes class="h-5 w-5 text-primary" />资源速览</CardTitle>
          <CardDescription class="text-xs">基础材料库存与当前市场价</CardDescription>
        </CardHeader>
        <CardContent class="space-y-2">
          <div v-for="id in snapshotMaterials" :key="id" class="flex items-center gap-2 rounded-md border p-2">
            <FactoryIcon :id="id" size="md" />
            <div class="min-w-0 flex-1">
              <div class="truncate text-xs font-medium">{{ MATERIALS[id].name }}</div>
              <div class="text-[10px] text-muted-foreground">市场价 {{ store.priceOf(id).toFixed(2) }}</div>
            </div>
            <div class="text-sm font-semibold tabular-nums">{{ formatNumber(store.factory.stock[id] ?? 0) }}</div>
          </div>
          <Button variant="outline" size="sm" class="w-full" @click="go('market')">打开市场</Button>
        </CardContent>
      </Card>
    </div>

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <!-- 生产 -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><Gauge class="h-5 w-5 text-primary" />生产状态</CardTitle>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="rounded-md border bg-muted/30 p-2">
            <div class="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>电力来源</span>
              <span class="tabular-nums">已用 / 装机</span>
            </div>
            <div class="space-y-1">
              <div v-for="tag in powerTags" :key="tag.key" class="flex items-center gap-1.5 text-xs">
                <Zap class="h-3.5 w-3.5" :class="tag.color" />
                <span class="text-muted-foreground">{{ tag.label }}</span>
                <span class="ml-auto font-medium tabular-nums">{{ formatPower(tag.used) }} / {{ formatPower(tag.installed) }}</span>
              </div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">运行建筑</div>
              <div class="font-semibold tabular-nums">{{ runningCount }} / {{ buildingCount }}</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">仓储上限</div>
              <div class="font-semibold tabular-nums">{{ formatNumber(storage) }}</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">前哨运力</div>
              <div class="font-semibold tabular-nums">{{ formatNumber(routeCapacity) }}</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">科技完成</div>
              <div class="font-semibold tabular-nums">{{ techCount }} / 42</div>
            </div>
          </div>
          <Button variant="outline" size="sm" class="w-full" @click="go('factory')">进入生产</Button>
        </CardContent>
      </Card>

      <!-- 战斗 -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><Swords class="h-5 w-5 text-primary" />前线与波次</CardTitle>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">累计清波</div>
              <div class="font-semibold tabular-nums">{{ waveClears }}</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">舰船池</div>
              <div class="font-semibold tabular-nums">{{ shipsTotal }}</div>
            </div>
          </div>
          <div class="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
            <template v-if="store.wave.battle">战斗进行中 · 波次 {{ store.wave.battle.wave }}</template>
            <template v-else-if="store.wave.lastResult">
              最近战报：第 {{ store.wave.lastResult.wave }} 波 {{ store.wave.lastResult.won ? '胜利' : '失败' }}
            </template>
            <template v-else>暂无战斗记录</template>
          </div>
          <Button variant="outline" size="sm" class="w-full" @click="go('combat')">前往前线</Button>
        </CardContent>
      </Card>

      <!-- 市场 -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><Store class="h-5 w-5 text-primary" />市场与声望</CardTitle>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">星币</div>
              <div class="font-semibold tabular-nums">{{ formatNumber(store.market.credit) }}</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">手续费</div>
              <div class="font-semibold tabular-nums">{{ (store.feeRate * 100).toFixed(1) }}%</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">矿业公会声望</div>
              <div class="font-semibold tabular-nums">{{ Math.floor(store.market.minersGuildRep) }} / 1000</div>
            </div>
            <div class="rounded-md bg-muted/50 p-2">
              <div class="text-[10px] text-muted-foreground">暗物质</div>
              <div class="font-semibold tabular-nums">{{ formatNumber(store.darkMatter) }}</div>
            </div>
          </div>
          <Button variant="outline" size="sm" class="w-full" @click="go('market')">进入市场</Button>
        </CardContent>
      </Card>
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
      <!-- 成就 -->
      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><Trophy class="h-5 w-5 text-primary" />成就进度</CardTitle>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="flex items-center justify-between text-xs">
            <span class="text-muted-foreground">已解锁</span>
            <span class="font-medium tabular-nums">{{ achievementCount }} / {{ ACHIEVEMENTS.length }}</span>
          </div>
          <Progress :model-value="achievementPercent" class="h-1.5" />
          <div v-if="nextAchievements.length" class="space-y-1.5">
            <div v-for="achievement in nextAchievements" :key="achievement.id" class="flex items-center gap-2 text-xs">
              <Circle class="h-3 w-3 shrink-0 text-muted-foreground" />
              <span class="truncate">{{ achievement.name }}</span>
              <span class="ml-auto shrink-0 text-[10px] text-muted-foreground">{{ achievement.desc }}</span>
            </div>
          </div>
          <div v-else class="text-xs text-muted-foreground">全部成就已解锁</div>
        </CardContent>
      </Card>

      <!-- 快捷入口 -->
      <Card class="xl:col-span-2">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center gap-2 text-base"><LayoutGrid class="h-5 w-5 text-primary" />快捷入口</CardTitle>
          <CardDescription class="text-xs">常用功能一键到达</CardDescription>
        </CardHeader>
        <CardContent>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <button
              v-for="entry in quickEntries"
              :key="entry.tab"
              type="button"
              class="group flex items-center gap-2 rounded-lg border p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
              @click="go(entry.tab)"
            >
              <component :is="entry.icon" class="h-5 w-5 shrink-0 text-primary" />
              <span class="min-w-0 flex-1">
                <span class="block text-xs font-medium">{{ entry.label }}</span>
                <span class="block truncate text-[10px] text-muted-foreground">{{ entry.desc }}</span>
              </span>
              <ChevronRight class="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref, type Component } from 'vue'
  import { useRouter } from 'vue-router'
  import { toast } from 'vue-sonner'
  import {
    Boxes,
    Calendar,
    CheckCircle2,
    ChevronRight,
    Circle,
    Factory,
    FlaskConical,
    Gauge,
    Globe,
    LayoutGrid,
    Lock,
    Rocket,
    Ship,
    Store,
    Swords,
    Target,
    Trophy,
    Zap
  } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Progress } from '@/components/ui/progress'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useGameStore } from '@/stores/gameStore'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { ACHIEVEMENTS } from '@/config/factory/achievements'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { CAMPAIGN_QUESTS } from '@/config/factory/campaign'
  import { MATERIALS } from '@/config/factory/materials'
  import { TECH_MAP } from '@/config/factory/techs'
  import { goalProgress, isGoalMet, questGuidance, questStatus, type QuestStatus } from '@/logic/factory/campaign'
  import { storageCap } from '@/logic/factory/engine'
  import { formatNumber } from '@/utils/format'
  import type { CampaignGoal, CampaignQuest, MaterialId, PayloadId } from '@/types/factory'

  const gameStore = useGameStore()
  const store = useFactoryStore()
  const router = useRouter()

  const planet = computed(() => gameStore.currentPlanet)
  const snapshotMaterials: MaterialId[] = ['ironPlate', 'copperPlate', 'steel', 'circuit', 'plastic', 'sulfuricAcid', 'battery', 'rocketPart']

  const powerTags = computed(() => {
    const stats = store.factory.powerStats
    return [
      { key: 'thermal', label: '火电', color: 'text-orange-500', ...(stats?.thermal ?? { installed: 0, available: 0, used: 0 }) },
      { key: 'solar', label: '光电', color: 'text-yellow-500', ...(stats?.solar ?? { installed: 0, available: 0, used: 0 }) },
      { key: 'nuclear', label: '核电', color: 'text-emerald-500', ...(stats?.nuclear ?? { installed: 0, available: 0, used: 0 }) }
    ]
  })
  const totalInstalled = computed(() => powerTags.value.reduce((sum, tag) => sum + tag.installed, 0))
  const totalUsed = computed(() => powerTags.value.reduce((sum, tag) => sum + tag.used, 0))
  function formatPower(value: number): string {
    if (value >= 1000) {
      const mw = value / 1000
      return `${mw >= 100 ? mw.toFixed(0) : mw.toFixed(1)}MW`
    }
    return `${Math.round(value)}kW`
  }
  const buildingCount = computed(() => store.factory.buildings.length)
  const runningCount = computed(() => store.factory.buildings.filter(building => building.enabled).length)
  const techCount = computed(() => store.factory.techs.length)
  const shipsTotal = computed(() => Object.values(store.ships).reduce((sum, count) => sum + (count ?? 0), 0))
  const storage = computed(() => storageCap(store.factory))
  const routeCapacity = computed(() => store.outposts.reduce((sum, outpost) => sum + outpost.cargo, 0))
  const waveClears = computed(() => Object.values(store.wave.clearCounts).reduce((sum, count) => sum + (count ?? 0), 0))
  const achievementCount = computed(() => store.achievements.length)
  const achievementPercent = computed(() => (achievementCount.value / ACHIEVEMENTS.length) * 100)
  const nextAchievements = computed(() => {
    const unlocked = new Set(store.achievements)
    return ACHIEVEMENTS.filter(achievement => !unlocked.has(achievement.id)).slice(0, 3)
  })

  // 产能窗口不是响应式对象，用秒级刷新驱动任务进度
  const refresh = ref(0)
  let refreshTimer: ReturnType<typeof setInterval> | null = null
  onMounted(() => {
    refreshTimer = setInterval(() => {
      refresh.value += 1
    }, 1000)
  })
  onUnmounted(() => {
    if (refreshTimer) clearInterval(refreshTimer)
  })

  const claimed = computed(() => new Set(store.campaignClaimed))
  const currentQuest = computed<CampaignQuest | null>(() => {
    void refresh.value
    for (const quest of CAMPAIGN_QUESTS) {
      const status = questStatus(quest, store.campaignContext, claimed.value)
      if (status === 'active' || status === 'ready') return quest
    }
    return null
  })
  const currentStatus = computed<QuestStatus>(() => {
    void refresh.value
    if (!currentQuest.value) return 'claimed'
    return questStatus(currentQuest.value, store.campaignContext, claimed.value)
  })
  const guidance = computed(() => {
    void refresh.value
    return currentQuest.value ? questGuidance(currentQuest.value, store.campaignContext) : null
  })
  const currentProgress = computed(() => {
    void refresh.value
    if (!currentQuest.value) return { current: 0, target: 0 }
    return goalProgress(currentQuest.value.main, store.campaignContext)
  })
  const currentPercent = computed(() => {
    if (currentStatus.value === 'ready') return 100
    return currentProgress.value.target > 0 ? Math.min(100, (currentProgress.value.current / currentProgress.value.target) * 100) : 0
  })
  const progressText = computed(() => {
    const { current, target } = currentProgress.value
    if (currentQuest.value?.main.type === 'produce') return `${current.toFixed(2)} / ${target}/s`
    return `${formatNumber(current)} / ${formatNumber(target)}`
  })
  const highestWave = computed(() => {
    void refresh.value
    const counts = store.campaignContext.clearCounts
    return Math.max(0, ...Object.keys(counts).map(Number).filter(n => Number.isFinite(n) && (counts[n] ?? 0) > 0))
  })
  function goalProgressText(goal: CampaignGoal): string {
    void refresh.value
    const { current, target } = goalProgress(goal, store.campaignContext)
    if (goal.type === 'wave') return `第 ${goal.target} 波已通关 ${Math.floor(current)} 次，最高通关第 ${highestWave.value} 波`
    if (goal.type === 'research') return current >= 1 ? '已完成' : '未完成'
    if (goal.type === 'produce') return `当前 ${current.toFixed(2)} / ${target}/s`
    return `当前 ${formatNumber(current)} / ${formatNumber(target)}`
  }

  function claimCurrent(): void {
    if (!currentQuest.value) return
    if (store.claimReward(currentQuest.value.id)) {
      toast.success('任务奖励已领取')
      refresh.value += 1
    }
  }

  const PAYLOAD_NAME: Record<PayloadId, string> = {
    seedPod: '种子舱',
    dataCore: '数据核心',
    industrialSeed: '工业种子',
    cargoPod: '物资舱',
    starChart: '星图阵列'
  }

  function goalLabel(goal: CampaignGoal): string {
    const target = String(goal.target)
    switch (goal.type) {
      case 'produce':
        return `生产 ${target === 'automationPack' ? '红色科技包（装配机）' : (MATERIALS[target as MaterialId]?.name ?? target)} 产能 ≥ ${goal.amount}/s`
      case 'building':
        return `建造 ${BUILDINGS[target as keyof typeof BUILDINGS]?.name ?? target} × ${goal.amount}`
      case 'buildingLevel':
        return `${BUILDINGS[target as keyof typeof BUILDINGS]?.name ?? target} 等级达到 Lv${goal.amount}`
      case 'buildingTotal':
        return `建筑实例总数达到 ${goal.amount}`
      case 'material':
        return `持有 ${MATERIALS[target as MaterialId]?.name ?? target} ≥ ${goal.amount}`
      case 'payload':
        return `装载 ${PAYLOAD_NAME[target as PayloadId] ?? target} × ${goal.amount}`
      case 'ship':
        return `拥有 ${target} × ${goal.amount}`
      case 'research':
        return `完成「${TECH_MAP[target as keyof typeof TECH_MAP]?.name ?? target}」研究`
      case 'wave':
        return `通过防线战第 ${goal.target} 波（${goal.amount} 次）`
      case 'outpost':
        return `建立前哨 × ${goal.amount}`
      case 'powerMachine':
        return `安装 ${target === 'steamTurbine' ? '汽轮机' : '蒸汽机'} × ${goal.amount}`
      case 'routeCapacity':
        return `航线总运力 ≥ ${goal.amount}`
      case 'cycle':
        return `完成第 ${goal.amount} 周目`
      case 'launch':
        return `发射火箭 ≥ ${goal.amount}`
      default:
        return `${target} ≥ ${goal.amount}`
    }
  }

  function rewardLabels(reward: CampaignQuest['reward']): string[] {
    const labels: string[] = []
    if (reward.materials) labels.push(...Object.entries(reward.materials).map(([id, amount]) => `${MATERIALS[id as MaterialId]?.name ?? id} ×${amount}`))
    if (reward.buildings) labels.push(...Object.entries(reward.buildings).map(([id, count]) => `${BUILDINGS[id as keyof typeof BUILDINGS]?.name ?? id} ×${count}`))
    if (reward.buildingLevels) labels.push(...Object.entries(reward.buildingLevels).map(([id, levels]) => `${BUILDINGS[id as keyof typeof BUILDINGS]?.name ?? id} +${levels}级`))
    if (reward.unlockRecipes) labels.push(`解锁配方 ×${reward.unlockRecipes.length}`)
    if (reward.darkMatter) labels.push(`暗物质 ×${reward.darkMatter}`)
    if (reward.ships) labels.push(...Object.entries(reward.ships).map(([id, count]) => `${id} ×${count}`))
    if (reward.payloads) labels.push(`载荷 ×${Object.values(reward.payloads).reduce((sum, count) => sum + (count ?? 0), 0)}`)
    if (reward.equipment) labels.push(`装备 ×${Object.values(reward.equipment).reduce((sum, count) => sum + (count ?? 0), 0)}`)
    if (reward.recipeBonus) labels.push('配方加成')
    if (reward.moduleSlotBonus) labels.push(`模块槽 +${reward.moduleSlotBonus}`)
    if (reward.suit) labels.push('工程服')
    return labels
  }

  function go(tab: 'factory' | 'tech' | 'combat' | 'outpost' | 'market' | 'launch'): void {
    void router.push({ path: '/base', query: { tab } })
  }

  const quickEntries: Array<{ tab: 'factory' | 'tech' | 'combat' | 'outpost' | 'market' | 'launch'; label: string; desc: string; icon: Component }> = [
    { tab: 'factory', label: '生产', desc: '建筑与配方', icon: Factory },
    { tab: 'tech', label: '科技', desc: '研究树', icon: FlaskConical },
    { tab: 'combat', label: '前线', desc: '波次与战斗', icon: Swords },
    { tab: 'outpost', label: '前哨', desc: '殖民地与运力', icon: Globe },
    { tab: 'market', label: '市场', desc: '买卖与挂单', icon: Store },
    { tab: 'launch', label: '发射', desc: '火箭与周目', icon: Rocket }
  ]
</script>
