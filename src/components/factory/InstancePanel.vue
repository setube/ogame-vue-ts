<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <ScrollableDialogContent v-if="instance" container-class="sm:max-w-3xl max-h-[88vh]">
      <template #header>
        <DialogHeader>
          <DialogTitle class="flex flex-wrap items-center gap-2">
            <FactoryIcon :id="instance.type" size="md" class="text-foreground" />
            {{ def.name }}
            <Badge variant="secondary">Lv {{ instance.level }}</Badge>
            <Badge variant="outline" class="text-[10px] font-normal">格 ({{ instance.x }}, {{ instance.y }})</Badge>
            <Badge v-if="instance.type === 'lab'" variant="outline" class="text-[10px] font-normal">
              研究速度 ×{{ labSpeed.toFixed(2) }}
            </Badge>
            <Badge v-else-if="def.categories.length || def.yieldPerSlot || instance.type === 'rocketSilo'" variant="outline" class="text-[10px] font-normal">
              产能 ×{{ levelSpeed.toFixed(2) }}
            </Badge>
            <Badge v-if="instance.type === 'turret'" variant="outline" class="text-[10px] font-normal">
              伤害 ×{{ turretDamageMultiplier.toFixed(2) }}
            </Badge>
            <Badge v-if="instance.level < MAX_LEVEL" variant="outline" class="gap-1 py-1 text-[10px] font-normal">
              <span>升级所需:</span>
              <span v-for="(n, id) in upgradeTargetCost" :key="id" class="inline-flex items-center gap-0.5">
                <FactoryIcon :id="String(id)" size="xs" />
                <span>{{ n }}</span>
              </span>
            </Badge>
            <Badge v-else variant="outline" class="text-[10px] font-normal">已满级</Badge>
            <Badge variant="outline" class="gap-1 text-[10px] font-normal tabular-nums" :class="powerToneClass" title="实际消耗 / 预期需求">
              <Zap class="h-3 w-3" />
              {{ formatPower(actualPower) }}/{{ formatPower(powerDemand) }}
            </Badge>
          </DialogTitle>
          <DialogDescription>{{ def.description }}</DialogDescription>
        </DialogHeader>
      </template>

      <!-- 状态与操作：全部只使用图标 -->
      <div class="mb-4 flex flex-wrap items-center gap-1.5">
        <Button
          v-if="def.canElectrify"
          variant="outline"
          size="icon"
          :title="instance.coalMode ? '当前燃煤，点击切换为电驱' : '当前电驱，点击切换为燃煤'"
          @click="store.toggleCoalMode(instance.id)"
        >
          <FactoryIcon v-if="instance.coalMode" id="coal" size="md" />
          <Zap v-else class="h-4 w-4 text-emerald-500" />
        </Button>
        <Button
          v-else-if="def.coalPerSlot"
          variant="outline"
          size="icon"
          disabled
          title="仅燃煤，不可切换"
          class="opacity-45"
        >
          <FactoryIcon id="coal" size="md" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          :class="instance.enabled ? 'text-red-500 hover:text-red-500' : 'text-blue-500 hover:text-blue-500'"
          :title="instance.enabled ? '停用建筑' : '启用建筑'"
          @click="store.toggleBuilding(instance.id)"
        >
          <PowerOff v-if="instance.enabled" class="h-4 w-4" />
          <Power v-else class="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          :class="canUpgrade ? 'text-blue-500 hover:text-blue-500' : 'text-muted-foreground/40'"
          :title="canUpgrade ? '升级建筑' : '升级条件不足'"
          @click="onUpgrade"
        >
          <ArrowUpCircle class="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" class="text-destructive hover:text-destructive" title="拆除建筑" @click="demolishOpen = true">
          <Trash2 class="h-4 w-4" />
        </Button>
      </div>

      <!-- 火力发电厂 / 核反应堆：机械槽位、燃料与冷却水 -->
      <div v-if="isPowerPlant" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-medium">{{ powerMachineLabel }}槽位</div>
          <div class="flex items-center gap-1">
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" @click="installAllPowerMachines">
              <Wand2 class="h-3 w-3" />全部安装
            </Button>
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" @click="clearAllPowerMachines">
              <Eraser class="h-3 w-3" />全部清空
            </Button>
            <span class="ml-1 text-xs text-muted-foreground">{{ installedPowerMachines }} / {{ instance.slots.length }} 槽</span>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div v-for="(slot, index) in instance.slots" :key="index" class="rounded-lg border bg-muted/20 p-2">
            <div class="mb-1 flex items-center justify-between">
              <span class="text-[11px] text-muted-foreground">槽 {{ index + 1 }}</span>
              <Badge variant="outline" class="text-[10px]">{{ STATUS_LABEL[slot.status] }}</Badge>
            </div>
            <div v-if="slot.powerMachine" class="flex flex-col items-center gap-1 py-1">
              <FactoryIcon :id="slot.powerMachine" size="lg" />
              <span class="text-[11px] font-medium">{{ powerMachineLabel }}</span>
              <span class="text-[10px] text-muted-foreground">{{ formatPower(powerPerMachine) }}</span>
              <Button variant="ghost" size="sm" class="h-6 px-2 text-[10px] text-destructive" @click="setPowerMachine(index, false)">移除</Button>
            </div>
            <Button v-else variant="outline" class="h-20 w-full flex-col gap-1" @click="setPowerMachine(index, true)">
              <FactoryIcon :id="powerMachineIcon" size="lg" />
              <span class="text-[11px]">安装{{ powerMachineLabel }}</span>
            </Button>
          </div>
        </div>

        <div v-if="instance.type === 'boiler'" class="rounded-md border bg-muted/20 p-2">
          <div class="mb-1.5 text-[11px] font-medium">燃料类型</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="fuel in powerFuelOptions"
              :key="fuel.id"
              type="button"
              class="flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors hover:bg-muted/70"
              :class="fuel.id === currentFuel ? 'border-primary/50 bg-primary/10' : ''"
              @click="chooseFuel(fuel.id)"
            >
              <FactoryIcon :id="fuel.id" size="sm" />
              {{ fuel.label }}
            </button>
          </div>
          <div class="mt-1 text-[10px]" :class="currentFuelStock <= 0 ? 'text-destructive' : 'text-muted-foreground'">
            当前燃料：{{ currentFuelLabel }} · 库存 {{ formatNumber(currentFuelStock) }}
            <span v-if="currentFuelStock <= 0"> — 请先补充燃料</span>
          </div>
          <div v-if="def.powerSlots === 'steamTurbine'" class="mt-1 text-[10px] text-muted-foreground">
            乏燃料：{{ formatNumber(depletedFuelStock) }} 根 · 可在离心机中回收铀-238
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="rounded-md border bg-muted/20 p-2">
            <div class="text-muted-foreground">冷却水</div>
            <div class="font-medium tabular-nums">{{ (store.factory.fluids.water ?? 0).toFixed(0) }} 单位</div>
            <div class="text-[10px] text-muted-foreground">每台 {{ waterPerMachine.toFixed(0) }}/秒</div>
          </div>
          <div class="rounded-md border bg-muted/20 p-2">
            <div class="text-muted-foreground">燃料消耗</div>
            <div class="font-medium">{{ currentFuelLabel }}</div>
            <div class="text-[10px] text-muted-foreground">{{ fuelRateText }}</div>
          </div>
        </div>
      </div>

      <!-- 采掘/排空建筑：图标选择产出或待排空流体 -->
      <div v-else-if="isMiner || isVent" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-medium">{{ isVent ? '排空流体' : def.id === 'waterPump' ? '产出选择' : '矿种分配' }}</div>
          <div class="flex flex-wrap items-center gap-1">
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="清空本建筑全部槽位" @click="quickClear">
              <Eraser class="h-3 w-3" />清空
            </Button>
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="把所有槽位同步为先配置的槽位" @click="quickSync">
              <Copy class="h-3 w-3" />同步首槽
            </Button>
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="用已配置槽位补齐空槽" @click="quickFill">
              <PaintBucket class="h-3 w-3" />补齐空槽
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="h-7 gap-1 px-2 text-[10px]"
              :disabled="!lastPick"
              title="把上次选择应用到全部槽位"
              @click="quickApplyLast"
            >
              <Wand2 class="h-3 w-3" />应用上次
            </Button>
            <span class="ml-1 text-xs text-muted-foreground">{{ usedSlots }} / {{ instance.slots.length }} 槽</span>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div v-for="(slot, index) in instance.slots" :key="index" class="rounded-lg border bg-muted/20 p-2">
            <div class="mb-1 flex items-center justify-between">
              <span class="text-[11px] text-muted-foreground">槽 {{ index + 1 }}</span>
              <Badge variant="outline" class="text-[10px]">{{ STATUS_LABEL[slot.status] }}</Badge>
            </div>

            <Popover>
              <PopoverTrigger as-child>
                <Button variant="outline" class="h-16 w-full flex-col gap-1 px-1">
                  <FactoryIcon v-if="slot.recipeId" :id="slot.recipeId" size="lg" />
                  <span class="max-w-full truncate text-[11px]">
                    {{ slot.recipeId ? MATERIALS[slot.recipeId as MaterialId].name : (isVent ? '选择流体' : '选择产出') }}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-72 p-2" side="bottom" align="start">
                <div class="mb-2 text-[11px] text-muted-foreground">{{ isVent ? '选择要排空的流体' : '选择本槽产出' }}</div>
                <div class="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto">
                  <button
                    v-for="ore in slotOptions"
                    :key="ore"
                    type="button"
                    class="flex items-center gap-2 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70 disabled:cursor-not-allowed disabled:opacity-40"
                    :class="slot.recipeId === ore ? 'border-primary/50 bg-primary/10' : ''"
                    :disabled="isOreLocked(ore)"
                    @click="onOre(index, ore)"
                  >
                    <FactoryIcon :id="ore" size="md" />
                    <span class="min-w-0 flex-1 truncate text-[11px]">{{ MATERIALS[ore].name }}</span>
                    <Lock v-if="isOreLocked(ore)" class="h-3 w-3 shrink-0" />
                  </button>
                </div>
                <Button variant="ghost" size="sm" class="mt-2 w-full text-xs" @click="onOre(index, 'none')">清空此槽</Button>
              </PopoverContent>
            </Popover>

            <div v-if="isVent" class="mt-2 text-[10px] text-muted-foreground">
              排空 {{ ((def.ventPerSlot ?? 5) * instance.level).toFixed(0) }} 单位/秒 · 当前库存 {{ (store.factory.fluids[slot.recipeId as MaterialId] ?? 0).toFixed(0) }}
            </div>
            <template v-else>
              <Progress :model-value="progressOf(slot)" class="mt-2 h-1.5" />
              <div class="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>产出进度</span>
                <span class="tabular-nums">{{ progressOf(slot).toFixed(0) }}%</span>
              </div>
            </template>
          </div>
        </div>
      </div>

      <!-- 生产建筑：每个槽用图标选择配方 -->
      <div v-else-if="def.categories.length" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-medium">生产槽位</div>
          <div class="flex flex-wrap items-center gap-1">
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="清空本建筑全部槽位" @click="quickClear">
              <Eraser class="h-3 w-3" />清空
            </Button>
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="把所有槽位同步为先配置的槽位" @click="quickSync">
              <Copy class="h-3 w-3" />同步首槽
            </Button>
            <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-[10px]" title="用已配置槽位补齐空槽" @click="quickFill">
              <PaintBucket class="h-3 w-3" />补齐空槽
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="h-7 gap-1 px-2 text-[10px]"
              :disabled="!lastPick"
              title="把上次选择的配方应用到全部槽位"
              @click="quickApplyLast"
            >
              <Wand2 class="h-3 w-3" />应用上次
            </Button>
            <span class="ml-1 text-xs text-muted-foreground">{{ usedSlots }} / {{ instance.slots.length }} 槽</span>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div v-for="(slot, index) in instance.slots" :key="index" class="rounded-lg border bg-muted/20 p-2">
            <div class="mb-1 flex items-center justify-between">
              <span class="text-[11px] text-muted-foreground">槽 {{ index + 1 }}</span>
              <Badge variant="outline" class="text-[10px]">{{ STATUS_LABEL[slot.status] }}</Badge>
            </div>

            <Popover>
              <PopoverTrigger as-child>
                <Button variant="outline" class="h-20 w-full flex-col gap-1 px-1">
                  <FactoryIcon v-if="slot.recipeId" :id="outputOf(slot.recipeId)" size="lg" />
                  <span class="max-w-full truncate text-[11px]">
                    {{ slot.recipeId ? recipeName(slot.recipeId) : '选择配方' }}
                  </span>
                  <span v-if="slot.recipeId" class="max-w-full truncate text-[10px] text-muted-foreground">
                    产出 {{ outputName(slot.recipeId) }}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent class="w-80 p-2" side="bottom" align="start">
                <div class="mb-2 text-[11px] text-muted-foreground">选择本槽配方</div>
                <div class="grid max-h-72 grid-cols-2 gap-1 overflow-y-auto">
                  <button
                    v-for="recipe in recipeOptions"
                    :key="recipe.id"
                    type="button"
                    class="flex items-center gap-2 rounded-md border p-1.5 text-left transition-colors hover:bg-muted/70"
                    :class="slot.recipeId === recipe.id ? 'border-primary/50 bg-primary/10' : ''"
                    @click="onRecipe(index, recipe.id)"
                  >
                    <FactoryIcon :id="outputOf(recipe.id)" size="md" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[11px]">{{ recipe.name }}</span>
                      <span class="block truncate text-[10px] text-muted-foreground">{{ CATEGORY_LABEL[recipe.category] }}</span>
                    </span>
                  </button>
                </div>
                <Button variant="ghost" size="sm" class="mt-2 w-full text-xs" @click="onRecipe(index, null)">清空此槽</Button>
              </PopoverContent>
            </Popover>

            <Progress :model-value="progressOf(slot)" class="mt-2 h-1.5" />
            <div class="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>产出进度</span>
              <span class="tabular-nums">{{ progressOf(slot).toFixed(0) }}%</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 模块 -->
      <div v-if="def.moduleSlots" class="mt-4 space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-sm font-medium">模块</div>
          <div class="text-xs text-muted-foreground">{{ instance.modules.length }} / {{ moduleCapacity }}</div>
        </div>
        <div class="grid gap-2 sm:grid-cols-3">
          <div v-for="m in MODULE_META" :key="m.type" class="rounded-md border p-2">
            <div class="mb-1 flex items-center justify-between text-xs">
              <span class="font-medium">{{ m.name }}</span>
              <span class="text-muted-foreground">{{ m.effect }}</span>
            </div>
            <div class="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" @click="onModule(m.type, countOf(m.type) - 1)">
                <Minus class="h-3 w-3" />
              </Button>
              <span class="w-6 text-center text-sm tabular-nums">{{ countOf(m.type) }}</span>
              <Button variant="outline" size="icon-sm" @click="onModule(m.type, countOf(m.type) + 1)">
                <Plus class="h-3 w-3" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      <!-- 拆除确认 -->
      <Dialog v-model:open="demolishOpen">
        <DialogContent class="sm:max-w-md">
          <DialogHeader>
            <DialogTitle class="flex items-center gap-2 text-destructive"><AlertTriangle class="h-5 w-5" />拆除 {{ def.name }}</DialogTitle>
            <DialogDescription>拆除后返还一半基础材料，已配置的配方与模块会一并移除。</DialogDescription>
          </DialogHeader>
          <div class="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            <AlertTriangle class="h-4 w-4 shrink-0" />
            确定要拆除 Lv{{ instance.level }} 的{{ def.name }}吗？
          </div>
          <DialogFooter class="flex justify-end gap-2">
            <Button variant="outline" size="icon" title="取消" @click="demolishOpen = false"><X class="h-4 w-4" /></Button>
            <Button size="icon" class="bg-destructive text-white hover:bg-destructive/90" title="确认拆除" @click="confirmDemolish"><Trash2 class="h-4 w-4" /></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollableDialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { AlertTriangle, ArrowUpCircle, Copy, Eraser, Lock, Minus, PaintBucket, Plus, Power, PowerOff, Trash2, Wand2, X, Zap } from 'lucide-vue-next'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ScrollableDialogContent } from '@/components/ui/dialog'
  import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
  import { Progress } from '@/components/ui/progress'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { BUILDINGS } from '@/config/factory/buildings'
  import { MATERIALS, MINEABLE, FLUIDS } from '@/config/factory/materials'
  import { RECIPES, RECIPE_MAP } from '@/config/factory/recipes'
  import { EQUIPMENT_ICON, EQUIPMENT_META, SUIT_ICON } from '@/config/factory/equipment'
  import { PAYLOAD_ICON, PAYLOAD_NAME } from '@/config/factory/payloads'
  import { MAX_LEVEL, TURRET_LEVEL_DAMAGE_BONUS, BOILER_COAL_PER_SECOND, BOILER_SOLID_FUEL_PER_SECOND, BOILER_GAS_PER_SECOND, STEAM_ENGINE_POWER, STEAM_ENGINE_WATER_PER_SECOND, STEAM_TURBINE_POWER, STEAM_TURBINE_WATER_PER_SECOND, REACTOR_FUEL_PER_SECOND } from '@/config/factory/balance'
  import { isRecipeUnlocked, buildingLevelSpeed, buildingPowerDemand, labResearchSpeed, upgradeDeltaCost } from '@/logic/factory/engine'
  import { toast } from 'vue-sonner'
  import type { BuildingId, MaterialId, ModuleType, PowerFuel, RecipeCategory, Slot, SlotStatus } from '@/types/factory'

  const props = defineProps<{ open: boolean; instanceId: string | null }>()
  const emit = defineEmits<{ 'update:open': [boolean] }>()

  const store = useFactoryStore()
  const demolishOpen = ref(false)
  const lastOre = ref<MaterialId | null>(null)
  const lastRecipe = ref<string | null>(null)

  const instance = computed(() => store.factory.buildings.find(b => b.id === props.instanceId) ?? null)
  const def = computed(() => BUILDINGS[(instance.value?.type ?? 'mine') as BuildingId])
  const isMiner = computed(() => Boolean(def.value.yieldPerSlot))
  const isVent = computed(() => def.value.id === 'ventValve')
  const isPowerPlant = computed(() => Boolean(def.value.powerSlots))
  const powerMachineLabel = computed(() => def.value.powerSlots === 'steamTurbine' ? '汽轮机' : '蒸汽机')
  const powerMachineIcon = computed(() => def.value.powerSlots ?? 'steamEngine')
  const installedPowerMachines = computed(() =>
    instance.value?.slots.filter(slot => slot.powerMachine === def.value.powerSlots).length ?? 0
  )
  const powerPerMachine = computed(() =>
    def.value.powerPerMachine ?? (def.value.powerSlots === 'steamTurbine' ? STEAM_TURBINE_POWER : STEAM_ENGINE_POWER)
  )
  const waterPerMachine = computed(() =>
    def.value.waterPerMachine ?? (def.value.powerSlots === 'steamTurbine' ? STEAM_TURBINE_WATER_PER_SECOND : STEAM_ENGINE_WATER_PER_SECOND)
  )
  const powerFuelOptions: Array<{ id: PowerFuel; label: string }> = [
    { id: 'coal', label: '煤炭' },
    { id: 'solidFuel', label: '固体燃料' },
    { id: 'petroleumGas', label: '石油气' }
  ]
  const currentFuel = computed<PowerFuel>(() => instance.value?.fuelType ?? 'coal')
  const currentFuelLabel = computed(() =>
    def.value.powerSlots === 'steamTurbine'
      ? '核燃料棒'
      : powerFuelOptions.find(fuel => fuel.id === currentFuel.value)?.label ?? '煤炭'
  )
  const currentFuelStock = computed(() => {
    if (def.value.powerSlots === 'steamTurbine') return store.factory.stock.nuclearFuelCell ?? 0
    if (currentFuel.value === 'petroleumGas') return store.factory.fluids.petroleumGas ?? 0
    return store.factory.stock[currentFuel.value] ?? 0
  })
  const depletedFuelStock = computed(() => store.factory.stock.depletedNuclearFuelCell ?? 0)
  const fuelRateText = computed(() => {
    if (def.value.powerSlots === 'steamTurbine') return `${REACTOR_FUEL_PER_SECOND.toFixed(3)} 根/秒/台`
    const rate = currentFuel.value === 'petroleumGas' ? BOILER_GAS_PER_SECOND : currentFuel.value === 'solidFuel' ? BOILER_SOLID_FUEL_PER_SECOND : BOILER_COAL_PER_SECOND
    return `${rate.toFixed(3)} 单位/秒/台`
  })
  function formatNumber(value: number): string {
    if (value >= 10000) return `${(value / 10000).toFixed(1)}万`
    if (Number.isInteger(value)) return String(value)
    return value.toFixed(1)
  }
  function formatPower(value: number): string {
    if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}MW`
    return `${Math.round(value)}kW`
  }
  function setPowerMachine(index: number, install: boolean): void {
    if (!instance.value || !def.value.powerSlots) return
    store.setPowerMachine(instance.value.id, index, install ? def.value.powerSlots : null)
  }
  function installAllPowerMachines(): void {
    if (!instance.value || !def.value.powerSlots) return
    store.batchConfigure(
      [instance.value.id],
      instance.value.type,
      instance.value.slots.map(slot => ({ recipeId: slot.recipeId, powerMachine: def.value.powerSlots }))
    )
  }
  function clearAllPowerMachines(): void {
    if (!instance.value) return
    store.batchConfigure(
      [instance.value.id],
      instance.value.type,
      instance.value.slots.map(slot => ({ recipeId: slot.recipeId, powerMachine: null }))
    )
  }
  function chooseFuel(fuel: PowerFuel): void {
    if (!instance.value) return
    const ok = store.setPowerFuel(instance.value.id, fuel)
    if (!ok) {
      toast.error('燃料切换失败')
      return
    }
    // 联机命令是异步回包的；先本地更新高亮，避免玩家误以为没有切换成功
    instance.value.fuelType = fuel
    const label = powerFuelOptions.find(option => option.id === fuel)?.label ?? fuel
    toast.success(`火力发电厂已切换为：${label}`)
  }
  const isFluidSlot = computed(() => isMiner.value || isVent.value)
  const upgradeTargetCost = computed(() =>
    instance.value ? upgradeDeltaCost(def.value.id, instance.value.level) : {}
  )
  const labSpeed = computed(() =>
    instance.value?.type === 'lab' ? labResearchSpeed(instance.value) : 1
  )
  const levelSpeed = computed(() => instance.value ? buildingLevelSpeed(instance.value) : 1)
  const powerDemand = computed(() =>
    instance.value ? buildingPowerDemand(store.factory, instance.value) : 0
  )
  const actualPower = computed(() => powerDemand.value * Math.min(1, store.factory.powerRatio ?? 1))
  const powerToneClass = computed(() => {
    if (powerDemand.value <= 0) return 'border-border text-muted-foreground'
    const ratio = store.factory.powerRatio ?? 1
    if (ratio >= 0.999) return 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
    if (ratio > 0) return 'border-amber-500/40 text-amber-600 dark:text-amber-400'
    return 'border-destructive/40 text-destructive'
  })
  const turretDamageMultiplier = computed(() =>
    instance.value?.type === 'turret'
      ? 1 + Math.max(0, instance.value.level - 1) * TURRET_LEVEL_DAMAGE_BONUS
      : 1
  )
  const canUpgrade = computed(() => Boolean(instance.value) && instance.value!.level < MAX_LEVEL && affordable(upgradeTargetCost.value))
  const lastPick = computed(() => (isFluidSlot.value ? lastOre.value : lastRecipe.value))
  watch(
    () => props.instanceId,
    () => {
      lastOre.value = null
      lastRecipe.value = null
    }
  )
  const hasNuclear = computed(() => store.factory.techs.includes('nuclear'))
  const oreOptions = computed<MaterialId[]>(() => {
    if (def.value.id === 'waterPump') return ['water']
    if (def.value.id === 'oilWell') return ['crudeOil']
    return MINEABLE
  })
  const slotOptions = computed<MaterialId[]>(() => (isVent.value ? FLUIDS : oreOptions.value))

  function isOreLocked(ore: MaterialId): boolean {
    return !isVent.value && ore === 'uraniumOre' && !hasNuclear.value
  }

  const STATUS_LABEL: Record<SlotStatus, string> = {
    running: '运行',
    starved: '断料',
    blocked: '堵塞',
    undervolt: '欠压',
    throttled: '限流',
    idle: '空闲',
    standby: '备用'
  }

  const CATEGORY_LABEL: Record<RecipeCategory, string> = {
    smelt: '冶炼',
    craft: '制造',
    chem: '化工',
    oil: '炼油',
    centrifuge: '离心',
    science: '科技包',
    military: '军事',
    salvage: '拆解',
    payload: '载荷',
    equipment: '装备'
  }

  const MODULE_META: { type: ModuleType; name: string; effect: string }[] = [
    { type: 'speed', name: '速度模块', effect: '速度 +20%' },
    { type: 'productivity', name: '产能模块', effect: '产出 +10%' },
    { type: 'efficiency', name: '效率模块', effect: '能耗 −30%' }
  ]

  const moduleCapacity = computed(() => Math.floor((instance.value?.level ?? 1) / 4) + (store.factory.techs.includes('robotLogistics') ? 1 : 0))
  const usedSlots = computed(() => instance.value?.slots.filter(s => s.recipeId).length ?? 0)

  const recipeOptions = computed(() =>
    RECIPES.filter(recipe => def.value.categories.includes(recipe.category) && isRecipeUnlocked(store.factory, recipe.id)).sort((a, b) =>
      a.name.localeCompare(b.name)
    )
  )

  function recipeName(recipeId: string): string {
    return RECIPE_MAP[recipeId]?.name ?? recipeId
  }

  function outputOf(recipeId: string): string {
    const recipe = RECIPE_MAP[recipeId]
    if (recipe?.icon) return recipe.icon
    if (recipe?.equipmentOutput) return EQUIPMENT_ICON[recipe.equipmentOutput] ?? 'placeholder'
    if (recipe?.payloadOutput) return PAYLOAD_ICON[recipe.payloadOutput] ?? 'placeholder'
    if (recipe?.suitOutput) return SUIT_ICON[recipe.suitOutput] ?? 'placeholder'
    if (recipe?.randomOutput?.pool.length) return recipe.randomOutput.pool[0]!
    return (Object.keys(recipe?.outputs ?? {})[0] as MaterialId | undefined) ?? 'ironPlate'
  }

  function outputName(recipeId: string): string {
    const recipe = RECIPE_MAP[recipeId]
    if (recipe?.equipmentOutput) return EQUIPMENT_META[recipe.equipmentOutput]?.name ?? recipe.equipmentOutput
    if (recipe?.payloadOutput) return PAYLOAD_NAME[recipe.payloadOutput] ?? recipe.payloadOutput
    if (recipe?.suitOutput) return recipe.suitOutput === 'reinforced' ? '强化工程服' : recipe.suitOutput === 'modular' ? '模块化工程服' : '基础工程服'
    if (recipe?.randomOutput?.pool.length) return `随机矿石（${recipe.randomOutput.pool.map(id => MATERIALS[id]?.name ?? id).join(' / ')}）`
    const id = outputOf(recipeId)
    return MATERIALS[id as MaterialId]?.name ?? id
  }

  function progressOf(slot: Slot): number {
    return Math.min(100, Math.max(0, (slot.progress ?? 0) * 100))
  }

  function onOre(index: number, ore: string) {
    if (!instance.value) return
    const value = ore === 'none' ? null : (ore as MaterialId)
    store.assignOre(instance.value.id, index, value)
    if (value) lastOre.value = value
  }

  function onRecipe(index: number, recipeId: string | null) {
    if (!instance.value) return
    store.setSlot(instance.value.id, index, recipeId)
    if (recipeId) lastRecipe.value = recipeId
  }

  function firstConfiguredSlot(): string | null {
    return instance.value?.slots.find(slot => slot.recipeId)?.recipeId ?? null
  }

  function applySourceToAll(source: string): number {
    if (!instance.value) return 0
    const result = store.batchConfigure(
      [instance.value.id],
      instance.value.type,
      instance.value.slots.map(slot => ({ recipeId: source, powerMachine: slot.powerMachine }))
    )
    return result.ok ? (result.batchConfig?.slots ?? 0) : 0
  }

  function quickClear(): void {
    if (!instance.value) return
    const result = store.batchConfigure(
      [instance.value.id],
      instance.value.type,
      instance.value.slots.map(slot => ({ recipeId: null, powerMachine: slot.powerMachine }))
    )
    toast.success(result.ok ? '已清空全部槽位' : '清空槽位失败')
  }

  function quickSync(): void {
    const source = firstConfiguredSlot() ?? lastPick.value
    if (!source) {
      toast.info('请先配置任意一个槽位')
      return
    }
    const changed = applySourceToAll(source)
    toast.success(changed > 0 ? `已同步 ${changed} 个槽位` : '所有槽位已经是同一配置')
  }

  function quickFill(): void {
    if (!instance.value) return
    const source = firstConfiguredSlot() ?? lastPick.value
    if (!source) {
      toast.info('请先配置任意一个槽位')
      return
    }
    const result = store.batchConfigure(
      [instance.value.id],
      instance.value.type,
      instance.value.slots.map(slot => ({
        recipeId: slot.recipeId ?? source,
        powerMachine: slot.powerMachine
      }))
    )
    const changed = result.ok ? (result.batchConfig?.slots ?? 0) : 0
    toast.success(changed > 0 ? `已补齐 ${changed} 个空槽` : '没有需要补齐的空槽')
  }

  function quickApplyLast(): void {
    const source = lastPick.value
    if (!source) return
    const changed = applySourceToAll(source)
    toast.success(changed > 0 ? `已应用上次选择到 ${changed} 个槽位` : '所有槽位已是该配置')
  }

  function affordable(cost: Partial<Record<MaterialId, number>>): boolean {
    return Object.entries(cost).every(([id, amount]) => (store.factory.stock[id as MaterialId] ?? 0) >= amount)
  }

  function onUpgrade() {
    const current = instance.value
    if (!current) return
    if (current.level >= MAX_LEVEL) {
      toast.error('已达最高等级', { description: `${def.value.name} 最高为 Lv${MAX_LEVEL}` })
      return
    }
    const cost = upgradeDeltaCost(def.value.id, current.level)
    const missing = Object.entries(cost)
      .filter(([id, amount]) => (store.factory.stock[id as MaterialId] ?? 0) < amount)
      .map(([id, amount]) => `${MATERIALS[id as MaterialId]?.name ?? id} 还缺 ${amount - (store.factory.stock[id as MaterialId] ?? 0)}`)
    if (missing.length) {
      toast.error('升级材料不足', { description: missing.join('、') })
      return
    }
    if (store.upgrade(current.id)) {
      toast.success(`已升级：${def.value.name} Lv${current.level}`)
    } else {
      toast.error('升级失败')
    }
  }

  function confirmDemolish() {
    if (!instance.value) return
    if (store.demolish(instance.value.id)) {
      toast.success(`已拆除：${def.value.name}`)
      demolishOpen.value = false
      emit('update:open', false)
    } else {
      toast.error('拆除失败')
    }
  }

  function countOf(type: ModuleType) {
    return instance.value?.modules.filter(m => m === type).length ?? 0
  }

  function onModule(type: ModuleType, count: number) {
    if (instance.value) store.setModule(instance.value.id, type, count)
  }
</script>
