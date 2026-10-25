<template>
  <div class="scenic-background" aria-hidden="true">
    <div class="scenic-sky" :style="skyStyle" />
    <div class="scenic-twilight" :style="{ opacity: twilightOpacity }" />
    <div class="scenic-night" :style="{ opacity: nightOpacity }" />

    <div class="scenic-stars" :style="{ opacity: starOpacity, boxShadow: stars }" />
    <div class="scenic-galaxy" :style="{ opacity: galaxyOpacity }" />

    <div class="scenic-sun" :style="sunStyle" />
    <div class="scenic-moon" :style="moonStyle" />

    <div class="scenic-cloud scenic-cloud-a" :style="{ opacity: cloudOpacity }" />
    <div class="scenic-cloud scenic-cloud-b" :style="{ opacity: cloudOpacity * 0.7 }" />
    <div class="scenic-cloud scenic-cloud-c" :style="{ opacity: cloudOpacity * 0.55 }" />

    <div class="scenic-horizon" :style="{ opacity: 0.65 - nightOpacity * 0.35 }" />
    <div class="scenic-vignette" />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { DAY_SECONDS, NIGHT_SECONDS } from '@/config/factory/balance'

  const props = defineProps<{ phase: number }>()

  const dayEnd = DAY_SECONDS - NIGHT_SECONDS
  const phase = computed(() => ((props.phase % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS)
  const daylight = computed(() => {
    const p = phase.value
    const transition = 90
    if (p < transition) return p / transition
    if (p < dayEnd - transition) return 1
    if (p < dayEnd + transition) return 1 - (p - (dayEnd - transition)) / (transition * 2)
    return 0
  })
  const nightOpacity = computed(() => 1 - daylight.value)
  const twilightOpacity = computed(() => {
    const p = phase.value
    const dusk = Math.max(0, 1 - Math.abs(p - dayEnd) / 150)
    const dawn = p < 150 ? 1 - p / 150 : 0
    return Math.max(dusk, dawn) * 0.85
  })
  const starOpacity = computed(() => Math.pow(nightOpacity.value, 1.4))
  const galaxyOpacity = computed(() => Math.pow(nightOpacity.value, 1.2) * 0.8)
  const cloudOpacity = computed(() => daylight.value * 0.45)

  const dayProgress = computed(() => Math.min(1, Math.max(0, phase.value / dayEnd)))
  const nightProgress = computed(() => Math.min(1, Math.max(0, (phase.value - dayEnd) / NIGHT_SECONDS)))
  const sunStyle = computed(() => ({
    left: `${8 + dayProgress.value * 84}%`,
    top: `${58 - Math.sin(dayProgress.value * Math.PI) * 38}%`,
    opacity: Math.max(0, daylight.value)
  }))
  const moonStyle = computed(() => ({
    left: `${10 + nightProgress.value * 80}%`,
    top: `${55 - Math.sin(nightProgress.value * Math.PI) * 34}%`,
    opacity: Math.max(0, nightOpacity.value)
  }))

  const skyStyle = {
    background:
      'linear-gradient(180deg, #54a8df 0%, #8fd4ed 34%, #e6f4ef 62%, #ffe1ad 100%)'
  }

  const stars = computed(() => {
    let seed = 1337
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return (seed - 1) / 2147483646
    }
    return Array.from({ length: 140 }, () => {
      const x = Math.round(rand() * 100)
      const y = Math.round(rand() * 100)
      const size = rand() > 0.83 ? 2 : 1
      const alpha = (0.35 + rand() * 0.65).toFixed(2)
      return `${x}vw ${y}vh 0 ${size}px rgba(255,255,255,${alpha})`
    }).join(', ')
  })
</script>

<style scoped>
  .scenic-background {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    transition: background 1.2s linear;
  }

  .scenic-sky,
  .scenic-twilight,
  .scenic-night,
  .scenic-stars,
  .scenic-galaxy,
  .scenic-sun,
  .scenic-moon,
  .scenic-cloud,
  .scenic-horizon,
  .scenic-vignette {
    position: absolute;
    inset: 0;
  }

  .scenic-sky {
    transition: background 1.2s linear;
  }

  .scenic-twilight {
    background: linear-gradient(180deg, #352c61 0%, #a05c7b 38%, #ee9b74 68%, #ffd39b 100%);
    transition: opacity 1.2s linear;
  }

  .scenic-night {
    background: linear-gradient(180deg, #050b25 0%, #0d173d 42%, #17254c 72%, #273259 100%);
    transition: opacity 1.2s linear;
  }

  .scenic-stars {
    inset: -10%;
    width: 120%;
    height: 120%;
    border-radius: 50%;
    transition: opacity 1.8s linear;
    animation: scenic-twinkle 5s ease-in-out infinite alternate;
  }

  .scenic-galaxy {
    left: 18%;
    top: 34%;
    width: 64%;
    height: 22%;
    inset: auto;
    border-radius: 50%;
    transform: rotate(-24deg);
    background: radial-gradient(ellipse at center, rgba(174, 196, 255, 0.28), rgba(126, 105, 190, 0.12) 42%, transparent 72%);
    filter: blur(10px);
    transition: opacity 1.8s linear;
  }

  .scenic-sun {
    inset: auto;
    width: 7rem;
    height: 7rem;
    margin-left: -3.5rem;
    margin-top: -3.5rem;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #fffbe6 0%, #ffe28a 34%, #ffbd57 70%, rgba(255, 154, 63, 0) 100%);
    box-shadow: 0 0 4rem 1.2rem rgba(255, 201, 95, 0.35);
    transition: left 1.2s linear, top 1.2s linear, opacity 1.2s linear;
  }

  .scenic-moon {
    inset: auto;
    width: 3.4rem;
    height: 3.4rem;
    margin-left: -1.7rem;
    margin-top: -1.7rem;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #fffef0 0%, #e8ebff 45%, #b7c2ef 100%);
    box-shadow: 0 0 2.8rem 0.6rem rgba(175, 194, 255, 0.28);
    transition: left 1.2s linear, top 1.2s linear, opacity 1.2s linear;
  }

  .scenic-cloud {
    inset: auto;
    height: 22%;
    width: 34%;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(255, 255, 255, 0.78), rgba(255, 255, 255, 0) 70%);
    filter: blur(18px);
    transition: opacity 1.2s linear;
  }

  .scenic-cloud-a {
    left: -8%;
    top: 18%;
    animation: scenic-drift-a 42s ease-in-out infinite alternate;
  }

  .scenic-cloud-b {
    right: -10%;
    top: 30%;
    animation: scenic-drift-b 56s ease-in-out infinite alternate;
  }

  .scenic-cloud-c {
    left: 36%;
    top: 8%;
    width: 28%;
    height: 16%;
    animation: scenic-drift-a 34s ease-in-out infinite alternate-reverse;
  }

  .scenic-horizon {
    top: auto;
    bottom: -8%;
    height: 42%;
    background: radial-gradient(ellipse at center bottom, rgba(255, 220, 145, 0.52), transparent 72%);
    transition: opacity 1.2s linear;
  }

  .scenic-vignette {
    background: radial-gradient(ellipse at center, transparent 46%, rgba(5, 10, 25, 0.2) 100%);
  }

  @keyframes scenic-twinkle {
    from { filter: brightness(0.9); }
    to { filter: brightness(1.25); }
  }

  @keyframes scenic-drift-a {
    from { transform: translate3d(-2%, 0, 0) scale(1); }
    to { transform: translate3d(8%, 2%, 0) scale(1.08); }
  }

  @keyframes scenic-drift-b {
    from { transform: translate3d(4%, 0, 0) scale(1.05); }
    to { transform: translate3d(-7%, -2%, 0) scale(1); }
  }

  @media (prefers-reduced-motion: reduce) {
    .scenic-stars,
    .scenic-cloud {
      animation: none;
    }
  }
</style>
