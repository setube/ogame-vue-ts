<template>
  <div :class="props.embedded ? 'space-y-4' : 'container mx-auto space-y-4 p-4 sm:p-6'">
    <FactoryPageHeader
      title="前哨站"
      description="建立采矿殖民地，配置运输航线，并从这里打造你的舰队；最多可同时运营 9 座前哨。"
      :icon="Globe2"
    >
      <template #badges>
        <Badge variant="outline" class="text-[10px]">前哨 {{ store.outposts.length }} / {{ MAX_OUTPOSTS }}</Badge>
      </template>
      <template #stats>
        <FactoryMetric label="总运输容量" :value="formatNumber(totalCargo)" :icon="Route" tone="primary" />
        <FactoryMetric label="前哨总产出" :value="`${totalYield.toFixed(1)}/s`" :icon="Pickaxe" tone="emerald" />
        <FactoryMetric label="太阳能卫星供电" :value="formatPower(solarPower)" :hint="solarHint" :icon="Sun" tone="amber" />
        <FactoryMetric label="舰队战斗力" :value="formatNumber(combatPower)" :icon="Swords" tone="sky" />
      </template>
    </FactoryPageHeader>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="flex items-center gap-2 text-sm"><Flag class="h-4 w-4 text-primary" />建立前哨</CardTitle>
        <CardDescription class="text-xs">消耗一艘殖民船，在选定的矿种上建立新的采矿前哨。</CardDescription>
      </CardHeader>
      <CardContent>
        <div class="grid gap-2 md:grid-cols-[1fr_12rem_auto]">
          <Input v-model="newName" class="h-9" placeholder="前哨名称" />
          <Select v-model="newOre">
            <SelectTrigger class="h-9 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="ore in OUTPOST_ORES" :key="ore" :value="ore">{{ MATERIALS[ore].name }}</SelectItem>
            </SelectContent>
          </Select>
          <Button class="h-9 gap-1" :disabled="!canColonize" @click="onColonize"><Plus class="h-4 w-4" />建立前哨</Button>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <Badge :variant="colonyShips > 0 ? 'secondary' : 'destructive'" class="text-[10px]">殖民船 ×{{ colonyShips }}</Badge>
          <span>前哨上限 {{ store.outposts.length }} / {{ MAX_OUTPOSTS }}</span>
          <span v-if="colonyShips <= 0" class="text-destructive">需要先在下方建造一艘殖民船</span>
        </div>
      </CardContent>
    </Card>

    <div>
      <h3 class="text-sm font-semibold">采矿前哨</h3>
      <p class="text-[11px] text-muted-foreground">升级矿井、仓库和太阳能，让矿区稳定供电并高效运回。</p>
    </div>

    <div v-if="!store.outposts.length" class="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
      还没有前哨。建造殖民船后，在上方选择矿种建立第一座前哨。
    </div>

    <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      <Card v-for="op in store.outposts" :key="op.id">
        <CardHeader class="pb-2">
          <CardTitle class="flex items-center justify-between gap-2 text-sm">
            <span class="flex min-w-0 items-center gap-1.5"><FactoryIcon :id="op.ore" size="md" class="text-foreground" /><span class="truncate">{{ op.name }}</span></span>
            <div class="flex shrink-0 items-center gap-1">
              <Badge variant="outline" class="text-[10px]">{{ MATERIALS[op.ore].name }}</Badge>
              <Button variant="ghost" size="icon" class="h-6 w-6 text-muted-foreground hover:text-destructive" title="拆除前哨" @click="deleteTarget = op">
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardTitle>
          <CardDescription class="flex items-center justify-between gap-2 text-[11px]">
            <span>矿脉 {{ formatNumber(op.reserve) }} / {{ formatNumber(op.reserveMax) }}</span>
            <span class="tabular-nums">{{ reservePercent(op).toFixed(0) }}%</span>
          </CardDescription>
          <Progress :model-value="reservePercent(op)" class="mt-1 h-1.5" />
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="grid grid-cols-3 gap-1.5 text-center text-[10px]">
            <div class="rounded-md border bg-muted/20 p-1.5"><div class="text-muted-foreground">产出</div><div class="font-semibold tabular-nums">{{ outpostYieldRate(op).toFixed(1) }}/s</div></div>
            <div class="rounded-md border bg-muted/20 p-1.5"><div class="text-muted-foreground">待运</div><div class="font-semibold tabular-nums">{{ formatNumber(op.stock) }}</div></div>
            <div class="rounded-md border bg-muted/20 p-1.5"><div class="text-muted-foreground">运回</div><div class="font-semibold tabular-nums">{{ (transportRatePerMinute(op) / 60).toFixed(1) }}/s</div></div>
          </div>

          <div class="rounded-md border p-2">
            <div class="mb-1 flex items-center justify-between text-[10px]">
              <span class="flex items-center gap-1 font-medium"><Zap class="h-3 w-3 text-amber-500" />前哨供电</span>
              <span :class="outpostPowerRatio(op) < 1 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'">
                {{ Math.round(outpostPowerRatio(op) * 100) }}% · {{ formatNumber(outpostPower(op)) }}/{{ formatNumber(outpostPowerDemand(op)) }} kW
              </span>
            </div>
            <Progress :model-value="outpostPowerRatio(op) * 100" class="h-1.5" />
            <div class="mt-1 text-[10px] text-muted-foreground">矿井 {{ op.mineSlots }} 槽 · 仓库 Lv{{ op.warehouseLevel }} · 太阳能 Lv{{ op.solarLevel }}</div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
              <div class="min-w-0"><div class="text-[11px] font-medium">矿井 +1</div><div class="text-[10px] text-muted-foreground">增加 1 个采矿槽 · 需要 100kW</div></div>
              <div class="flex shrink-0 items-center gap-1.5">
                <MaterialToken id="ironPlate" :amount="20" size="xs" /><MaterialToken id="stone" :amount="10" size="xs" />
                <Button size="sm" class="h-7 px-2 text-[10px]" :disabled="!canAfford({ ironPlate: 20, stone: 10 })" @click="upgradeMine(op)">升级</Button>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
              <div class="min-w-0"><div class="text-[11px] font-medium">仓库 +1</div><div class="text-[10px] text-muted-foreground">容量 +5,000 · 当前 {{ formatNumber(outpostStockCap(op)) }}</div></div>
              <div class="flex shrink-0 items-center gap-1.5">
                <MaterialToken id="ironPlate" :amount="50" size="xs" /><MaterialToken id="stoneBrick" :amount="20" size="xs" />
                <Button size="sm" class="h-7 px-2 text-[10px]" :disabled="!canAfford({ ironPlate: 50, stoneBrick: 20 })" @click="upgradeWarehouse(op)">升级</Button>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
              <div class="min-w-0"><div class="text-[11px] font-medium">太阳能 +1</div><div class="text-[10px] text-muted-foreground">前哨供电 +200kW</div></div>
              <div class="flex shrink-0 items-center gap-1.5">
                <MaterialToken id="solarPanel" :amount="10" size="xs" />
                <Button size="sm" class="h-7 px-2 text-[10px]" :disabled="!canAfford({ solarPanel: 10 })" @click="upgradeSolar(op)">升级</Button>
              </div>
            </div>
          </div>

          <div class="rounded-md border p-2">
            <div class="mb-1 flex items-center justify-between text-[10px]"><span class="font-medium">运输运力分配</span><span class="text-muted-foreground">可用 {{ formatNumber(availableCargo(op)) }}</span></div>
            <div class="flex items-center gap-1.5">
              <Input :model-value="String(op.cargo)" type="number" min="0" :max="availableCargo(op) + op.cargo" class="h-8 text-xs" @change="onCargoInput(op.id, $event)" />
              <Button variant="outline" size="sm" class="h-8 shrink-0 text-[10px]" @click="maxCargo(op)">最大</Button>
            </div>
            <div class="mt-1 text-[10px] text-muted-foreground">单程 {{ formatNumber(op.distance) }} · 运回 {{ transportRatePerMinute(op).toFixed(1) }}/分</div>
          </div>
        </CardContent>
      </Card>
    </div>

    <div class="flex flex-wrap items-end justify-between gap-2 pt-1">
      <div>
        <h3 class="text-sm font-semibold">舰船船坞</h3>
        <p class="text-[11px] text-muted-foreground">所有舰船都有实际用途：战斗、运输、殖民或特种支援。</p>
      </div>
      <div class="flex flex-wrap gap-1">
        <Button v-for="filter in shipFilters" :key="filter.id" size="sm" :variant="shipFilter === filter.id ? 'secondary' : 'ghost'" class="h-7 gap-1 px-2 text-[10px]" @click="shipFilter = filter.id">
          <component :is="filter.icon" class="h-3 w-3" />{{ filter.label }}
        </Button>
      </div>
    </div>

    <div class="rounded-lg border bg-muted/20 p-3">
      <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        <span class="flex items-center gap-1"><Package class="h-3.5 w-3.5 text-primary" />运力 {{ formatNumber(totalCargo) }}</span>
        <span class="flex items-center gap-1"><Sun class="h-3.5 w-3.5 text-amber-500" />光电 +{{ formatPower(solarPower) }} <span class="text-muted-foreground">×{{ solarMultiplier.toFixed(2) }}</span></span>
        <span class="flex items-center gap-1"><Sparkles class="h-3.5 w-3.5 text-sky-500" />暗物质 +{{ darkMatterRate.toFixed(2) }}/小时</span>
        <span class="flex items-center gap-1"><Eye class="h-3.5 w-3.5 text-sky-500" />扫描冷却 ×{{ spyCooldown.toFixed(2) }}</span>
        <span class="flex items-center gap-1"><Swords class="h-3.5 w-3.5 text-primary" />战斗力 {{ formatNumber(combatPower) }}</span>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      <Card v-for="ship in filteredShips" :key="ship.name">
        <CardContent class="space-y-2.5 p-3">
          <div class="flex items-start justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2">
              <div class="rounded-md bg-primary/10 p-1.5 text-primary"><component :is="ship.icon" class="h-4 w-4" /></div>
              <div class="min-w-0"><div class="truncate text-sm font-semibold">{{ ship.name }}</div><div class="text-[10px] text-muted-foreground">{{ ship.meta.roleLabel }}</div></div>
            </div>
            <Badge variant="secondary" class="shrink-0 text-[10px]">×{{ shipCount(ship.name) }}</Badge>
          </div>
          <p class="text-[11px] leading-snug text-muted-foreground">{{ ship.meta.description }}</p>
          <div class="rounded-md bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary">{{ ship.meta.effect }}</div>
          <div class="flex flex-wrap gap-1">
            <Badge v-if="ship.def.weapon" variant="outline" class="text-[9px]">武器 {{ ship.def.weapon }}</Badge>
            <Badge v-if="ship.def.shield" variant="outline" class="text-[9px]">护盾 {{ ship.def.shield }}</Badge>
            <Badge v-if="ship.def.hull" variant="outline" class="text-[9px]">船体 {{ ship.def.hull }}</Badge>
            <Badge v-if="ship.def.thruster" variant="outline" class="text-[9px]">推进 {{ ship.def.thruster }}</Badge>
            <Badge v-if="ship.def.cargo" variant="outline" class="text-[9px] text-primary">货舱 {{ ship.def.cargo }}</Badge>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-2">
            <MaterialToken v-for="part in shipCosts(ship.def)" :key="part.id" :id="part.id" :amount="part.amount" size="xs" />
            <span v-if="!shipCosts(ship.def).length" class="text-[10px] text-muted-foreground">无组件成本</span>
          </div>
          <div class="grid grid-cols-4 gap-1">
            <Button
              v-for="amount in [1, 10, 50, 100]"
              :key="amount"
              size="sm"
              variant="outline"
              class="h-7 px-1 text-[10px]"
              :disabled="!affordShipCount(ship.name, ship.def, amount)"
              @click="onBuildShip(ship.name, amount)"
            >
              +{{ amount }}
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            class="h-7 w-full text-[10px] text-destructive hover:text-destructive"
            :disabled="shipCount(ship.name) < 1"
            @click="onDismantleShip(ship.name)"
          >
            拆除 1 艘 · 返还 50% 组件
          </Button>
        </CardContent>
      </Card>
    </div>

    <AlertDialog :open="Boolean(deleteTarget)" @update:open="(open: boolean) => { if (!open) deleteTarget = null }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>拆除前哨</AlertDialogTitle>
          <AlertDialogDescription>
            确定拆除「{{ deleteTarget?.name }}」吗？矿井、仓库和太阳能的已投入建材返还 50%，前哨名额与运力分配会立即释放。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel @click="deleteTarget = null">取消</AlertDialogCancel>
          <Button variant="destructive" @click="deleteOutpost">确认拆除</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, type Component } from 'vue'
  import { toast } from 'vue-sonner'
  import { Crosshair, Eye, Flag, Globe2, Orbit, Package, Pickaxe, Plus, Route, Satellite, Sparkles, Sun, Swords, Trash2, Zap } from 'lucide-vue-next'
  import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
  import { Badge } from '@/components/ui/badge'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import { Input } from '@/components/ui/input'
  import { Progress } from '@/components/ui/progress'
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import MaterialToken from '@/components/factory/MaterialToken.vue'
  import FactoryPageHeader from '@/components/factory/FactoryPageHeader.vue'
  import FactoryMetric from '@/components/factory/FactoryMetric.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { MATERIALS } from '@/config/factory/materials'
  import { MAX_OUTPOSTS, SHIP_COSTS, SOLAR_SATELLITE_MAX_COUNT, type ShipCostDef } from '@/config/factory/balance'
  import { SHIP_NAMES, shipMeta, type ShipRole } from '@/config/factory/ships'
  import { OUTPOST_ORES, outpostPower, outpostPowerDemand, outpostPowerRatio, outpostStockCap, outpostYieldRate, transportRatePerMinute, type Outpost } from '@/logic/factory/outposts'
  import { darkMatterRatePerHour, fleetCombatPower, solarSatelliteMultiplier, solarSatellitePower, spyScanCooldownMultiplier } from '@/logic/factory/ships'
  import type { MaterialId } from '@/types/factory'

  const props = defineProps<{ embedded?: boolean }>()
  const store = useFactoryStore()
  const newName = ref('前哨')
  const newOre = ref<MaterialId>(OUTPOST_ORES[0]!)
  const shipFilter = ref<'all' | ShipRole>('all')
  const deleteTarget = ref<Outpost | null>(null)

  const shipFilters: { id: 'all' | ShipRole; label: string; icon: Component }[] = [
    { id: 'all', label: '全部', icon: Route },
    { id: 'combat', label: '战斗', icon: Swords },
    { id: 'cargo', label: '运输', icon: Package },
    { id: 'colony', label: '殖民', icon: Flag },
    { id: 'utility', label: '特种', icon: Sparkles },
    { id: 'flagship', label: '旗舰', icon: Orbit }
  ]

  const totalCargo = computed(() => store.totalCargo())
  const colonyShips = computed(() => store.ships['殖民船'] ?? 0)
  const canColonize = computed(() => colonyShips.value > 0 && store.outposts.length < MAX_OUTPOSTS)
  const totalYield = computed(() => store.outposts.reduce((sum, op) => sum + outpostYieldRate(op), 0))
  const solarPower = computed(() => solarSatellitePower(store.ships))
  const solarMultiplier = computed(() => solarSatelliteMultiplier(store.ships))
  const solarSatellites = computed(() => store.ships['太阳能卫星'] ?? 0)
  const solarHint = computed(() =>
    solarSatellites.value >= SOLAR_SATELLITE_MAX_COUNT
      ? `卫星组 ×${solarMultiplier.value.toFixed(2)} · ${SOLAR_SATELLITE_MAX_COUNT} 颗封顶`
      : `卫星组 ×${solarMultiplier.value.toFixed(2)}`
  )
  const darkMatterRate = computed(() => darkMatterRatePerHour(store.ships))
  const spyCooldown = computed(() => spyScanCooldownMultiplier(store.ships))
  const combatPower = computed(() => fleetCombatPower(store.ships))

  const ships = computed(() => SHIP_NAMES.map(name => ({ name, def: SHIP_COSTS[name]!, meta: shipMeta(name), icon: shipIcon(name) })))
  const filteredShips = computed(() => shipFilter.value === 'all' ? ships.value : ships.value.filter(ship => ship.meta.role === shipFilter.value))

  function shipIcon(name: string): Component {
    if (name === '殖民船') return Flag
    if (name === '间谍卫星') return Eye
    if (name === '太阳能卫星') return Sun
    if (name === '暗物质采集船') return Sparkles
    if (name === '死星') return Orbit
    if (name === '小型货船' || name === '大型货船' || name === '回收船') return Package
    if (name === '轰炸机') return Crosshair
    if (name === '驱逐舰') return Satellite
    return Swords
  }

  function shipCount(name: string): number { return store.ships[name] ?? 0 }

  function formatNumber(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
    if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
    return Math.round(n).toString()
  }

  function formatPower(kw: number): string { return kw >= 1000 ? `${(kw / 1000).toFixed(1)}MW` : `${Math.round(kw)}kW` }

  function reservePercent(op: Outpost): number { return op.reserveMax > 0 ? Math.max(0, Math.min(100, (op.reserve / op.reserveMax) * 100)) : 0 }

  function availableCargo(op: Outpost): number {
    const used = store.outposts.filter(o => o.id !== op.id).reduce((sum, o) => sum + o.cargo, 0)
    return Math.max(0, totalCargo.value - used)
  }

  function canAfford(cost: Partial<Record<MaterialId, number>>): boolean {
    return Object.entries(cost).every(([id, amount]) => (store.factory.stock[id as MaterialId] ?? 0) >= (amount as number))
  }

  function upgradeMine(op: Outpost): void { if (store.buildOutpostMine(op.id)) toast.success(`${op.name}：矿井 +1`); else toast.error('铁板或石头不足') }
  function upgradeWarehouse(op: Outpost): void { if (store.buildOutpostWarehouse(op.id)) toast.success(`${op.name}：仓库 +1`); else toast.error('铁板或石砖不足') }
  function upgradeSolar(op: Outpost): void { if (store.buildOutpostSolar(op.id)) toast.success(`${op.name}：太阳能 +1`); else toast.error('太阳能板不足') }

  function deleteOutpost(): void {
    if (!deleteTarget.value) return
    const name = deleteTarget.value.name
    if (store.deleteOutpost(deleteTarget.value.id)) toast.success(`已拆除前哨：${name}`)
    else toast.error('拆除失败')
    deleteTarget.value = null
  }

  function onCargoInput(id: string, event: Event): void {
    store.assignCargo(id, Number((event.target as HTMLInputElement).value) || 0)
  }

  function maxCargo(op: Outpost): void { store.assignCargo(op.id, availableCargo(op)) }

  function onColonize(): void {
    const name = newName.value.trim() || '前哨'
    if (!store.colonize(name, newOre.value)) {
      toast.error(store.outposts.length >= MAX_OUTPOSTS ? '前哨数量已达上限' : '需要一艘殖民船')
      return
    }
    toast.success(`已建立前哨：${name}`)
    newName.value = '前哨'
  }

  function shipCosts(def: ShipCostDef): Array<{ id: MaterialId; amount: number }> {
    const parts: Array<{ id: MaterialId; amount: number }> = []
    if (def.hull > 0) parts.push({ id: 'hullFrame', amount: def.hull })
    if (def.thruster > 0) parts.push({ id: 'thrusterAssembly', amount: def.thruster })
    if (def.weapon > 0) parts.push({ id: 'weaponAssembly', amount: def.weapon })
    if (def.shield > 0) parts.push({ id: 'shieldAssembly', amount: def.shield })
    return parts
  }

  function affordShipCount(name: string, def: ShipCostDef, count: number): boolean {
    if (name === '太阳能卫星' && shipCount(name) + count > SOLAR_SATELLITE_MAX_COUNT) return false
    return shipCosts(def).every(part => (store.factory.stock[part.id] ?? 0) >= part.amount * count)
  }

  function onBuildShip(name: string, count: number): void {
    if (name === '太阳能卫星' && shipCount(name) + count > SOLAR_SATELLITE_MAX_COUNT) {
      toast.error(`太阳能卫星最多 ${SOLAR_SATELLITE_MAX_COUNT} 颗`)
      return
    }
    if (store.buildShip(name, count)) toast.success(`已建造：${name} ×${count}`)
    else toast.error('舰船组件不足')
  }

  function onDismantleShip(name: string): void {
    if (store.dismantleShip(name, 1)) toast.success(`已拆除：${name}，返还 50% 组件`)
    else toast.error('没有可拆除的舰船')
  }
</script>
