import { onMounted, onUnmounted, watch, type Ref } from 'vue'
import { useGameStore } from '@/stores/gameStore'
import { useFactoryStore } from '@/stores/factoryStore'
import { DAY_SECONDS, NIGHT_SECONDS } from '@/config/factory/balance'

/**
 * 实验性昼夜主题：只覆盖核心语义色，保持浅色模式深字、深色模式浅字。
 * 不修改 destructive / 状态色，避免语义色在主题切换中失真。
 */
type Palette = Record<string, string>

const LIGHT_DAY: Palette = {
  background: 'oklch(0.96 0.012 85)',
  foreground: 'oklch(0.27 0.02 85)',
  card: 'oklch(0.985 0.008 85)',
  'card-foreground': 'oklch(0.27 0.02 85)',
  popover: 'oklch(0.985 0.008 85)',
  'popover-foreground': 'oklch(0.27 0.02 85)',
  primary: 'oklch(0.34 0.05 240)',
  'primary-foreground': 'oklch(0.99 0.005 85)',
  secondary: 'oklch(0.92 0.012 85)',
  'secondary-foreground': 'oklch(0.28 0.02 85)',
  muted: 'oklch(0.92 0.012 85)',
  'muted-foreground': 'oklch(0.48 0.022 85)',
  accent: 'oklch(0.92 0.012 85)',
  'accent-foreground': 'oklch(0.28 0.02 85)',
  border: 'oklch(0.85 0.015 85)',
  input: 'oklch(0.85 0.015 85)',
  ring: 'oklch(0.62 0.04 240)',
  sidebar: 'oklch(0.975 0.01 85)',
  'sidebar-foreground': 'oklch(0.27 0.02 85)',
  'sidebar-primary': 'oklch(0.34 0.05 240)',
  'sidebar-primary-foreground': 'oklch(0.99 0.005 85)',
  'sidebar-accent': 'oklch(0.92 0.012 85)',
  'sidebar-accent-foreground': 'oklch(0.28 0.02 85)',
  'sidebar-border': 'oklch(0.85 0.015 85)',
  'sidebar-ring': 'oklch(0.62 0.04 240)'
}

const LIGHT_NIGHT: Palette = {
  background: 'oklch(0.91 0.018 255)',
  foreground: 'oklch(0.22 0.025 255)',
  card: 'oklch(0.95 0.014 255)',
  'card-foreground': 'oklch(0.22 0.025 255)',
  popover: 'oklch(0.95 0.014 255)',
  'popover-foreground': 'oklch(0.22 0.025 255)',
  primary: 'oklch(0.3 0.06 255)',
  'primary-foreground': 'oklch(0.99 0.005 255)',
  secondary: 'oklch(0.86 0.02 255)',
  'secondary-foreground': 'oklch(0.22 0.025 255)',
  muted: 'oklch(0.86 0.02 255)',
  'muted-foreground': 'oklch(0.4 0.028 255)',
  accent: 'oklch(0.86 0.02 255)',
  'accent-foreground': 'oklch(0.22 0.025 255)',
  border: 'oklch(0.78 0.025 255)',
  input: 'oklch(0.78 0.025 255)',
  ring: 'oklch(0.52 0.05 255)',
  sidebar: 'oklch(0.93 0.016 255)',
  'sidebar-foreground': 'oklch(0.22 0.025 255)',
  'sidebar-primary': 'oklch(0.3 0.06 255)',
  'sidebar-primary-foreground': 'oklch(0.99 0.005 255)',
  'sidebar-accent': 'oklch(0.86 0.02 255)',
  'sidebar-accent-foreground': 'oklch(0.22 0.025 255)',
  'sidebar-border': 'oklch(0.78 0.025 255)',
  'sidebar-ring': 'oklch(0.52 0.05 255)'
}

const DARK_DAY: Palette = {
  background: 'oklch(0.15 0.014 75)',
  foreground: 'oklch(0.96 0.008 80)',
  card: 'oklch(0.19 0.016 75)',
  'card-foreground': 'oklch(0.96 0.008 80)',
  popover: 'oklch(0.19 0.016 75)',
  'popover-foreground': 'oklch(0.96 0.008 80)',
  primary: 'oklch(0.75 0.1 235)',
  'primary-foreground': 'oklch(0.13 0.02 255)',
  secondary: 'oklch(0.27 0.018 75)',
  'secondary-foreground': 'oklch(0.96 0.008 80)',
  muted: 'oklch(0.27 0.018 75)',
  'muted-foreground': 'oklch(0.7 0.02 75)',
  accent: 'oklch(0.27 0.018 75)',
  'accent-foreground': 'oklch(0.96 0.008 80)',
  border: 'oklch(0.31 0.02 75)',
  input: 'oklch(0.31 0.02 75)',
  ring: 'oklch(0.62 0.06 235)',
  sidebar: 'oklch(0.17 0.015 75)',
  'sidebar-foreground': 'oklch(0.96 0.008 80)',
  'sidebar-primary': 'oklch(0.75 0.1 235)',
  'sidebar-primary-foreground': 'oklch(0.13 0.02 255)',
  'sidebar-accent': 'oklch(0.27 0.018 75)',
  'sidebar-accent-foreground': 'oklch(0.96 0.008 80)',
  'sidebar-border': 'oklch(0.31 0.02 75)',
  'sidebar-ring': 'oklch(0.62 0.06 235)'
}

