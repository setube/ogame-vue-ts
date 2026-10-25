<template>
  <div
    ref="wrapRef"
    class="relative h-full min-h-[360px] w-full touch-none overflow-hidden bg-background text-foreground select-none"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="onPointerLeave"
    @wheel.prevent="onWheel"
    @contextmenu.prevent="onContextMenu"
  >
    <canvas ref="canvasRef" class="absolute inset-0 h-full w-full" />

    <!-- 画布内悬停信息 -->
    <div
      v-if="hover"
      class="pointer-events-none absolute z-20 w-56 rounded-lg border border-border bg-popover/95 p-2.5 text-xs text-popover-foreground shadow-xl backdrop-blur"
      :style="{ left: `${hover.x}px`, top: `${hover.y}px` }"
    >
      <div class="truncate font-semibold">{{ hover.title }}</div>
      <div v-if="hover.subtitle" class="truncate text-[10px] text-muted-foreground">{{ hover.subtitle }}</div>
      <div v-for="line in hover.lines" :key="line" class="mt-0.5 text-[10px] text-muted-foreground">{{ line }}</div>
    </div>

    <!-- 小地图说明 -->
    <div class="pointer-events-none absolute bottom-3 left-3 rounded-md border border-border bg-background/70 px-2 py-1 text-[10px] text-muted-foreground">
      <span class="sm:hidden">{{ t('galaxyMap.dragHint') }}</span>
      <span class="hidden sm:inline">{{ t('galaxyMap.hoverHint') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useGameStore } from '@/stores/gameStore'
  import { useI18n } from '@/composables/useI18n'
  import { useTheme } from '@/composables/useTheme'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { DAY_SECONDS, NIGHT_SECONDS } from '@/config/factory/balance'
  import { DEFAULT_LAYOUT_SEED, LAYOUT_CONFIG, regionOfGalaxy } from '@/config/galaxyConfig'
  import { buildCycleLayout } from '@/logic/galaxyGen'
  import { generateRegionName, generateStellarName } from '@/logic/nameGenerator'
  import type { Planet } from '@/types/game'
  import type { RegionLayout, StarSystem } from '@/types/galaxy'
  import type { GalaxyMapSlot, GalaxyMapView } from './types'

  interface MapState {
    view: GalaxyMapView
    galaxy: number
    system: number
  }

  type HitTarget =
    | { kind: 'slot'; x: number; y: number; radius: number; slot: GalaxyMapSlot }
    | { kind: 'system'; x: number; y: number; radius: number; system: StarSystem }
    | { kind: 'region'; x: number; y: number; radius: number; region: RegionLayout }

  interface HoverInfo {
    x: number
    y: number
    title: string
    subtitle: string
    lines: string[]
  }

  const props = defineProps<{
    view: GalaxyMapView
    galaxy: number
    system: number
    slots: GalaxyMapSlot[]
    selectedPlanetId?: string | null
    selectedSystemId?: string | null
    selectedRegion?: number | null
    focusedSlotPosition?: number | null
  }>()

  const emit = defineEmits<{
    (e: 'select-slot', slot: GalaxyMapSlot): void
    (e: 'select-system', system: StarSystem): void
    (e: 'select-region', region: RegionLayout): void
    (e: 'exit-focus'): void
  }>()

  const gameStore = useGameStore()
  const factoryStore = useFactoryStore()
  const { t } = useI18n()
  const { isDark } = useTheme()
  const scenicNight = computed(() => {
    if (!gameStore.dayNightTheme) return false
    const phase = ((factoryStore.lastTickAt % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
    return phase >= DAY_SECONDS - NIGHT_SECONDS
  })
  const darkPalette = computed(() => isDark.value || scenicNight.value)

  const wrapRef = ref<HTMLElement | null>(null)
  const canvasRef = ref<HTMLCanvasElement | null>(null)
  const hover = ref<HoverInfo | null>(null)

  const cycle = computed(() => gameStore.player.cycle ?? 1)
  const layout = computed(() => buildCycleLayout(DEFAULT_LAYOUT_SEED, cycle.value))
  const currentRegion = computed(() => regionOfGalaxy(props.galaxy))
  const regionLayout = computed(
    () => layout.value.regions.find(region => region.region === currentRegion.value) ?? layout.value.regions[0]
  )
  const currentStar = computed(() => regionLayout.value?.systems.find(system => system.index === props.system))

  const zoom = ref(1)
  const canvasSize = ref({ width: 1, height: 1 })
  let ctx!: CanvasRenderingContext2D
  let dpr = 1
  let raf = 0
  let resizeObserver: ResizeObserver | null = null
  let hitTargets: HitTarget[] = []
  let lastRendered: MapState = { view: props.view, galaxy: props.galaxy, system: props.system }
  let transition: { from: MapState; to: MapState; startedAt: number } | null = null

  const pointerState = new Map<number, { x: number; y: number }>()
  let dragOrigin: { x: number; y: number } | null = null
  let moved = false
  let pan = { x: 0, y: 0 }
  let pinchDistance = 0

  // 恒星系视图：缓慢公转 + 入场/聚焦镜头
  let motionRaf = 0
  let introStartedAt = performance.now()
  let systemStartedAt = performance.now()
  let focusStartedAt = performance.now()
  const introDuration = 1500
  const focusDuration = 900

  interface OrbitVisual {
    position: number
    radiusFactor: number
    speed: number
    startAngle: number
    size: number
  }

  const seededRandom = (seed: number): (() => number) => {
    let value = seed >>> 0
    return () => {
      value += 0x6d2b79f5
      let t = value
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const orbitVisuals = computed<OrbitVisual[]>(() => {
    const random = seededRandom(props.galaxy * 100003 + props.system * 7919 + cycle.value * 104729)
    let radiusFactor = 0.2
    return Array.from({ length: 10 }, (_, index) => {
      if (index > 0) radiusFactor += 0.045 + random() * 0.035
      const direction = random() > 0.18 ? 1 : -1
      return {
        position: index + 1,
        radiusFactor,
        speed: direction * (0.018 + random() * 0.035),
        startAngle: random() * Math.PI * 2,
        size: 3.4 + random() * 4.4
      }
    })
  })

  const easeOutCubic = (value: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, value)), 3)

  const scheduleMotion = (): void => {
    if (motionRaf) return
    const now = performance.now()
    const animatingFocus = now - focusStartedAt < focusDuration
    const animatingIntro = props.view === 'system' && now - introStartedAt < introDuration
    if (props.view !== 'system' && !animatingFocus) return
    if (!animatingFocus && !animatingIntro && props.view !== 'system') return
    motionRaf = window.requestAnimationFrame(() => {
      motionRaf = 0
      draw()
    })
  }

  const onContextMenu = (): void => {
    hover.value = null
    emit('exit-focus')
  }

  interface MapPalette {
    backgroundTop: string
    backgroundMid: string
    background: string
    vignetteStart: string
    vignetteEnd: string
    starfieldPrimary: string
    starfieldSecondary: string
    star: string
    starGlow0: string
    starGlow1: string
    starGlow2: string
    starStroke: string
    starLabel: string
    orbit: string
    lane: string
    laneSoft: string
    gate: string
    gateSoft: string
    boundary: string
    label: string
    labelMuted: string
    current: string
    selected: string
    own: string
    npc: string
    hostile: string
    friendly: string
    empty: string
    emptyDot: string
    homeLabel: string
    currentLabel: string
    unknown: string
    moon: string
    disk0: string
    disk1: string
    disk2: string
    gateLink: string
    regionNode: string
    regionMuted: string
    currentRing: string
    compassLine: string
    compassNeedle: string
    compassText: string
    labelShadow: string
  }

  const DARK_COLORS: MapPalette = {
    backgroundTop: '#0c1730',
    backgroundMid: '#071024',
    background: '#050a18',
    vignetteStart: 'rgba(5,10,24,0)',
    vignetteEnd: 'rgba(5,10,24,0.78)',
    starfieldPrimary: 'rgba(147,197,253,0.55)',
    starfieldSecondary: 'rgba(226,232,240,0.42)',
    star: '#f8d38a',
    starGlow0: 'rgba(254,240,138,0.8)',
    starGlow1: 'rgba(251,191,36,0.32)',
    starGlow2: 'rgba(251,191,36,0)',
    starStroke: 'rgba(255,255,255,0.55)',
    starLabel: '#fff6d6',
    orbit: 'rgba(125,211,252,0.55)',
    lane: 'rgba(96,165,250,0.72)',
    laneSoft: 'rgba(125,211,252,0.5)',
    gate: 'rgba(167,139,250,0.9)',
    gateSoft: 'rgba(167,139,250,0.6)',
    boundary: 'rgba(125,211,252,0.25)',
    label: '#e2e8f0',
    labelMuted: '#94a3b8',
    current: '#fbbf24',
    selected: '#67e8f9',
    own: '#60a5fa',
    npc: '#f59e0b',
    hostile: '#fb7185',
    friendly: '#34d399',
    empty: '#334155',
    emptyDot: 'rgba(148,163,184,0.45)',
    homeLabel: '#93c5fd',
    currentLabel: '#fef3c7',
    unknown: 'rgba(148,163,184,0.6)',
    moon: '#cbd5e1',
    disk0: 'rgba(251,191,36,0.16)',
    disk1: 'rgba(96,165,250,0.08)',
    disk2: 'rgba(15,23,42,0)',
    gateLink: 'rgba(167,139,250,0.32)',
    regionNode: '#7dd3fc',
    regionMuted: '#64748b',
    currentRing: 'rgba(251,191,36,0.8)',
    compassLine: 'rgba(226,232,240,0.28)',
    compassNeedle: 'rgba(251,191,36,0.75)',
    compassText: 'rgba(226,232,240,0.7)',
    labelShadow: 'rgba(0,0,0,0.75)'
  }

  const LIGHT_COLORS: MapPalette = {
    backgroundTop: '#f8fbff',
    backgroundMid: '#eef4fb',
    background: '#dce8f6',
    vignetteStart: 'rgba(220,232,246,0)',
    vignetteEnd: 'rgba(220,232,246,0.55)',
    starfieldPrimary: 'rgba(37,99,235,0.38)',
    starfieldSecondary: 'rgba(71,85,105,0.3)',
    star: '#e0a21a',
    starGlow0: 'rgba(245,158,11,0.45)',
    starGlow1: 'rgba(251,191,36,0.2)',
    starGlow2: 'rgba(251,191,36,0)',
    starStroke: 'rgba(146,64,14,0.45)',
    starLabel: '#7c2d12',
    orbit: 'rgba(30,64,175,0.42)',
    lane: 'rgba(3,105,161,0.6)',
    laneSoft: 'rgba(3,105,161,0.38)',
    gate: 'rgba(109,40,217,0.7)',
    gateSoft: 'rgba(109,40,217,0.45)',
    boundary: 'rgba(3,105,161,0.2)',
    label: '#0f2744',
    labelMuted: '#536780',
    current: '#b45309',
    selected: '#0e7490',
    own: '#1d4ed8',
    npc: '#b45309',
    hostile: '#be123c',
    friendly: '#047857',
    empty: '#94a3b8',
    emptyDot: 'rgba(100,116,139,0.45)',
    homeLabel: '#1e40af',
    currentLabel: '#7c2d12',
    unknown: 'rgba(100,116,139,0.6)',
    moon: '#475569',
    disk0: 'rgba(245,158,11,0.12)',
    disk1: 'rgba(37,99,235,0.08)',
    disk2: 'rgba(220,232,246,0)',
    gateLink: 'rgba(109,40,217,0.3)',
    regionNode: '#0369a1',
    regionMuted: '#64748b',
    currentRing: 'rgba(180,83,9,0.8)',
    compassLine: 'rgba(15,39,68,0.25)',
    compassNeedle: 'rgba(180,83,9,0.8)',
    compassText: 'rgba(15,39,68,0.7)',
    labelShadow: 'rgba(255,255,255,0.75)'
  }

  const COLORS: MapPalette = { ...DARK_COLORS }
  const applyThemeColors = (): void => {
    Object.assign(COLORS, darkPalette.value ? DARK_COLORS : LIGHT_COLORS)
  }
  applyThemeColors()

  const ECONOMY_COLOR_DARK: Record<string, string> = {
    mining: '#fbbf24',
    industrial: '#cbd5e1',
    tech: '#7dd3fc',
    trade: '#6ee7b7',
    agriculture: '#a3e635',
    military: '#fb7185'
  }

  const ECONOMY_COLOR_LIGHT: Record<string, string> = {
    mining: '#b45309',
    industrial: '#475569',
    tech: '#0369a1',
    trade: '#047857',
    agriculture: '#4d7c0f',
    military: '#be123c'
  }

  const economyColor = (economy: string): string =>
    (darkPalette.value ? ECONOMY_COLOR_DARK : ECONOMY_COLOR_LIGHT)[economy] ?? COLORS.current

  const systemIdOf = (galaxy: number, system: number): string =>
    `${cycle.value}:${regionOfGalaxy(galaxy)}:${system}`

  const discoveredOf = (galaxy: number, system: number) =>
    gameStore.player.discoveredSystems?.[systemIdOf(galaxy, system)]

  const systemName = (system: StarSystem): string => {
    const custom = discoveredOf(system.galaxy, system.index)?.name
    return custom ?? system.name ?? generateStellarName(system.galaxy, system.index)
  }

  const regionName = (region: RegionLayout): string =>
    generateRegionName(region.region)

  const isOwnPlanet = (planet: Planet | null): boolean => !!planet && planet.ownerId === gameStore.player.id

  const ownerColor = (planet: Planet | null): string => {
    if (!planet) return COLORS.empty
    if (isOwnPlanet(planet)) return COLORS.own
    return COLORS.npc
  }

  const slotLabel = (slot: GalaxyMapSlot): string => {
    if (!slot.planet) return `${t('galaxyMap.orbit')} ${slot.position}`
    const scanned = !!discoveredOf(slot.planet.position.galaxy, slot.planet.position.system)
    if (isOwnPlanet(slot.planet)) return slot.planet.name
    return scanned ? slot.planet.name : `${t('galaxyMap.orbit')} ${slot.position}`
  }

  const regionScannedCount = (region: RegionLayout): number =>
    region.systems.filter(system => !!discoveredOf(system.galaxy, system.index)).length

  const resize = (): void => {
    const canvas = canvasRef.value
    const wrap = wrapRef.value
    if (!canvas || !wrap) return
    const rect = wrap.getBoundingClientRect()
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvasSize.value = { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
    canvas.width = Math.floor(rect.width * dpr)
    canvas.height = Math.floor(rect.height * dpr)
    ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw()
  }

  const requestDraw = (): void => {
    if (raf) return
    raf = window.requestAnimationFrame(() => {
      raf = 0
      draw()
    })
  }

  const draw = (): void => {
    const canvas = canvasRef.value
    if (!canvas || !ctx) return
    const { width, height } = canvasSize.value
    ctx.clearRect(0, 0, width, height)
    drawSpaceBackground(ctx, width, height)

    if (transition) {
      const progress = Math.min(1, (performance.now() - transition.startedAt) / 560)
      const eased = 1 - Math.pow(1 - progress, 3)
      drawScene(transition.from, 1 - eased, 1 + 0.22 * eased)
      drawScene(transition.to, eased, 0.78 + 0.22 * eased)
      if (progress < 1) {
        requestDraw()
      } else {
        transition = null
        lastRendered = { view: props.view, galaxy: props.galaxy, system: props.system }
        draw()
      }
      return
    }

    hitTargets = []
    const introProgress = props.view === 'system' ? (performance.now() - introStartedAt) / introDuration : 1
    const introScale = props.view === 'system' ? 0.025 + easeOutCubic(introProgress) * 0.975 : 1
    drawScene({ view: props.view, galaxy: props.galaxy, system: props.system }, 1, introScale)
    lastRendered = { view: props.view, galaxy: props.galaxy, system: props.system }
    scheduleMotion()
  }

  const drawScene = (state: MapState, alpha: number, scale: number): void => {
    if (!ctx) return
    const { width, height } = canvasSize.value
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(width / 2, height / 2)
    ctx.scale(scale, scale)
    ctx.translate(-width / 2, -height / 2)

    if (state.view === 'system') drawSystem(state, alpha === 1)
    else if (state.view === 'region') drawRegion(state, alpha === 1)
    else drawGalaxy(state, alpha === 1)

    ctx.restore()
  }

  const drawSpaceBackground = (context: CanvasRenderingContext2D, width: number, height: number): void => {
    const gradient = context.createRadialGradient(width * 0.5, height * 0.48, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.75)
    gradient.addColorStop(0, COLORS.backgroundTop)
    gradient.addColorStop(0.5, COLORS.backgroundMid)
    gradient.addColorStop(1, COLORS.background)
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)

    // 确定性星尘，避免每帧闪烁
    const count = Math.max(80, Math.floor((width * height) / 11000))
    for (let i = 0; i < count; i += 1) {
      const x = ((i * 7919 + 31) % 10000) / 10000 * width
      const y = ((i * 104729 + 17) % 10000) / 10000 * height
      const radius = i % 7 === 0 ? 1.2 : 0.55
      context.globalAlpha = i % 5 === 0 ? 0.55 : 0.25
      context.fillStyle = i % 11 === 0 ? COLORS.starfieldPrimary : COLORS.starfieldSecondary
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.fill()
    }
    context.globalAlpha = 1

    const vignette = context.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.2,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.75
    )
    vignette.addColorStop(0, COLORS.vignetteStart)
    vignette.addColorStop(1, COLORS.vignetteEnd)
    context.fillStyle = vignette
    context.fillRect(0, 0, width, height)
  }

  const drawSystem = (state: MapState, interactive: boolean): void => {
    if (!ctx) return
    const { width, height } = canvasSize.value
    const now = performance.now()
    const size = Math.min(width, height)
    const elapsed = (now - systemStartedAt) / 1000
    const focusPosition = props.focusedSlotPosition ?? null
    const focusProgress = focusPosition ? easeOutCubic((now - focusStartedAt) / focusDuration) : 0
    const cameraZoom = 1 + focusProgress * 1.35
    const baseOrbit = size * 0.47 * zoom.value
    const star = currentStar.value
    const slots = props.slots.length > 0 ? props.slots : Array.from({ length: 10 }, (_, i) => ({ position: i + 1, planet: null, moon: null }))
    const slotByPosition = new Map(slots.map(slot => [slot.position, slot]))
    const visuals = orbitVisuals.value
    const positioned = visuals.map(visual => {
      const slot = slotByPosition.get(visual.position)
      const angle = visual.startAngle + elapsed * visual.speed
      const radius = baseOrbit * visual.radiusFactor
      return {
        visual,
        slot,
        angle,
        relX: Math.cos(angle) * radius,
        relY: Math.sin(angle) * radius * 0.58
      }
    })
    const focused = focusPosition ? positioned.find(item => item.visual.position === focusPosition) : undefined
    const cx = width / 2 + pan.x
    const cy = height / 2 + pan.y
    const starX = focused ? cx - focused.relX * cameraZoom : cx
    const starY = focused ? cy - focused.relY * cameraZoom : cy
    const starRadius = Math.max(8, size * 0.036)

    // 恒星光晕：进入聚焦后依然保留，但镜头跟随目标
    const glowRadius = size * 0.2 * cameraZoom
    const glow = ctx.createRadialGradient(starX, starY, 0, starX, starY, glowRadius)
    glow.addColorStop(0, COLORS.starGlow0)
    glow.addColorStop(0.17, COLORS.starGlow1)
    glow.addColorStop(1, COLORS.starGlow2)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(starX, starY, glowRadius, 0, Math.PI * 2)
    ctx.fill()

    // 星体与日冕
    ctx.fillStyle = COLORS.star
    ctx.beginPath()
    ctx.arc(starX, starY, starRadius, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = COLORS.starStroke
    ctx.lineWidth = 1.5
    ctx.stroke()

    const starLabelX = starX
    const starLabelY = starY + starRadius + Math.max(18, size * 0.03)
    drawCenteredLabel(star ? systemName(star) : `${state.galaxy}:${state.system}`, starLabelX, starLabelY, 15, COLORS.starLabel, '600')
    ctx.fillStyle = COLORS.labelMuted
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`[${state.galaxy}:${state.system}]`, starLabelX, starLabelY + 17)

    // 航线方向提示
    const currentId = systemIdOf(state.galaxy, state.system)
    const adjacent = layout.value.adjacency.get(currentId) ?? []
    ctx.save()
    ctx.setLineDash([4, 7])
    for (const lane of adjacent) {
      const otherId = lane.a === currentId ? lane.b : lane.a
      const other = layout.value.systemIndex.get(otherId)
      if (!other) continue
      const angle = Math.atan2(other.coords.y - (star?.coords.y ?? 0), other.coords.x - (star?.coords.x ?? 0))
      const len = size * 0.46 * cameraZoom
      ctx.strokeStyle = lane.kind === 'gate' ? COLORS.gateSoft : COLORS.laneSoft
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(starX + Math.cos(angle) * size * 0.1 * cameraZoom, starY + Math.sin(angle) * size * 0.08 * cameraZoom)
      ctx.lineTo(starX + Math.cos(angle) * len, starY + Math.sin(angle) * len)
      ctx.stroke()
    }
    ctx.restore()

    // 轨道 + 行星
    positioned.forEach(({ visual, slot, relX, relY }) => {
      const isSelected = !!slot && slot.position === focusPosition
      const orbitX = relX * cameraZoom
      const orbitY = relY * cameraZoom
      // 轨道椭圆半径和行星当前位置独立计算，避免行星角变化时轨道抖动
      const orbitRadius = baseOrbit * visual.radiusFactor * cameraZoom
      ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.orbit
      ctx.globalAlpha = isSelected ? 0.85 : 0.46
      ctx.lineWidth = isSelected ? 1.5 : 1
      ctx.beginPath()
      ctx.ellipse(starX, starY, orbitRadius, orbitRadius * 0.58, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1

      const x = starX + orbitX
      const y = starY + orbitY
      const scanned = !!discoveredOf(state.galaxy, state.system)
      const showLabel = !!slot?.planet && (isOwnPlanet(slot.planet) || scanned || isSelected)
      const color = slot?.planet ? ownerColor(slot.planet) : COLORS.emptyDot
      const pulse = 1 + Math.sin(now / 900 + visual.position) * 0.08
      const planetRadius = Math.max(3, visual.size * Math.min(1.25, size / 1100) * pulse * (isSelected ? 1.35 : 1))

      if (slot?.planet) {
        const planetGlow = ctx.createRadialGradient(x - planetRadius * 0.35, y - planetRadius * 0.4, planetRadius * 0.1, x, y, planetRadius * 1.6)
        planetGlow.addColorStop(0, COLORS.label)
        planetGlow.addColorStop(0.22, color)
        planetGlow.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = planetGlow
        ctx.beginPath()
        ctx.arc(x, y, planetRadius * 1.8, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = color
        ctx.shadowColor = color
        ctx.shadowBlur = isSelected ? 24 : 10
        ctx.beginPath()
        ctx.arc(x, y, planetRadius, 0, Math.PI * 2)
        ctx.fill()
        ctx.shadowBlur = 0
      } else {
        // 即使当前没有星球数据，也保留一颗暗色“未探索星球”，形成完整十星系统
        const emptyRadius = Math.max(2.4, planetRadius * 0.78)
        const emptyGlow = ctx.createRadialGradient(x - emptyRadius * 0.35, y - emptyRadius * 0.4, 0, x, y, emptyRadius * 1.3)
        emptyGlow.addColorStop(0, 'rgba(148,163,184,0.5)')
        emptyGlow.addColorStop(0.5, COLORS.empty)
        emptyGlow.addColorStop(1, 'rgba(15,23,42,0)')
        ctx.fillStyle = emptyGlow
        ctx.beginPath()
        ctx.arc(x, y, emptyRadius * 1.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = COLORS.empty
        ctx.beginPath()
        ctx.arc(x, y, emptyRadius, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(148,163,184,0.35)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }

      if (slot?.moon) {
        ctx.fillStyle = COLORS.moon
        ctx.beginPath()
        ctx.arc(x + planetRadius + 3, y - planetRadius - 2, 2.1, 0, Math.PI * 2)
        ctx.fill()
      }

      if (showLabel) {
        ctx.fillStyle = isSelected ? COLORS.selected : color
        ctx.font = isSelected ? '600 12px ui-sans-serif, system-ui, sans-serif' : '11px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'left'
        const text = slot ? slotLabel(slot) : ''
        ctx.fillText(text.length > 18 ? `${text.slice(0, 17)}…` : text, x + planetRadius + 8, y + 4)
        if (slot?.moon) {
          ctx.fillStyle = COLORS.labelMuted
          ctx.font = '9px ui-sans-serif, system-ui, sans-serif'
          ctx.fillText(t('galaxyMap.moon'), x + planetRadius + 8, y + 15)
        }
      }

      if (isSelected) {
        ctx.strokeStyle = COLORS.selected
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(x, y, planetRadius + 5, 0, Math.PI * 2)
        ctx.stroke()
      }

      if (interactive) {
        hitTargets.push({ kind: 'slot', x, y, radius: Math.max(16, planetRadius + 12), slot: slot ?? { position: visual.position, planet: null, moon: null } })
      }
    })

    if (currentStar.value) {
      drawCompass(ctx, width - 36, height - 36, 13, -Math.PI / 2)
    }
  }

  const drawRegion = (state: MapState, interactive: boolean): void => {
    if (!ctx) return
    const { width, height } = canvasSize.value
    const region = layout.value.regions.find(item => item.region === regionOfGalaxy(state.galaxy))
    if (!region) return
    const current = region.systems.find(item => item.index === state.system) ?? region.systems[0]
    if (!current) return
    const selected = props.selectedSystemId ? region.systems.find(item => item.id === props.selectedSystemId) : null
    const focusProgress = selected ? easeOutCubic((performance.now() - focusStartedAt) / focusDuration) : 0
    const cx = width / 2 + pan.x
    const cy = height / 2 + pan.y
    const size = Math.min(width, height)
    // 未聚焦时展示完整星区；选中后镜头推向目标并放大。
    const scale = ((size * 0.44 * zoom.value) / (LAYOUT_CONFIG.REGION_RADIUS * 1.12)) * (1 + focusProgress * 0.95)
    const center = selected?.coords ?? region.center
    const project = (point: { x: number; y: number }) => ({
      x: cx + (point.x - center.x) * scale,
      y: cy + (point.y - center.y) * scale * 0.58
    })

    // 星区边界
    ctx.strokeStyle = COLORS.boundary
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(cx, cy, size * 0.47, size * 0.47 * 0.58, 0, 0, Math.PI * 2)
    ctx.stroke()

    const localSystems = new Set(region.systems.map(item => item.id))
    const localLanes = layout.value.lanes.filter(lane => localSystems.has(lane.a) && localSystems.has(lane.b))
    const localGates = layout.value.gates.filter(lane => localSystems.has(lane.a) || localSystems.has(lane.b))

    const drawLane = (lane: { a: string; b: string; kind?: string }) => {
      const a = layout.value.systemIndex.get(lane.a)
      const b = layout.value.systemIndex.get(lane.b)
      if (!a || !b) return
      const pa = project(a.coords)
      const pb = project(b.coords)
      if (Math.max(Math.abs(pa.x - cx), Math.abs(pa.y - cy)) > size * 1.2 && Math.max(Math.abs(pb.x - cx), Math.abs(pb.y - cy)) > size * 1.2) return
      ctx!.strokeStyle = lane.kind === 'gate' ? COLORS.gate : COLORS.lane
      ctx!.lineWidth = lane.kind === 'gate' ? 1.2 : 0.8
      ctx!.setLineDash(lane.kind === 'gate' ? [3, 5] : [])
      ctx!.beginPath()
      ctx!.moveTo(pa.x, pa.y)
      ctx!.lineTo(pb.x, pb.y)
      ctx!.stroke()
    }

    localLanes.forEach(drawLane)
    localGates.forEach(drawLane)
    ctx.setLineDash([])

    const homePosition = gameStore.player.planets[0]?.position
    const scannedCount = regionScannedCount(region)

    for (const system of region.systems) {
      const p = project(system.coords)
      const isCurrent = system.index === state.system
      const isSelected = system.id === props.selectedSystemId
      const discovered = !!discoveredOf(system.galaxy, system.index)
      const isHome = !!homePosition && homePosition.galaxy === system.galaxy && homePosition.system === system.index
      const color = discovered || isCurrent || isHome ? economyColor(system.economy) : COLORS.unknown
      const radius = isCurrent ? 5.5 : discovered ? 3.8 : 2.5
      if (p.x < -30 || p.y < -30 || p.x > width + 30 || p.y > height + 30) continue

      ctx.shadowColor = color
      ctx.shadowBlur = isCurrent || isSelected ? 14 : 4
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0

      if (isHome) {
        ctx.strokeStyle = COLORS.own
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 4, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (isCurrent) {
        ctx.strokeStyle = COLORS.current
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 5, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (isSelected) {
        ctx.strokeStyle = COLORS.selected
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 8, 0, Math.PI * 2)
        ctx.stroke()
      }

      if (isCurrent || isSelected || discovered || isHome) {
        ctx.fillStyle = isCurrent ? COLORS.currentLabel : isHome ? COLORS.homeLabel : discovered ? COLORS.label : COLORS.labelMuted
        ctx.font = isCurrent ? '600 11px ui-sans-serif, system-ui, sans-serif' : '10px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText(systemName(system), p.x + 8, p.y + 3)
      }

      if (interactive) hitTargets.push({ kind: 'system', x: p.x, y: p.y, radius: 16, system })
    }

    drawCenteredLabel(`${regionName(region)} · ${t('galaxyMap.regionLabel')}`, cx, 96, 15, COLORS.label, '600')
    ctx.fillStyle = COLORS.labelMuted
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`${scannedCount} / ${region.systems.length} ${t('galaxyMap.scannedSystems')}`, cx, 115)
    drawCompass(ctx, width - 36, height - 36, 13, -Math.PI / 2)
  }

  const drawGalaxy = (state: MapState, interactive: boolean): void => {
    if (!ctx) return
    const { width, height } = canvasSize.value
    const cx = width / 2 + pan.x
    const cy = height / 2 + pan.y
    const size = Math.min(width, height)
    const space = LAYOUT_CONFIG.SPACE
    const selectedRegionLayout = props.selectedRegion
      ? layout.value.regions.find(region => region.region === props.selectedRegion)
      : null
    const focusProgress = selectedRegionLayout ? easeOutCubic((performance.now() - focusStartedAt) / focusDuration) : 0
    const center = selectedRegionLayout?.center ?? { x: space / 2, y: space / 2 }
    const scale = ((size * 0.5 * zoom.value) / (space * 0.47)) * (1 + focusProgress * 0.6)
    const project = (point: { x: number; y: number }) => ({
      x: cx + (point.x - center.x) * scale,
      y: cy + (point.y - center.y) * scale * 0.58
    })

    // 银河盘面
    const disk = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48)
    disk.addColorStop(0, COLORS.disk0)
    disk.addColorStop(0.4, COLORS.disk1)
    disk.addColorStop(1, COLORS.disk2)
    ctx.fillStyle = disk
    ctx.beginPath()
    ctx.ellipse(cx, cy, size * 0.48, size * 0.48 * 0.58, 0, 0, Math.PI * 2)
    ctx.fill()

    // 星区之间的星门联系
    const seen = new Set<string>()
    for (const gate of layout.value.gates) {
      const a = layout.value.systemIndex.get(gate.a)
      const b = layout.value.systemIndex.get(gate.b)
      if (!a || !b) continue
      const key = [a.id, b.id].sort().join('|')
      if (seen.has(key)) continue
      seen.add(key)
      const pa = project(layout.value.regions[a.region - 1]?.center ?? a.coords)
      const pb = project(layout.value.regions[b.region - 1]?.center ?? b.coords)
      ctx.strokeStyle = COLORS.gateLink
      ctx.lineWidth = 0.9
      ctx.setLineDash([4, 8])
      ctx.beginPath()
      ctx.moveTo(pa.x, pa.y)
      ctx.lineTo(pb.x, pb.y)
      ctx.stroke()
    }
    ctx.setLineDash([])

    for (const region of layout.value.regions) {
      const p = project(region.center)
      const isCurrent = region.region === regionOfGalaxy(state.galaxy)
      const isSelected = region.region === props.selectedRegion
      const scanned = regionScannedCount(region)
      const color = isCurrent ? COLORS.current : scanned > 0 ? COLORS.regionNode : COLORS.regionMuted
      const radius = isCurrent ? 8 : 6
      ctx.shadowColor = color
      ctx.shadowBlur = isCurrent || isSelected ? 18 : 6
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0

      if (isCurrent) {
        ctx.strokeStyle = COLORS.currentRing
        ctx.lineWidth = 1.3
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 5, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (isSelected) {
        ctx.strokeStyle = COLORS.selected
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius + 9, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.fillStyle = isCurrent ? COLORS.currentLabel : COLORS.labelMuted
      ctx.font = isCurrent ? '600 11px ui-sans-serif, system-ui, sans-serif' : '10px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(regionName(region), p.x + 12, p.y + 3)

      if (interactive) hitTargets.push({ kind: 'region', x: p.x, y: p.y, radius: 17, region })
    }

    drawCenteredLabel(t('galaxyMap.galaxyLabel'), cx, 96, 15, COLORS.label, '600')
    ctx.fillStyle = COLORS.labelMuted
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(t('galaxyMap.galaxyHint'), cx, 115)
    drawCompass(ctx, width - 36, height - 36, 13, -Math.PI / 2)
  }

  const drawCenteredLabel = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    color: string,
    weight = '400'
  ): void => {
    if (!ctx) return
    ctx.font = `${weight} ${fontSize}px ui-sans-serif, system-ui, sans-serif`
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.shadowColor = COLORS.labelShadow
    ctx.shadowBlur = 6
    ctx.fillText(text, x, y)
    ctx.shadowBlur = 0
  }

  const drawCompass = (
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    angle: number
  ): void => {
    context.strokeStyle = COLORS.compassLine
    context.lineWidth = 1
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.stroke()
    context.strokeStyle = COLORS.compassNeedle
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x + Math.cos(angle) * radius * 0.8, y + Math.sin(angle) * radius * 0.8)
    context.stroke()
    context.fillStyle = COLORS.compassText
    context.font = '8px ui-sans-serif, system-ui, sans-serif'
    context.textAlign = 'center'
    context.fillText('N', x, y - radius - 3)
  }

  const hitAt = (x: number, y: number): HitTarget | null => {
    let best: HitTarget | null = null
    let bestDistance = Infinity
    for (const target of hitTargets) {
      const distance = Math.hypot(target.x - x, target.y - y)
      if (distance <= target.radius && distance < bestDistance) {
        best = target
        bestDistance = distance
      }
    }
    return best
  }

  const makeHover = (target: HitTarget, x: number, y: number): HoverInfo => {
    if (target.kind === 'slot') {
      const { slot } = target
      const scanned = slot.planet ? !!discoveredOf(slot.planet.position.galaxy, slot.planet.position.system) : false
      const owner = isOwnPlanet(slot.planet)
        ? t('galaxyView.mine')
        : scanned
          ? slot.planet?.ownerId || t('galaxyView.emptySlot')
          : t('galaxyMap.unscanned')
      const lines = [`[${props.galaxy}:${props.system}:${slot.position}]`, owner]
      if (slot.planet && !scanned && !isOwnPlanet(slot.planet)) lines.push(t('galaxyMap.unscanned'))
      if (slot.moon) lines.push(t('galaxyMap.moon'))
      return {
        x: Math.min(x + 14, canvasSize.value.width - 240),
        y: Math.min(y + 14, canvasSize.value.height - 130),
        title: slotLabel(slot),
        subtitle: slot.planet ? t('galaxyMap.planet') : t('galaxyMap.emptyOrbit'),
        lines
      }
    }
    if (target.kind === 'system') {
      const discovered = discoveredOf(target.system.galaxy, target.system.index)
      const lines = [
        `[${target.system.galaxy}:${target.system.index}]`,
        `${t(`galaxy.economy.${target.system.economy}`)} · ${t('galaxyMap.danger')} ${target.system.danger}`,
        `${t('galaxyMap.wealth')} ${target.system.wealth}${target.system.hasStation ? ` · ${t('galaxyMap.station')}` : ''}`,
        discovered ? t('galaxyMap.scanned') : t('galaxyMap.unscanned')
      ]
      return {
        x: Math.min(x + 14, canvasSize.value.width - 240),
        y: Math.min(y + 14, canvasSize.value.height - 130),
        title: systemName(target.system),
        subtitle: `${regionLayout.value ? regionName(regionLayout.value) : ''} · ${t('galaxyMap.system')}`,
        lines
      }
    }
    const lines = [
      `${target.region.systems.length} ${t('galaxyMap.systems')}`,
      `${regionScannedCount(target.region)} ${t('galaxyMap.scannedSystems')}`,
      target.region.region === currentRegion.value ? t('galaxyMap.currentRegion') : t('galaxyMap.region')
    ]
    return {
      x: Math.min(x + 14, canvasSize.value.width - 240),
      y: Math.min(y + 14, canvasSize.value.height - 130),
      title: regionName(target.region),
      subtitle: t('galaxyMap.region'),
      lines
    }
  }

  const updateHover = (x: number, y: number): void => {
    const target = hitAt(x, y)
    hover.value = target ? makeHover(target, x, y) : null
  }

  const onPointerDown = (event: PointerEvent): void => {
    const canvas = canvasRef.value
    if (!canvas) return
    canvas.setPointerCapture(event.pointerId)
    const rect = canvas.getBoundingClientRect()
    pointerState.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top })
    dragOrigin = { x: event.clientX, y: event.clientY }
    moved = false
    if (pointerState.size === 2) {
      const points = [...pointerState.values()]
      pinchDistance = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y)
    }
  }

  const onPointerMove = (event: PointerEvent): void => {
    const canvas = canvasRef.value
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    const previous = pointerState.get(event.pointerId)
    pointerState.set(event.pointerId, point)

    if (pointerState.size === 2) {
      const points = [...pointerState.values()]
      const distance = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y)
      if (pinchDistance > 0) {
        zoom.value = Math.max(0.7, Math.min(2.6, zoom.value * (distance / pinchDistance)))
        pinchDistance = distance
        requestDraw()
      }
      moved = true
      return
    }

    if (previous && dragOrigin) {
      const dx = point.x - previous.x
      const dy = point.y - previous.y
      if (Math.abs(event.clientX - dragOrigin.x) + Math.abs(event.clientY - dragOrigin.y) > 5) {
        moved = true
        pan = { x: pan.x + dx, y: pan.y + dy }
        hover.value = null
        requestDraw()
        return
      }
    }

    updateHover(point.x, point.y)
  }

  const onPointerUp = (event: PointerEvent): void => {
    const canvas = canvasRef.value
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    const wasMoved = moved
    pointerState.delete(event.pointerId)
    if (pointerState.size === 0) {
      dragOrigin = null
      pinchDistance = 0
    }
    if (!wasMoved) {
      const target = hitAt(point.x, point.y)
      hover.value = null
      if (target?.kind === 'slot') emit('select-slot', target.slot)
      else if (target?.kind === 'system') emit('select-system', target.system)
      else if (target?.kind === 'region') emit('select-region', target.region)
    }
    moved = false
  }

  const onPointerLeave = (): void => {
    if (pointerState.size === 0) hover.value = null
  }

  const onWheel = (event: WheelEvent): void => {
    zoom.value = Math.max(0.7, Math.min(2.6, zoom.value * Math.exp(-event.deltaY * 0.0012)))
    requestDraw()
  }

  const zoomBy = (factor: number): void => {
    zoom.value = Math.max(0.7, Math.min(2.6, zoom.value * factor))
    requestDraw()
  }

  const resetView = (): void => {
    zoom.value = 1
    pan = { x: 0, y: 0 }
    requestDraw()
  }

  defineExpose({ zoomIn: () => zoomBy(1.2), zoomOut: () => zoomBy(1 / 1.2), resetView })

  watch([isDark, scenicNight], () => {
    applyThemeColors()
    requestDraw()
  })

  watch(
    () => props.view,
    view => {
      const from = { ...lastRendered }
      pan = { x: 0, y: 0 }
      zoom.value = 1
      introStartedAt = performance.now()
      systemStartedAt = performance.now()
      focusStartedAt = performance.now()
      transition = {
        from,
        to: { view, galaxy: props.galaxy, system: props.system },
        startedAt: performance.now()
      }
      requestDraw()
    }
  )

  watch(
    () => [props.galaxy, props.system],
    () => {
      introStartedAt = performance.now()
      systemStartedAt = performance.now()
      focusStartedAt = performance.now()
      if (!transition) requestDraw()
    }
  )

  watch(
    () => props.focusedSlotPosition,
    () => {
      focusStartedAt = performance.now()
      requestDraw()
    }
  )

  watch(
    () => [props.selectedSystemId, props.selectedRegion],
    () => {
      focusStartedAt = performance.now()
      requestDraw()
    }
  )

  watch(
    () => [props.slots, props.selectedPlanetId],
    () => {
      if (!transition) requestDraw()
    },
    { deep: true }
  )

  onMounted(() => {
    introStartedAt = performance.now()
    systemStartedAt = performance.now()
    focusStartedAt = performance.now()
    resizeObserver = new ResizeObserver(resize)
    if (wrapRef.value) resizeObserver.observe(wrapRef.value)
    resize()
  })

  onBeforeUnmount(() => {
    if (raf) window.cancelAnimationFrame(raf)
    if (motionRaf) window.cancelAnimationFrame(motionRaf)
    resizeObserver?.disconnect()
  })
</script>
