<template>
  <div class="fixed inset-0 z-[45] overflow-hidden bg-background" @contextmenu.prevent="closeFocus">
    <Galaxy25DMap
      ref="mapRef"
      :view="mapView"
      :galaxy="currentGalaxy"
      :system="currentSystem"
      :slots="systemSlots"
      :focused-slot-position="focusKind === 'planet' ? selectedSlotPosition : null"
      :selected-planet-id="focusKind === 'planet' ? selectedSlot?.planet?.id ?? null : null"
      :selected-system-id="focusKind === 'system' ? selectedSystemId : null"
      :selected-region="focusKind === 'region' ? selectedRegion : null"
      @select-slot="onSelectSlot"
      @select-system="onSelectSystem"
      @select-region="onSelectRegion"
      @exit-focus="closeFocus"
    />

    <!-- 沉浸式顶部渐隐层 -->
    <div class="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
    <div class="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/60 to-transparent" />

    <!-- 左上：返回 + 位置 -->
    <div class="absolute left-4 top-4 z-20 flex items-center gap-3 sm:left-6 sm:top-6">
      <Button
        size="icon"
        variant="ghost"
        class="h-9 w-9 border border-white/15 bg-black/30 text-white backdrop-blur hover:bg-black/50 hover:text-white"
        :title="t('nav.overview')"
        @click="exitGalaxy"
      >
        <ArrowLeft class="h-4 w-4" />
      </Button>
      <div class="hidden min-w-0 text-white drop-shadow sm:block">
        <div class="truncate text-sm font-semibold sm:text-base">{{ t('galaxyView.title') }}</div>
        <div class="truncate text-[10px] text-white/65 sm:text-xs">
          {{ generateGalaxyName(currentCycle) }} · [{{ currentGalaxy }}:{{ currentSystem }}] · {{ currentRegionName }}
        </div>
      </div>
    </div>

    <!-- 顶部中央：三级视图切换 -->
    <div class="absolute left-1/2 top-4 z-20 -translate-x-1/2 sm:top-6">
      <div class="flex items-center gap-1 rounded-full border border-white/15 bg-black/35 p-1 shadow-2xl backdrop-blur-md">
        <button
          v-for="view in viewTabs"
          :key="view.key"
          type="button"
          :title="t(view.labelKey)"
          :aria-label="t(view.labelKey)"
          class="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-all sm:px-4 sm:py-2 sm:text-xs"
          :class="
            mapView === view.key
              ? 'bg-white/90 text-slate-950 shadow-md'
              : 'text-white/70 hover:bg-white/10 hover:text-white'
          "
          @click="setView(view.key)"
        >
          <component :is="view.icon" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span class="hidden xs:inline sm:inline">{{ t(view.labelKey) }}</span>
        </button>
      </div>
    </div>

    <!-- 右上：缩放与重置 -->
    <div class="absolute right-4 top-4 z-20 flex gap-1.5 sm:right-6 sm:top-6">
      <Button size="icon" variant="ghost" class="h-8 w-8 border border-white/15 bg-black/30 text-white backdrop-blur hover:bg-black/50 hover:text-white" @click="mapRef?.zoomIn()">
        <Plus class="h-4 w-4" />
      </Button>
      <Button size="icon" variant="ghost" class="h-8 w-8 border border-white/15 bg-black/30 text-white backdrop-blur hover:bg-black/50 hover:text-white" @click="mapRef?.zoomOut()">
        <Minus class="h-4 w-4" />
      </Button>
      <Button size="icon" variant="ghost" class="h-8 w-8 border border-white/15 bg-black/30 text-white backdrop-blur hover:bg-black/50 hover:text-white" @click="mapRef?.resetView()">
        <Maximize2 class="h-4 w-4" />
      </Button>
    </div>

    <!-- 底部提示与图例 -->
    <div class="pointer-events-none absolute bottom-4 left-4 z-20 hidden items-center gap-4 text-[10px] text-white/55 sm:flex">
      <span class="flex items-center gap-1.5"><span class="h-1.5 w-1.5 rounded-full bg-blue-400" />{{ t('galaxyMap.legendOwn') }}</span>
      <span class="flex items-center gap-1.5"><span class="h-1.5 w-1.5 rounded-full bg-amber-400" />{{ t('galaxyMap.signal') }}</span>
      <span class="flex items-center gap-1.5"><span class="h-1.5 w-1.5 rounded-full bg-cyan-300" />{{ t('galaxyMap.legendScanned') }}</span>
      <span class="text-white/35">·</span>
      <span>{{ t('galaxyMap.rightClickHint') }}</span>
    </div>

    <!-- 聚焦后的上下文面板：渐显，不占固定布局 -->
    <Transition name="galaxy-panel">
      <aside
        v-if="contextOpen"
        class="absolute z-30 overflow-hidden rounded-2xl border border-white/15 bg-background/80 shadow-2xl backdrop-blur-xl
          inset-x-3 bottom-3 max-h-[45vh]
          sm:inset-x-auto sm:right-4 sm:top-20 sm:bottom-auto sm:w-[380px] sm:max-h-[calc(100vh-7rem)]
          lg:right-6 lg:top-24 lg:max-h-[calc(100vh-8rem)]"
      >
        <div class="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div class="truncate text-sm font-semibold">
            {{ mapView === 'system' ? slotDisplayName : mapView === 'region' ? selectedSystemName : selectedRegionInfo ? regionName(selectedRegionInfo) : '' }}
          </div>
          <Button size="icon" variant="ghost" class="h-7 w-7" :title="t('common.close')" @click="closeFocus">
            <X class="h-4 w-4" />
          </Button>
        </div>
        <div class="max-h-[calc(45vh-3rem)] space-y-3 overflow-y-auto p-3 sm:max-h-[calc(100vh-11rem)]">
        <!-- 恒星系视图：选中轨道/星球 -->
        <Card v-if="mapView === 'system'">
          <CardHeader class="pb-2">
            <CardTitle class="flex items-center justify-between gap-2 text-base">
              <span class="flex items-center gap-2">
                <Orbit class="h-4 w-4 text-primary" />
                {{ t('galaxyMap.systemView') }}
              </span>
              <Badge variant="secondary" class="text-[10px]">{{ currentSystemLabel }}</Badge>
            </CardTitle>
            <CardDescription class="text-xs">
              {{ systemScan ? t('galaxyMap.scanned') : t('galaxyMap.unscanned') }} · {{ t('galaxyView.totalPositions') }}
            </CardDescription>
          </CardHeader>
          <CardContent v-if="selectedSlot" class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="truncate text-sm font-semibold">
                  {{ slotDisplayName }}
                </div>
                <div class="text-[11px] text-muted-foreground">
                  {{ t('galaxyMap.orbit') }} {{ selectedSlot.position }} · {{ formatCoords({ galaxy: currentGalaxy, system: currentSystem, position: selectedSlot.position }) }}
                </div>
              </div>
              <Badge v-if="selectedSlot.planet" :variant="slotOwnerBadgeVariant" class="shrink-0 text-[10px]">
                {{ slotOwnerLabel }}
              </Badge>
            </div>

            <div v-if="selectedSlot.planet" class="grid grid-cols-2 gap-2 text-xs">
              <div class="rounded-lg bg-muted/50 p-2">
                <div class="text-muted-foreground">{{ t('galaxyMap.planet') }}</div>
                <div class="truncate font-medium">{{ slotDisplayName }}</div>
              </div>
              <div class="rounded-lg bg-muted/50 p-2">
                <div class="text-muted-foreground">{{ t('galaxyMap.scanStatus') }}</div>
                <div class="font-medium">{{ systemScan ? t('galaxyMap.scanned') : t('galaxyMap.unscanned') }}</div>
              </div>
              <div v-if="slotOreDeposits" class="col-span-2 rounded-lg bg-muted/50 p-2">
                <div class="mb-1 text-muted-foreground">{{ t('galaxyView.oreDeposits') }}</div>
                <div class="flex flex-wrap gap-x-3 gap-y-0.5 font-medium">
                  <span class="inline-flex items-center gap-1">
                    <ResourceIcon type="metal" size="sm" />{{ formatDepositShort(slotOreDeposits.metal) }}
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <ResourceIcon type="crystal" size="sm" />{{ formatDepositShort(slotOreDeposits.crystal) }}
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <ResourceIcon type="deuterium" size="sm" />{{ formatDepositShort(slotOreDeposits.deuterium) }}
                  </span>
                </div>
              </div>
            </div>

            <Button
              v-if="!systemScan"
              variant="outline"
              class="w-full"
              :disabled="scanInFlight"
              @click="scanSelectedSystem"
            >
              <Radar class="mr-2 h-4 w-4" />{{ t('galaxyMap.scan') }} {{ t('galaxyMap.system') }}
            </Button>

            <div class="grid grid-cols-2 gap-2">
              <Button v-if="isOwnPlanet(selectedSlot.planet)" class="col-span-2" @click="switchToPlanet(selectedSlot.planet!.id)">
                <Home class="mr-2 h-4 w-4" />
                {{ t('galaxyMap.goToPlanet') }}
              </Button>
              <Button v-if="selectedSlot.moon" variant="outline" class="col-span-2" @click="switchToPlanet(selectedSlot.moon.id)">
                <Moon class="mr-2 h-4 w-4" />{{ t('galaxyMap.goToMoon') }}
              </Button>
            </div>
          </CardContent>
          <CardContent v-else class="py-6 text-center text-xs text-muted-foreground">
            {{ t('galaxyMap.selectHint') }}
          </CardContent>
        </Card>

        <!-- 星系级视图：选中恒星系 -->
        <Card v-else-if="mapView === 'region'">
          <CardHeader class="pb-2">
            <CardTitle class="flex items-center justify-between gap-2 text-base">
              <span class="flex items-center gap-2"><Orbit class="h-4 w-4 text-primary" />{{ t('galaxyMap.regionView') }}</span>
              <Badge variant="secondary" class="text-[10px]">{{ currentRegionName }}</Badge>
            </CardTitle>
            <CardDescription class="text-xs">{{ t('galaxyMap.regionHint') }}</CardDescription>
          </CardHeader>
          <CardContent v-if="selectedSystem" class="space-y-3">
            <div>
              <div class="text-sm font-semibold">{{ selectedSystemName }}</div>
              <div class="text-[11px] text-muted-foreground">
                [{{ selectedSystem.galaxy }}:{{ selectedSystem.index }}] · {{ t(`galaxy.economy.${selectedSystem.economy}`) }}
              </div>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <Badge variant="outline" class="text-[10px]">{{ t('galaxyMap.danger') }} {{ selectedSystem.danger }}</Badge>
              <Badge variant="outline" class="text-[10px]">{{ t('galaxyMap.wealth') }} {{ selectedSystem.wealth }}</Badge>
              <Badge v-if="selectedSystem.hasStation" variant="secondary" class="text-[10px]">{{ t('galaxyMap.station') }}</Badge>
              <Badge :variant="selectedSystemScan ? 'default' : 'outline'" class="text-[10px]">
                {{ selectedSystemScan ? t('galaxyMap.scanned') : t('galaxyMap.unscanned') }}
              </Badge>
            </div>

            <div class="space-y-1 rounded-lg bg-muted/50 p-2 text-xs">
              <div v-if="selectedGate" class="flex justify-between gap-2">
                <span class="text-muted-foreground">{{ t('galaxyMap.gate') }}</span>
                <span>{{ selectedGate.owner === 'neutral' ? t('galaxyMap.neutral') : selectedGate.owner }} · {{ selectedGate.toll }}</span>
              </div>
              <div v-if="selectedSignal" class="space-y-1 rounded-lg bg-muted/50 p-2 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-muted-foreground">
                    {{ t('galaxyMap.signal') }} · {{ signalKindLabel(selectedSignal.kind) }}
                  </span>
                  <Button
                    v-if="selectedSignal.kind === 'wormhole'"
                    size="sm"
                    variant="outline"
                    class="h-6 px-2 text-[10px]"
                    @click="handleSignal"
                  >
                    {{ t('galaxyMap.warp') }}
                  </Button>
                  <Button
                    v-else-if="selectedSignal.kind === 'derelict' || selectedSignal.kind === 'ruin'"
                    size="sm"
                    variant="outline"
                    class="h-6 px-2 text-[10px]"
                    :disabled="signalClaimed"
                    @click="handleSignal"
                  >
                    {{ signalClaimed ? t('galaxyMap.cleared') : t('galaxyMap.collect') }}
                  </Button>
                </div>

                <div v-if="selectedSignal.kind === 'tradingPost' && selectedSignal.goods" class="space-y-1">
                  <div
                    v-for="(good, index) in selectedSignal.goods"
                    :key="index"
                    class="flex items-center justify-between gap-2"
                  >
                    <span>
                      <FactoryIcon :id="good.material" size="sm" class="mr-1 inline align-[-2px]" />
                      {{ good.amount.toLocaleString() }}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      class="h-6 px-2 text-[10px]"
                      :disabled="isTradeSold(index)"
                      @click="handleTrade(index)"
                    >
                      {{ isTradeSold(index) ? t('galaxyMap.soldOut') : t('galaxyMap.buyForDarkMatter', { price: good.price }) }}
                    </Button>
                  </div>
                  <div class="text-[10px] text-muted-foreground">{{ t('galaxyMap.tradeRefresh') }}</div>
                </div>

                <div v-else-if="selectedSignal.kind === 'lair'" class="space-y-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-muted-foreground">
                      {{ t('galaxyMap.lairPower', { power: selectedSignal.lairPower ?? 0 }) }}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      class="h-6 px-2 text-[10px]"
                      :disabled="lairCleared"
                      @click="handleLair"
                    >
                      {{ lairCleared ? t('galaxyMap.cleared') : t('galaxyMap.challenge') }}
                    </Button>
                  </div>
                  <div class="text-[10px] text-muted-foreground">{{ t('galaxyMap.lairHint') }}</div>
                </div>
              </div>
              <div v-if="selectedSystemScan" class="flex justify-between gap-2">
                <span class="text-muted-foreground">{{ t('galaxyMap.scanCount') }}</span>
                <span>{{ selectedSystemScan.scans }}</span>
              </div>
            </div>

            <div class="flex gap-2">
              <Button class="flex-1" @click="enterSelectedSystem">
                <Navigation class="mr-2 h-4 w-4" />{{ t('galaxyMap.enterSystem') }}
              </Button>
              <Button variant="outline" :disabled="scanInFlight" @click="scanSelectedSystem">
                <Radar class="mr-2 h-4 w-4" />{{ t('galaxyMap.scan') }}
              </Button>
            </div>

            <div class="flex gap-2">
              <Input v-model="renameDraft" :maxlength="24" :placeholder="t('galaxyMap.renamePlaceholder')" class="h-8" />
              <Button size="sm" variant="outline" @click="renameSelectedSystem">{{ t('galaxyMap.rename') }}</Button>
            </div>

            <div class="border-t pt-3">
              <div class="mb-1 text-xs font-medium">{{ t('galaxyMap.orbits') }}</div>
              <div class="max-h-40 space-y-1 overflow-y-auto pr-1 text-[11px]">
                <div v-for="orbit in selectedOrbits" :key="orbit.position" class="flex items-center justify-between gap-2 rounded px-1.5 py-1" :class="orbit.own ? 'bg-primary/10' : 'bg-muted/40'">
                  <span class="text-muted-foreground">{{ t('galaxyMap.orbit') }} {{ orbit.position }}</span>
                  <span class="truncate">{{ orbit.label }}</span>
                </div>
              </div>
            </div>
          </CardContent>
          <CardContent v-else class="py-6 text-center text-xs text-muted-foreground">{{ t('galaxyMap.selectSystemHint') }}</CardContent>
        </Card>

        <!-- 银河全景：选中星区 -->
        <Card v-else>
          <CardHeader class="pb-2">
            <CardTitle class="flex items-center gap-2 text-base"><Globe class="h-4 w-4 text-primary" />{{ t('galaxyMap.galaxyView') }}</CardTitle>
            <CardDescription class="text-xs">{{ t('galaxyMap.galaxyHint') }}</CardDescription>
          </CardHeader>
          <CardContent v-if="selectedRegionInfo" class="space-y-3">
            <div>
              <div class="text-sm font-semibold">{{ regionName(selectedRegionInfo) }}</div>
              <div class="text-[11px] text-muted-foreground">
                {{ t('galaxyMap.region') }} {{ selectedRegionInfo.region }} / {{ GALAXY_CONFIG.REGIONS_PER_CYCLE }}
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs">
              <div class="rounded-lg bg-muted/50 p-2">
                <div class="text-muted-foreground">{{ t('galaxyMap.systems') }}</div>
                <div class="font-medium">{{ selectedRegionInfo.systems.length }}</div>
              </div>
              <div class="rounded-lg bg-muted/50 p-2">
                <div class="text-muted-foreground">{{ t('galaxyMap.scannedSystems') }}</div>
                <div class="font-medium">{{ selectedRegionScanned }}</div>
              </div>
            </div>
            <div class="max-h-48 space-y-1 overflow-y-auto text-[11px]">
              <button
                v-for="system in selectedRegionInfo.systems.slice(0, 12)"
                :key="system.id"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-muted"
                @click="focusRegionSystem(system)"
              >
                <span class="truncate">{{ systemName(system) }}</span>
                <span class="text-muted-foreground">{{ system.index }}</span>
              </button>
            </div>
            <Button class="w-full" @click="enterSelectedRegion">
              <Navigation class="mr-2 h-4 w-4" />{{ t('galaxyMap.enterRegion') }}
            </Button>
          </CardContent>
        </Card>

        </div>
      </aside>
    </Transition>

  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useRoute, useRouter } from 'vue-router'
  import { useGameStore } from '@/stores/gameStore'
  import { useUniverseStore } from '@/stores/universeStore'
  import { useNetStore } from '@/stores/netStore'
  import { useI18n } from '@/composables/useI18n'
  import { Button } from '@/components/ui/button'
  import { useSidebar } from '@/components/ui/sidebar'
  import { Badge } from '@/components/ui/badge'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import ResourceIcon from '@/components/common/ResourceIcon.vue'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import Galaxy25DMap from '@/components/galaxy/Galaxy25DMap.vue'
  import type { GalaxyMapSlot, GalaxyMapView } from '@/components/galaxy/types'
  import { DEFAULT_LAYOUT_SEED, GALAXY_CONFIG, regionOfGalaxy } from '@/config/galaxyConfig'
  import { buildCycleLayout } from '@/logic/galaxyGen'
  import { generateGalaxyName, generateRegionName, generateStellarName } from '@/logic/nameGenerator'
  import { buildGateInfos } from '@/logic/gateLogic'
  import { signalOf } from '@/logic/signalLogic'
  import * as gameLogic from '@/logic/gameLogic'
  import type { Planet } from '@/types/game'
  import type { StarSystem } from '@/types/galaxy'
  import { dispatchCommand } from '@/core/runtime'
  import { toast } from 'vue-sonner'
  import {
    ArrowLeft,
    Globe,
    Home,
    Maximize2,
    Minus,
    Moon,
    Navigation,
    Orbit,
    Plus,
    Radar,
    X
  } from 'lucide-vue-next'

  const gameStore = useGameStore()
  const universeStore = useUniverseStore()
  const netStore = useNetStore()
  const router = useRouter()
  const route = useRoute()
  const { t } = useI18n()
  const { setOpen: setSidebarOpen, setOpenMobile } = useSidebar()

  const mapRef = ref<InstanceType<typeof Galaxy25DMap> | null>(null)
  const mapView = ref<GalaxyMapView>('system')
  const currentGalaxy = ref(1)
  const currentSystem = ref(1)
  const selectedSlotPosition = ref<number | null>(null)
  const selectedSystemId = ref<string | null>(null)
  const selectedRegion = ref<number | null>(null)
  const focusKind = ref<'planet' | 'system' | 'region' | null>(null)
  const renameDraft = ref('')
  const scanInFlight = ref(false)
  let scanInFlightTimer: number | undefined

  const contextOpen = computed(() => focusKind.value !== null)
  const currentCycle = computed(() => gameStore.player.cycle ?? 1)
  const layout = computed(() => buildCycleLayout(DEFAULT_LAYOUT_SEED, currentCycle.value))
  const currentRegion = computed(() => regionOfGalaxy(currentGalaxy.value))
  const currentRegionLayout = computed(() => layout.value.regions.find(region => region.region === currentRegion.value))
  const currentSystemId = computed(() => `${currentCycle.value}:${currentRegion.value}:${currentSystem.value}`)
  const currentStar = computed(() => currentRegionLayout.value?.systems.find(system => system.index === currentSystem.value))
  const currentSystemLabel = computed(() => (currentStar.value ? systemName(currentStar.value) : `${currentGalaxy.value}:${currentSystem.value}`))
  const currentRegionName = computed(() => (currentRegionLayout.value ? regionName(currentRegionLayout.value) : ''))

  const systemSlots = computed<GalaxyMapSlot[]>(() => getSystemPlanets(currentGalaxy.value, currentSystem.value))
  const selectedSlot = computed(() => systemSlots.value.find(slot => slot.position === selectedSlotPosition.value) ?? null)
  const slotIsUnknown = computed(
    () => !!selectedSlot.value?.planet && !isOwnPlanet(selectedSlot.value.planet) && !systemScan.value
  )
  const slotDisplayName = computed(() => {
    if (!selectedSlot.value?.planet) return t('galaxyMap.unknownOrbit')
    if (isOwnPlanet(selectedSlot.value.planet) || systemScan.value) return selectedSlot.value.planet.name
    return `${t('galaxyMap.orbit')} ${selectedSlot.value.position} · ${t('galaxyMap.unscanned')}`
  })
  const slotOwnerLabel = computed(() => {
    if (!selectedSlot.value?.planet) return t('galaxyView.emptySlot')
    if (isOwnPlanet(selectedSlot.value.planet)) return t('galaxyView.mine')
    if (slotIsUnknown.value) return t('galaxyMap.unscanned')
    return t('galaxyMap.other')
  })
  const slotOwnerBadgeVariant = computed<'default' | 'secondary' | 'destructive' | 'outline'>(() => {
    if (!selectedSlot.value?.planet || slotIsUnknown.value) return 'outline'
    if (isOwnPlanet(selectedSlot.value.planet)) return 'default'
    return 'secondary'
  })
  const slotOreDeposits = computed(() =>
    selectedSlot.value?.planet && (!slotIsUnknown.value || isOwnPlanet(selectedSlot.value.planet))
      ? selectedSlot.value.planet.oreDeposits ?? null
      : null
  )
  const systemScan = computed(() => gameStore.player.discoveredSystems?.[currentSystemId.value])

  const selectedSystem = computed<StarSystem | null>(() => {
    if (selectedSystemId.value) return layout.value.systemIndex.get(selectedSystemId.value) ?? null
    return currentStar.value ?? null
  })
  const selectedSystemName = computed(() => (selectedSystem.value ? systemName(selectedSystem.value) : ''))
  const selectedSystemScan = computed(() =>
    selectedSystem.value ? gameStore.player.discoveredSystems?.[selectedSystem.value.id] : undefined
  )
  const selectedGate = computed(() =>
    selectedSystem.value ? buildGateInfos(layout.value)[selectedSystem.value.id] : undefined
  )
  const allSystemIds = computed(() => layout.value.regions.flatMap(region => region.systems.map(system => system.id)))
  /** 用于贸易站 6 小时批次与倒计时的轻量时钟 */
  const nowTs = ref(Date.now())
  const selectedSignal = computed(() =>
    selectedSystem.value
      ? signalOf(layout.value.seed, selectedSystem.value.id, allSystemIds.value, nowTs.value, currentCycle.value)
      : undefined
  )
  const selectedSignalRecord = computed(() =>
    selectedSystem.value ? gameStore.player.discoveredSystems?.[selectedSystem.value.id] : undefined
  )
  const signalClaimed = computed(() => Boolean(selectedSignalRecord.value?.signalClaimed))
  const lairCleared = computed(() => Boolean(selectedSignalRecord.value?.lairCleared))
  const isTradeSold = (index: number): boolean => {
    const record = selectedSignalRecord.value
    if (!record || !selectedSignal.value?.goods) return false
    if (record.tradeBucket !== selectedSignal.value.tradeBucket) return false
    return record.tradePurchased?.includes(index) ?? false
  }
  const signalKindLabel = (kind: string): string => {
    const key = `galaxyMap.signalKinds.${kind}`
    const translated = t(key)
    return translated === key ? kind : translated
  }
  const selectedOrbits = computed(() => {
    if (!selectedSystem.value) return []
    return getSystemPlanets(selectedSystem.value.galaxy, selectedSystem.value.index).map(slot => {
      const scanned = !!selectedSystemScan.value
      return {
        position: slot.position,
        own: isOwnPlanet(slot.planet),
        label: slot.planet ? (isOwnPlanet(slot.planet) || scanned ? slot.planet.name : t('galaxyMap.unknown')) : t('galaxyMap.empty')
      }
    })
  })

  const selectedRegionInfo = computed(() => {
    const regionNumber = selectedRegion.value ?? currentRegion.value
    return layout.value.regions.find(region => region.region === regionNumber) ?? null
  })
  const selectedRegionScanned = computed(() =>
    selectedRegionInfo.value
      ? selectedRegionInfo.value.systems.filter(system => !!gameStore.player.discoveredSystems?.[system.id]).length
      : 0
  )

  const homePlanet = computed(() => gameStore.player.planets.find(planet => !planet.isMoon))

  const viewTabs: Array<{ key: GalaxyMapView; labelKey: string; icon: typeof Orbit }> = [
    { key: 'system', labelKey: 'galaxyMap.systemView', icon: Orbit },
    { key: 'region', labelKey: 'galaxyMap.regionView', icon: Globe },
    { key: 'galaxy', labelKey: 'galaxyMap.galaxyView', icon: Navigation }
  ]

  const regionOf = (galaxy: number): number => regionOfGalaxy(galaxy)

  const systemName = (system: StarSystem): string => {
    const custom = gameStore.player.discoveredSystems?.[system.id]?.name
    return custom ?? system.name ?? generateStellarName(system.galaxy, system.index)
  }

  const regionName = (region: { region: number }): string => generateRegionName(region.region)

  const getSystemPlanets = (galaxy: number, system: number): GalaxyMapSlot[] => {
    const positions = gameLogic.generateSystemPositions(galaxy, system)
    return positions.map(pos => {
      const key = gameLogic.generatePositionKey(galaxy, system, pos.position)
      const planet =
        gameStore.player.planets.find(
          item => !item.isMoon && item.position.galaxy === galaxy && item.position.system === system && item.position.position === pos.position
        ) ||
        universeStore.planets[key] ||
        null
      const moon =
        gameStore.player.planets.find(item => item.isMoon && item.parentPlanetId === planet?.id) || null
      return { position: pos.position, planet, moon }
    })
  }

  const isOwnPlanet = (planet: Planet | null): boolean => !!planet && planet.ownerId === gameStore.player.id

  const formatCoords = (position: { galaxy: number; system: number; position: number }): string =>
    `[${position.galaxy}:${position.system}:${position.position}]`

  const formatDepositShort = (value: number): string => {
    if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
    if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K`
    return String(Math.floor(value))
  }

  const closeFocus = (): void => {
    focusKind.value = null
  }

  const exitGalaxy = (): void => {
    router.push('/overview')
  }

  const setView = (view: GalaxyMapView): void => {
    focusKind.value = null
    if (view === 'galaxy') {
      selectedRegion.value = currentRegion.value
    }
    if (view === 'region') {
      selectedSystemId.value = currentSystemId.value
    }
    if (view === 'system' && selectedSlotPosition.value === null) {
      selectedSlotPosition.value = systemSlots.value.find(slot => slot.planet)?.position ?? 1
    }
    mapView.value = view
  }

  const onSelectSlot = (slot: GalaxyMapSlot): void => {
    selectedSlotPosition.value = slot.position
    selectedSystemId.value = currentSystemId.value
    focusKind.value = 'planet'
  }

  const onSelectSystem = (system: StarSystem): void => {
    selectedSystemId.value = system.id
    focusKind.value = 'system'
  }

  const onSelectRegion = (region: { region: number }): void => {
    selectedRegion.value = region.region
    focusKind.value = 'region'
  }

  const enterSelectedSystem = (): void => {
    const system = selectedSystem.value
    if (!system) return
    currentGalaxy.value = system.galaxy
    currentSystem.value = system.index
    selectedSystemId.value = system.id
    selectedSlotPosition.value = systemSlots.value.find(slot => slot.planet)?.position ?? 1
    focusKind.value = null
    mapView.value = 'system'
  }

  const enterSelectedRegion = (): void => {
    if (!selectedRegionInfo.value) return
    const regionLayout = selectedRegionInfo.value
    selectedRegion.value = regionLayout.region
    currentGalaxy.value = (currentCycle.value - 1) * GALAXY_CONFIG.REGIONS_PER_CYCLE + regionLayout.region
    const nextSystem = regionLayout.systems[0]?.index ?? 1
    currentSystem.value = nextSystem
    selectedSystemId.value = regionLayout.systems[0]?.id ?? null
    selectedSlotPosition.value = null
    focusKind.value = null
    mapView.value = 'region'
  }

  const focusRegionSystem = (system: StarSystem): void => {
    currentGalaxy.value = system.galaxy
    currentSystem.value = system.index
    selectedSystemId.value = system.id
    focusKind.value = 'system'
    mapView.value = 'region'
  }

  const switchToPlanet = (planetId: string): void => {
    gameStore.currentPlanetId = planetId
    router.push('/overview')
  }

  const scanSelectedSystem = (): void => {
    const system = selectedSystem.value
    const planet = homePlanet.value
    if (!system || !planet || scanInFlight.value) return
    scanInFlight.value = true
    if (scanInFlightTimer) window.clearTimeout(scanInFlightTimer)
    scanInFlightTimer = window.setTimeout(() => (scanInFlight.value = false), 800)
    const result = dispatchCommand({ type: 'galaxy.scan', planetId: planet.id, targetSystemId: system.id })
    if (!result.ok) toast.error(t(result.reason ?? 'errors.unknown'))
    else if (!netStore.isOnline) toast.success(t('galaxyMap.scanSuccess'))
  }

  const renameSelectedSystem = (): void => {
    const system = selectedSystem.value
    const name = renameDraft.value.trim()
    if (!system) return
    if (name.length < 2) {
      toast.error(t('errors.renameTooShort'))
      return
    }
    const result = dispatchCommand({ type: 'galaxy.rename', systemId: system.id, name })
    if (!result.ok) toast.error(t(result.reason ?? 'errors.unknown'))
    else {
      toast.success(t('galaxyMap.renameSuccess', { name }))
      renameDraft.value = ''
    }
  }

  const handleSignal = (): void => {
    const signal = selectedSignal.value
    if (!signal || !selectedSystem.value) return
    const result = dispatchCommand({
      type: signal.kind === 'wormhole' ? 'signal.warp' : 'signal.collect',
      systemId: selectedSystem.value.id
    })
    if (!result.ok) toast.error(t(result.reason ?? 'errors.unknown'))
    else toast.success(t('galaxyMap.signalSuccess'))
  }

  const handleTrade = (goodIndex: number): void => {
    if (!selectedSystem.value) return
    const result = dispatchCommand({ type: 'signal.trade', systemId: selectedSystem.value.id, goodIndex })
    if (!result.ok) toast.error(t(result.reason ?? 'errors.unknown'))
    else toast.success(t('galaxyMap.tradeSuccess'))
  }

  const handleLair = (): void => {
    if (!selectedSystem.value) return
    const result = dispatchCommand({ type: 'signal.lair', systemId: selectedSystem.value.id })
    if (!result.ok) toast.error(t(result.reason ?? 'errors.unknown'))
    else toast.success(t('galaxyMap.lairCleared'))
  }

  const loadQueryOrHome = (): void => {
    const queryGalaxy = Number(route.query.galaxy)
    const querySystem = Number(route.query.system)
    if (Number.isFinite(queryGalaxy) && queryGalaxy > 0 && Number.isFinite(querySystem) && querySystem > 0) {
      currentGalaxy.value = queryGalaxy
      currentSystem.value = querySystem
    } else if (gameStore.currentPlanet) {
      currentGalaxy.value = gameStore.currentPlanet.position.galaxy
      currentSystem.value = gameStore.currentPlanet.position.system
    }
    if (route.query.highlightNpc) {
      // 旧链接可能带 highlightNpc；NPC 已下线，忽略即可
    }
    selectedRegion.value = regionOf(currentGalaxy.value)
    selectedSystemId.value = `${currentCycle.value}:${regionOf(currentGalaxy.value)}:${currentSystem.value}`
    selectedSlotPosition.value = gameStore.currentPlanet?.position.position ?? 1
  }

  const handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && focusKind.value) {
      closeFocus()
    }
  }

  let signalClock: number | undefined

  onMounted(() => {
    setSidebarOpen(false)
    setOpenMobile(false)
    document.documentElement.classList.add('galaxy-immersive')
    window.addEventListener('keydown', handleKeydown)
    signalClock = window.setInterval(() => (nowTs.value = Date.now()), 30_000)
    loadQueryOrHome()
    const first = systemSlots.value.find(slot => slot.planet)
    if (!selectedSlotPosition.value) selectedSlotPosition.value = first?.position ?? 1
  })

  watch([currentGalaxy, currentSystem], () => {
    selectedSystemId.value = `${currentCycle.value}:${regionOf(currentGalaxy.value)}:${currentSystem.value}`
    selectedRegion.value = regionOf(currentGalaxy.value)
    if (mapView.value === 'system') {
      selectedSlotPosition.value = systemSlots.value.find(slot => slot.planet)?.position ?? selectedSlotPosition.value ?? 1
    }
  })

  onBeforeUnmount(() => {
    if (scanInFlightTimer) window.clearTimeout(scanInFlightTimer)
    if (signalClock) window.clearInterval(signalClock)
    window.removeEventListener('keydown', handleKeydown)
    document.documentElement.classList.remove('galaxy-immersive')
  })
</script>

<style scoped>
  .galaxy-panel-enter-active,
  .galaxy-panel-leave-active {
    transition:
      opacity 0.42s ease,
      transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .galaxy-panel-enter-from,
  .galaxy-panel-leave-to {
    opacity: 0;
    transform: translateX(26px) scale(0.98);
  }

  @media (max-width: 639px) {
    .galaxy-panel-enter-from,
    .galaxy-panel-leave-to {
      transform: translateY(26px) scale(0.98);
    }
  }
</style>