const DARK_NIGHT: Palette = {
  background: 'oklch(0.11 0.022 258)',
  foreground: 'oklch(0.96 0.008 250)',
  card: 'oklch(0.16 0.022 258)',
  'card-foreground': 'oklch(0.96 0.008 250)',
  popover: 'oklch(0.16 0.022 258)',
  'popover-foreground': 'oklch(0.96 0.008 250)',
  primary: 'oklch(0.72 0.1 250)',
  'primary-foreground': 'oklch(0.1 0.02 258)',
  secondary: 'oklch(0.25 0.026 258)',
  'secondary-foreground': 'oklch(0.96 0.008 250)',
  muted: 'oklch(0.25 0.026 258)',
  'muted-foreground': 'oklch(0.72 0.022 250)',
  accent: 'oklch(0.25 0.026 258)',
  'accent-foreground': 'oklch(0.96 0.008 250)',
  border: 'oklch(0.29 0.03 258)',
  input: 'oklch(0.29 0.03 258)',
  ring: 'oklch(0.62 0.06 250)',
  sidebar: 'oklch(0.13 0.022 258)',
  'sidebar-foreground': 'oklch(0.96 0.008 250)',
  'sidebar-primary': 'oklch(0.72 0.1 250)',
  'sidebar-primary-foreground': 'oklch(0.1 0.02 258)',
  'sidebar-accent': 'oklch(0.25 0.026 258)',
  'sidebar-accent-foreground': 'oklch(0.96 0.008 250)',
  'sidebar-border': 'oklch(0.29 0.03 258)',
  'sidebar-ring': 'oklch(0.62 0.06 250)'
}

const PALETTE_KEYS = Object.keys(LIGHT_DAY)

function parseOklch(value: string): [number, number, number] | null {
  const match = value.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*[\d.]+)?\)/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function mixColor(a: string, b: string, t: number): string {
  const left = parseOklch(a)
  const right = parseOklch(b)
  if (!left || !right) return t < 0.5 ? a : b
  const [l1, c1, h1] = left
  const [l2, c2, h2] = right
  const l = l1 + (l2 - l1) * t
  const c = c1 + (c2 - c1) * t
  const h = h1 + (h2 - h1) * t
  return `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`
}

function daylightFactor(seconds: number): number {
  const phase = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
  const dayEnd = DAY_SECONDS - NIGHT_SECONDS
  const transition = 90
  if (phase < transition) return phase / transition
  if (phase < dayEnd - transition) return 1
  if (phase < dayEnd + transition) return 1 - (phase - (dayEnd - transition)) / (transition * 2)
  return 0
}

export function useDayNightTheme(isDark: Ref<boolean>) {
  const gameStore = useGameStore()
  const factoryStore = useFactoryStore()

  const clearOverrides = () => {
    if (typeof document === 'undefined') return
    for (const key of PALETTE_KEYS) document.documentElement.style.removeProperty(`--${key}`)
  }

  const apply = () => {
    if (typeof document === 'undefined') return
    const immersive = Boolean(gameStore.dayNightTheme && gameStore.player.backgroundEnabled)
    document.documentElement.classList.toggle('immersive-ui', immersive)
    if (!gameStore.dayNightTheme) {
      clearOverrides()
      return
    }
    const factor = daylightFactor(factoryStore.lastTickAt)
    const from = isDark.value ? DARK_NIGHT : LIGHT_NIGHT
    const to = isDark.value ? DARK_DAY : LIGHT_DAY
    const root = document.documentElement
    for (const key of PALETTE_KEYS) {
      const value = from[key]
      const target = to[key]
      if (value && target) root.style.setProperty(`--${key}`, mixColor(value, target, factor))
    }
  }

  watch(
    [() => gameStore.dayNightTheme, () => gameStore.player.backgroundEnabled, isDark, () => factoryStore.lastTickAt],
    () => {
      // 动态昼夜主题固定使用日间模式，避免深色背景再次叠一层夜景色
      if (gameStore.dayNightTheme && isDark.value) isDark.value = false
      apply()
    },
    { immediate: true }
  )
  onMounted(apply)
  onUnmounted(() => {
    clearOverrides()
    document.documentElement.classList.remove('immersive-ui')
  })
}
