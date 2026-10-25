<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare" class="pb-2">
      <div class="flex items-center justify-between gap-2">
        <CardTitle class="flex flex-wrap items-center gap-2 text-sm">
          <Flag class="h-4 w-4 text-primary" />战役任务
          <Badge variant="secondary" class="text-[10px]">第 {{ currentChapter }} 章 · {{ chapterName }}</Badge>
          <span class="text-xs font-normal text-muted-foreground">{{ claimedCount }} / 130 已领取</span>
        </CardTitle>
        <Button variant="ghost" size="sm" class="h-7 gap-1 px-2 text-xs" @click="open = !open">
          {{ open ? '收起' : '查看全图' }}
          <ChevronDown class="h-3.5 w-3.5 transition-transform" :class="open ? 'rotate-180' : ''" />
        </Button>
      </div>
    </CardHeader>

    <div v-if="bare" class="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
      <span>第 {{ currentChapter }} 章 · {{ chapterName }} · {{ claimedCount }} / 130 已领取</span>
      <Button variant="ghost" size="sm" class="h-6 gap-1 px-2 text-[11px]" @click="open = !open">
        {{ open ? '收起全图' : '查看全图' }}
        <ChevronDown class="h-3 w-3 transition-transform" :class="open ? 'rotate-180' : ''" />
      </Button>
    </div>

    <!-- 当前任务 -->
    <CardContent v-if="current" class="space-y-2" :class="bare ? 'p-0' : ''">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-xs font-medium text-muted-foreground">{{ current.id }}</span>
          <span class="text-sm font-medium">{{ current.name }}</span>
        </div>
        <Button v-if="statusOf(current) === 'ready'" size="sm" @click="claim(current.id)">领取奖励</Button>
      </div>
      <div v-if="guidance" class="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
        <Lock class="h-3.5 w-3.5 shrink-0" />
        <span class="min-w-0 flex-1">{{ guidance.text }}</span>
        <Button variant="outline" size="sm" class="h-6 shrink-0 px-2 text-[10px]" @click="router.push({ path: '/base', query: { tab: 'tech' } })">去科技</Button>
      </div>
      <div v-if="current.id === '1-4'" class="rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5 text-[11px] text-muted-foreground">
        红色科技包就是自动化包：用装配机消耗铁齿轮 + 铜板生产，研究电力系统前需要先备好。
      </div>
      <div class="space-y-1.5">
        <div>
          <div class="mb-0.5 flex justify-between text-[11px] text-muted-foreground">
            <span>主目标：{{ goalLabel(current.main) }}</span>
            <span class="tabular-nums">{{ statusOf(current) === 'ready' ? '已完成' : progressText(current.main) }}</span>
          </div>
          <Progress :model-value="statusOf(current) === 'ready' ? 100 : percentOf(current.main)" class="h-1.5" />
        </div>
        <div v-for="(g, i) in current.sub" :key="i" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" :class="statusOf(current) === 'ready' || met(g) ? 'text-muted-foreground line-through' : 'text-foreground'">
          <CheckCircle2 v-if="statusOf(current) === 'ready' || met(g)" class="h-3.5 w-3.5 text-primary" />
          <Circle v-else class="h-3.5 w-3.5 text-muted-foreground" />
          <span>子目标：{{ goalLabel(g) }} <span class="text-muted-foreground">· {{ goalProgressText(g) }}</span></span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span class="shrink-0">奖励</span>
        <template v-for="(r, i) in rewardLabels(current.reward)" :key="i">
          <Badge variant="outline" class="text-[10px]">{{ r }}</Badge>
        </template>
      </div>
    </CardContent>
    <CardContent v-else class="text-xs text-muted-foreground" :class="bare ? 'p-0' : ''">
      全部任务已完成
    </CardContent>

    <!-- 战役全图 -->
    <CardContent v-if="open" class="space-y-4 border-t pt-3">
      <div v-for="ch in chapters" :key="ch.number" :class="ch.number === currentChapter ? '' : 'opacity-80'">
        <div class="mb-1 flex items-center gap-2">
          <h4 class="text-sm font-medium">第 {{ ch.number }} 章 · {{ ch.name }}</h4>
          <span class="text-[11px] text-muted-foreground">{{ claimedIn(ch.number) }} / {{ ch.quests.length }}</span>
        </div>
        <div class="space-y-1">
          <div v-for="quest in ch.quests" :key="quest.id" class="flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5 text-xs">
            <span class="w-8 shrink-0 tabular-nums text-muted-foreground">{{ quest.id }}</span>
            <span class="min-w-0 flex-1 truncate font-medium" :class="statusOf(quest) === 'locked' ? 'text-muted-foreground' : ''">{{ quest.name }}</span>
            <span class="hidden truncate text-muted-foreground sm:inline">{{ goalLabel(quest.main) }}</span>
            <Badge :variant="statusVariant(statusOf(quest))" class="shrink-0 text-[10px]">{{ statusLabel(statusOf(quest)) }}</Badge>
            <Button v-if="statusOf(quest) === 'ready'" size="sm" class="h-6 px-2 text-[11px]" @click="claim(quest.id)">领取</Button>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref } from 'vue'
  import { useRouter } from 'vue-router'
  import { toast } from 'vue-sonner'
  import { CheckCircle2, ChevronDown, Circle, Flag, Lock } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
  import { Progress } from '@/components/ui/progress'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { CAMPAIGN_CHAPTERS, CAMPAIGN_QUESTS } from '@/config/factory/campaign'
  import { goalProgress, questStatus, isGoalMet, questGuidance, type QuestStatus } from '@/logic/factory/campaign'
  import { MATERIALS } from '@/config/factory/materials'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { TECH_MAP } from '@/config/factory/techs'
  import { RECIPE_MAP } from '@/config/factory/recipes'
  import type { CampaignGoal, CampaignQuest, CampaignReward, EquipmentId, PayloadId, SuitTier } from '@/types/factory'

  const store = useFactoryStore()
  const router = useRouter()
  withDefaults(defineProps<{ bare?: boolean }>(), { bare: false })
  const open = ref(false)
  // 产能窗口是普通对象（非响应式），用秒级 tick 驱动任务状态重算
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
  const claimedCount = computed(() => store.campaignClaimed.length)

  const chapters = CAMPAIGN_CHAPTERS

  function statusOf(quest: CampaignQuest): QuestStatus {
    void refresh.value
    return questStatus(quest, store.campaignContext, claimed.value)
  }

  const current = computed(() => {
    for (const q of CAMPAIGN_QUESTS) {
      const s = statusOf(q)
      if (s === 'active' || s === 'ready') return q
    }
    return null
  })

  const currentChapter = computed(() => current.value?.chapter ?? 1)
  const chapterName = computed(() => chapters.find(c => c.number === currentChapter.value)?.name ?? '')
  const guidance = computed(() => {
    void refresh.value
    return current.value ? questGuidance(current.value, store.campaignContext) : null
  })

  function claimedIn(chapter: number): number {
    return CAMPAIGN_QUESTS.filter(q => q.chapter === chapter && claimed.value.has(q.id)).length
  }

  function met(goal: CampaignGoal): boolean {
    void refresh.value
    return isGoalMet(goal, store.campaignContext)
  }

  function progressText(goal: CampaignGoal): string {
    void refresh.value
    const { current, target } = goalProgress(goal, store.campaignContext)
    if (goal.type === 'produce') return `${current.toFixed(2)} / ${target}/s`
    return `${formatNum(current)} / ${formatNum(target)}`
  }

  const highestWave = computed(() => {
    void refresh.value
    const counts = store.campaignContext.clearCounts
    return Math.max(0, ...Object.keys(counts).map(Number).filter(n => Number.isFinite(n) && (counts[n] ?? 0) > 0))
  })

  function goalProgressText(goal: CampaignGoal): string {
    void refresh.value
    const { current, target } = goalProgress(goal, store.campaignContext)
    if (goal.type === 'wave') {
      return `第 ${goal.target} 波已通关 ${Math.floor(current)} 次，最高通关第 ${highestWave.value} 波`
    }
    if (goal.type === 'research') return current >= 1 ? '已完成' : '未完成'
    if (goal.type === 'produce') return `当前 ${current.toFixed(2)} / ${target}/s`
    return `当前 ${formatNum(current)} / ${formatNum(target)}`
  }

  function percentOf(goal: CampaignGoal): number {
    void refresh.value
    const { current, target } = goalProgress(goal, store.campaignContext)
    return target > 0 ? Math.min(100, (current / target) * 100) : 0
  }

  function claim(id: string) {
    if (store.claimReward(id)) toast.success('奖励已领取')
  }

  const PAYLOAD_NAME: Record<PayloadId, string> = {
    seedPod: '种子舱',
    dataCore: '数据核心',
    industrialSeed: '工业种子',
    cargoPod: '物资舱',
    starChart: '星图阵列'
  }
  const EQUIPMENT_NAME: Record<EquipmentId, string> = {
    personalSolar: '太阳能板（个人）',
    personalBattery: '电池（个人）',
    exoskeleton: '外骨骼',
    personalRobot: '个人机器人',
    portableReactor: '便携核反应堆'
  }
  const SUIT_NAME: Record<SuitTier, string> = { basic: '基础工程服', reinforced: '强化工程服', modular: '模块化工程服' }

  function goalLabel(goal: CampaignGoal): string {
    const t = String(goal.target)
    switch (goal.type) {
      case 'produce':
        return `生产 ${t === 'automationPack' ? '红色科技包（装配机）' : (MATERIALS[t as keyof typeof MATERIALS]?.name ?? t)} 产能 ≥ ${goal.amount}/s`
      case 'building':
        return `建造 ${BUILDINGS[t as keyof typeof BUILDINGS]?.name ?? t} × ${goal.amount}`
      case 'buildingLevel':
        return `${BUILDINGS[t as keyof typeof BUILDINGS]?.name ?? t} 等级达到 Lv${goal.amount}`
      case 'buildingTotal':
        return `建筑实例总数达到 ${goal.amount}`
      case 'material':
        return `持有 ${MATERIALS[t as keyof typeof MATERIALS]?.name ?? t} ≥ ${formatNum(goal.amount)}`
      case 'payload':
        return `装载 ${PAYLOAD_NAME[t as PayloadId] ?? t} × ${goal.amount}`
      case 'ship':
        return `拥有 ${t} × ${goal.amount}`
      case 'research':
        return `完成「${TECH_MAP[t as keyof typeof TECH_MAP]?.name ?? t}」研究`
      case 'wave':
        return `通过防线战第 ${goal.target} 波（${goal.amount} 次）`
      case 'outpost':
        return `建立前哨 × ${goal.amount}`
      case 'powerMachine':
        return `安装 ${t === 'steamTurbine' ? '汽轮机' : '蒸汽机'} × ${goal.amount}`
      case 'routeCapacity':
        return `航线总运力 ≥ ${formatNum(goal.amount)}`
      case 'cycle':
        return `完成第 ${goal.amount} 周目`
      case 'launch':
        return `发射火箭 ≥ ${goal.amount}`
    }
  }

  function rewardLabels(reward: CampaignReward): string[] {
    const out: string[] = []
    for (const [k, v] of Object.entries(reward.materials ?? {})) out.push(`${MATERIALS[k as keyof typeof MATERIALS]?.name ?? k} ×${formatNum(v ?? 0)}`)
    for (const [k, v] of Object.entries(reward.payloads ?? {})) out.push(`${PAYLOAD_NAME[k as PayloadId]} ×${v ?? 0}`)
    for (const [k, v] of Object.entries(reward.equipment ?? {})) out.push(`${EQUIPMENT_NAME[k as EquipmentId]} ×${v ?? 0}`)
    for (const [k, v] of Object.entries(reward.ships ?? {})) out.push(`${k} ×${v ?? 0}`)
    for (const [k, v] of Object.entries(reward.buildings ?? {})) out.push(`${BUILDINGS[k as keyof typeof BUILDINGS]?.name ?? k} ×${v ?? 0}`)
    for (const [k, v] of Object.entries(reward.buildingLevels ?? {})) out.push(`${BUILDINGS[k as keyof typeof BUILDINGS]?.name ?? k} +${v ?? 0} 级`)
    if (reward.darkMatter) out.push(`暗物质 ×${reward.darkMatter}`)
    for (const r of reward.unlockRecipes ?? []) out.push(`解锁 ${RECIPE_MAP[r]?.name ?? r}`)
    for (const [k, v] of Object.entries(reward.recipeBonus ?? {})) out.push(`${RECIPE_MAP[k]?.name ?? k} +${Math.round((v ?? 0) * 100)}%`)
    if (reward.moduleSlotBonus) out.push(`模块槽位 +${reward.moduleSlotBonus}`)
    if (reward.suit) out.push(SUIT_NAME[reward.suit])
    return out
  }

  function statusLabel(s: QuestStatus): string {
    return { locked: '未解锁', active: '进行中', ready: '可领取', claimed: '已领取' }[s]
  }
  function statusVariant(s: QuestStatus): 'secondary' | 'destructive' | 'outline' | 'default' {
    if (s === 'ready') return 'default'
    if (s === 'claimed') return 'secondary'
    return 'outline'
  }
  function formatNum(n: number): string {
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    if (Number.isInteger(n)) return String(n)
    return n.toFixed(1)
  }
</script>
