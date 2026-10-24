<template>
  <Card :class="bare ? 'border-0 bg-transparent shadow-none' : 'mb-5'">
    <CardHeader v-if="!bare" class="pb-2">
      <CardTitle class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span class="flex items-center gap-1.5">
          <FactoryIcon :id="SUIT_ICON[store.factory.suit ?? 'basic']" size="md" />
          <Backpack class="h-4 w-4 text-primary" />工程服装备
        </span>
        <span class="text-[11px] font-normal text-muted-foreground">
          {{ suitLabel }} · 网格 {{ grid.width }}×{{ grid.height }} · 个人电网
          <span :class="effects.powerRatio < 1 ? 'text-destructive' : 'text-foreground'">
            {{ effects.supply }} / {{ effects.demand }} kW
          </span>
          <span v-if="effects.storage > 0"> · 储能 {{ effects.storage }} MJ</span>
        </span>
      </CardTitle>
      <CardDescription class="text-xs">
        网格不重叠、不可旋转；供电不足时按尺寸从小到大停用耗电装备。
      </CardDescription>
    </CardHeader>
    <CardContent :class="bare ? 'space-y-4 p-0' : 'grid gap-4 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'">
      <div v-if="bare" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground lg:col-span-2">
        <span class="flex items-center gap-1"><FactoryIcon :id="SUIT_ICON[store.factory.suit ?? 'basic']" size="md" />{{ suitLabel }}</span>
        <span>网格 {{ grid.width }}×{{ grid.height }}</span>
        <span :class="effects.powerRatio < 1 ? 'text-destructive' : 'text-foreground'">
          供电 {{ effects.supply }} / {{ effects.demand }} kW
        </span>
        <span v-if="effects.storage > 0">储能 {{ effects.storage }} MJ</span>
      </div>
      <div>
        <div
          class="mx-auto grid max-w-sm gap-1 rounded-lg border bg-muted/30 p-2"
          :style="{ gridTemplateColumns: `repeat(${grid.width}, minmax(0, 1fr))` }"
        >
          <div
            v-for="cell in grid.width * grid.height"
            :key="`cell-${cell}`"
            class="aspect-square rounded-sm border border-dashed border-border/60"
          />
          <div
            v-for="item in equipped"
            :key="item.id"
            class="z-10 flex cursor-pointer items-center justify-center rounded-md border border-primary/50 bg-primary/15 p-1 text-center text-[10px] leading-tight text-foreground transition-colors hover:bg-primary/25"
            :style="{
              gridColumn: `${item.x + 1} / span ${metaOf(item.equipmentId).width}`,
              gridRow: `${item.y + 1} / span ${metaOf(item.equipmentId).height}`,
              opacity: effects.activeIds.has(item.id) ? 1 : 0.45
            }"
            :title="`${metaOf(item.equipmentId).name}（点击卸下）`"
            @click="unequip(item.id)"
          >
            <FactoryIcon :id="EQUIPMENT_ICON[item.equipmentId]" size="md" />
          </div>
        </div>
      </div>

      <div class="space-y-2">
        <div class="text-xs font-medium">仓库装备</div>
        <div v-if="inventory.length === 0" class="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
          暂无装备，可在装配机生产或从战役奖励获得
        </div>
        <div
          v-for="item in inventory"
          :key="item.id"
          class="flex items-center justify-between gap-2 rounded-md border p-2"
        >
          <div class="flex min-w-0 items-center gap-2">
            <FactoryIcon :id="EQUIPMENT_ICON[item.id]" size="lg" />
            <div class="min-w-0">
              <div class="truncate text-xs font-medium">{{ item.meta.name }} ×{{ item.count }}</div>
              <div class="truncate text-[10px] text-muted-foreground">{{ item.meta.description }}</div>
            </div>
          </div>
          <Button size="sm" variant="outline" :disabled="!item.canEquip" @click="equip(item.id)">
            装备
          </Button>
        </div>

        <div class="rounded-md bg-muted/40 p-2 text-[11px] text-muted-foreground">
          <div>外骨骼：速度 +{{ Math.round(effects.speedBonus * 100) }}%</div>
          <div>个人机器人：模块槽 +{{ effects.moduleSlots }}</div>
          <div v-if="effects.powerRatio < 1" class="text-destructive">
            个人电网欠压：部分耗电装备已停用
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { Backpack } from 'lucide-vue-next'
  import { Button } from '@/components/ui/button'
  import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
  import FactoryIcon from '@/components/factory/FactoryIcon.vue'
  import { useFactoryStore } from '@/stores/factoryStore'
  import { EQUIPMENT_ICON, EQUIPMENT_IDS, EQUIPMENT_META, SUIT_GRID, SUIT_ICON } from '@/config/factory/equipment'
  import { equipmentEffects, findFreePosition } from '@/logic/factory/equipment'
  import type { EquipmentId } from '@/types/factory'

  const store = useFactoryStore()
  defineProps<{ bare?: boolean }>()

  const suitLabel = computed(() => {
    const suit = store.factory.suit ?? 'basic'
    return suit === 'basic' ? '基础工程服' : suit === 'reinforced' ? '强化工程服' : '模块化工程服'
  })
  const grid = computed(() => SUIT_GRID[store.factory.suit ?? 'basic'])
  const equipped = computed(() => store.factory.equipped ?? [])
  const effects = computed(() => equipmentEffects(store.factory))

  const metaOf = (id: EquipmentId) => EQUIPMENT_META[id]

  const inventory = computed(() =>
    EQUIPMENT_IDS.map(id => ({
      id,
      meta: EQUIPMENT_META[id],
      count: store.factory.equipment[id] ?? 0,
      canEquip: (store.factory.equipment[id] ?? 0) > 0 && Boolean(findFreePosition(store.factory, id))
    })).filter(item => item.count > 0)
  )

  function equip(id: EquipmentId): void {
    store.equip(id)
  }

  function unequip(id: string): void {
    store.unequip(id)
  }
</script>
