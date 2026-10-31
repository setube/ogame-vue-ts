/**
 * 工厂依赖闭包冒烟：从初始状态出发，求「可建造 / 可生产 / 可研究」的闭包，
 * 找出因为配方、建筑或科技互相依赖而永远不可达的节点。
 *
 * 只检查“能不能到达”，不检查产量与库存预算。
 */
import assert from 'node:assert/strict'
import { BUILDINGS } from '@/config/factory/buildings'
import { RECIPES } from '@/config/factory/recipes'
import { LAYER_PACKS, TECHS } from '@/config/factory/techs'
import { INITIAL_STOCK } from '@/config/factory/balance'
import { MINEABLE, MATERIALS } from '@/config/factory/materials'
import type { BuildingId, MaterialId, RecipeCategory } from '@/types/factory'

const materials = new Set<string>(Object.keys(INITIAL_STOCK))
// 锈群波次掉落，不属于生产链，但确实可以获取（拆解机配方需要锈群残骸）
const WAVE_DROPS = ['rustWreck', 'rustAlloy', 'neuralCord', 'damagedBlueprint', 'cycleShard', 'rustCore'] as const
for (const id of WAVE_DROPS) materials.add(id)
const buildings = new Set<BuildingId>()
const recipes = new Set<string>()
const techs = new Set<string>()
let power = false

const hasMaterials = (cost: Partial<Record<MaterialId, number>>): boolean =>
  Object.keys(cost).every(id => materials.has(id))

const buildingUnlocked = (id: BuildingId): boolean => {
  const def = BUILDINGS[id]
  return Boolean(def.defaultUnlocked || (def.unlockedBy && techs.has(def.unlockedBy)))
}

const recipeUnlocked = (id: string): boolean => {
  const recipe = RECIPES.find(item => item.id === id)
  if (!recipe) return false
  return !recipe.unlockedBy || techs.has(recipe.unlockedBy)
}

/** 某配方类别是否有可运行建筑：燃煤建筑不需要电，其余建筑需要已通电 */
const canRunCategory = (category: RecipeCategory): boolean => {
  for (const id of buildings) {
    const def = BUILDINGS[id]
    if (!def.categories.includes(category)) continue
    if (def.coalPerSlot) return true
    if (power) return true
  }
  return false
}

/** 求闭包，直到不再有新的材料 / 建筑 / 配方 / 科技 / 通电状态 */
const solve = (): void => {
  let changed = true
  while (changed) {
    changed = false

    // 1. 建筑：默认解锁或科技解锁，且成本材料已可获取
    for (const id of Object.keys(BUILDINGS) as BuildingId[]) {
      if (buildings.has(id) || !buildingUnlocked(id)) continue
      if (!hasMaterials(BUILDINGS[id].baseCost)) continue
      buildings.add(id)
      changed = true
    }

    // 2. 采掘建筑带来原料；铀矿需要核能科技
    if (buildings.has('mine')) {
      for (const ore of MINEABLE) {
        if (ore === 'uraniumOre' && !techs.has('nuclear')) continue
        if (!materials.has(ore)) {
          materials.add(ore)
          changed = true
        }
      }
    }
    if (buildings.has('waterPump') && !materials.has('water')) {
      materials.add('water')
      changed = true
    }
    if (buildings.has('oilWell') && !materials.has('crudeOil')) {
      materials.add('crudeOil')
      changed = true
    }

    // 3. 通电：火力发电厂 + 抽水站 + 水 + 煤（蒸汽机安装不消耗材料）
    if (!power && buildings.has('boiler') && buildings.has('waterPump') && materials.has('water') && materials.has('coal')) {
      power = true
      changed = true
    }

    // 4. 配方：已解锁 + 有对应建筑 + 输入可获取；燃煤建筑不需要电
    for (const recipe of RECIPES) {
      if (recipes.has(recipe.id) || !recipeUnlocked(recipe.id)) continue
      if (!canRunCategory(recipe.category)) continue
      if (!hasMaterials(recipe.inputs)) continue
      recipes.add(recipe.id)
      changed = true
    }

    // 5. 配方产出与拆解随机产出
    for (const recipe of RECIPES) {
      if (!recipes.has(recipe.id)) continue
      for (const output of Object.keys(recipe.outputs)) {
        if (!materials.has(output)) {
          materials.add(output)
          changed = true
        }
      }
      for (const output of recipe.randomOutput?.pool ?? []) {
        if (!materials.has(output)) {
          materials.add(output)
          changed = true
        }
      }
    }

    // 6. 科技：前置完成 + 本层科技包齐备 + 有实验室；
    //    研究完「电力系统」后实验室需要电，所以后续科技必须已通电
    for (const tech of TECHS) {
      if (techs.has(tech.id)) continue
      if (!tech.requires.every(required => techs.has(required))) continue
      const packs = LAYER_PACKS[tech.layer] ?? []
      if (!packs.every(pack => materials.has(pack))) continue
      if (!buildings.has('lab')) continue
      if (techs.has('power') && !power) continue
      techs.add(tech.id)
      changed = true
    }
  }
}

solve()

const unreachableTechs = TECHS.filter(tech => !techs.has(tech.id)).map(tech => `${tech.id}(${tech.name})`)
const unreachableBuildings = (Object.keys(BUILDINGS) as BuildingId[])
  .filter(id => !buildings.has(id))
  .map(id => `${id}(${BUILDINGS[id].name})`)
const unreachableRecipes = RECIPES.filter(recipe => !recipes.has(recipe.id)).map(recipe => `${recipe.id}(${recipe.name})`)
const unusedMaterials = Object.keys(MATERIALS).filter(id => !materials.has(id))

const report = {
  techs: `${techs.size} / ${TECHS.length}`,
  buildings: `${buildings.size} / ${Object.keys(BUILDINGS).length}`,
  recipes: `${recipes.size} / ${RECIPES.length}`,
  power,
  unreachableTechs,
  unreachableBuildings,
  unreachableRecipes,
  unusedMaterials
}

console.log(JSON.stringify(report, null, 2))

assert.equal(unreachableTechs.length, 0, `存在不可达科技：${unreachableTechs.join('、')}`)
assert.equal(unreachableBuildings.length, 0, `存在不可达建筑：${unreachableBuildings.join('、')}`)
assert.equal(unreachableRecipes.length, 0, `存在不可达配方：${unreachableRecipes.join('、')}`)
assert.equal(unusedMaterials.length, 0, `存在无来源材料：${unusedMaterials.join('、')}`)

console.log('工厂依赖闭包通过：全部科技、建筑、配方均可达')
