/**
 * 推进模拟器：从初始状态贪心推进，验证 S0 自举与电驱切换。
 * 运行：pnpm run smoke:factory-progression
 */
import assert from 'node:assert/strict'
import { addBuilding, assignRecipe, createFactoryState, setOreSlot, tickFactory, type FactoryContext } from '@/logic/factory/engine'

const infinite = { mining: 0, smelting: 0, logistics: 0, weapon: 0 }

function ctx(state: ReturnType<typeof createFactoryState>, now: number): FactoryContext {
  return { now, preset: 'standard', techs: state.techs, infinite }
}

const count = (state: ReturnType<typeof createFactoryState>, id: string) => state.buildings.filter(b => b.type === id).length

/** 贪心推进：目标 = 研究「电力系统」→ 抽水站 + 火力发电厂 → 继续研究「自动化」 */
function autoBootstrap() {
  const state = createFactoryState('standard')
  let now = 0
  const mineOres = ['ironOre', 'copperOre', 'coal'] as const
  for (let step = 0; step < 2000; step++) {
    // 矿井：3 座，采铁矿石 / 铜矿石 / 煤（采煤保证煤自持）
    const mines = state.buildings.filter(b => b.type === 'mine')
    if (mines.length < 3) {
      const m = addBuilding(state, 'mine')
      if (m) {
        m.coalMode = true
        setOreSlot(state, m.id, 0, mineOres[mines.length]!)
      }
    }
    // 石炉：按配方独立判断，确保铁板炉、铜板炉、石砖炉（限量）各就位
    const hasFurnace = (recipe: string) =>
      state.buildings.some(b => b.type === 'stoneFurnace' && b.slots.some(s => s.recipeId === recipe))
    if (!hasFurnace('ironPlate')) {
      const f = addBuilding(state, 'stoneFurnace')
      if (f) assignRecipe(state, f.id, 'ironPlate', 1)
    }
    if (!hasFurnace('copperPlate')) {
      const f = addBuilding(state, 'stoneFurnace')
      if (f) assignRecipe(state, f.id, 'copperPlate', 1)
    }
    const brick = state.stock.stoneBrick ?? 0
    if (count(state, 'boiler') < 1 && brick < 20 && !hasFurnace('stoneBrick')) {
      const f = addBuilding(state, 'stoneFurnace')
      if (f) assignRecipe(state, f.id, 'stoneBrick', 1)
    } else if (!(count(state, 'boiler') < 1 && brick < 20)) {
      const brickFurnace = state.buildings.find(b => b.type === 'stoneFurnace' && b.slots.some(s => s.recipeId === 'stoneBrick'))
      if (brickFurnace) for (const s of brickFurnace.slots) if (s.recipeId === 'stoneBrick') s.recipeId = null
    }
    // 实验室优先：先保证研究入口，再建装配机产包
    if (count(state, 'lab') < 1 && (state.stock.ironPlate ?? 0) >= 30 && (state.stock.copperPlate ?? 0) >= 30) {
      addBuilding(state, 'lab')
    }
    if (count(state, 'lab') >= 1 && count(state, 'assembler') < 1) {
      const a = addBuilding(state, 'assembler')
      if (a) a.coalMode = true
    }
    const lab = state.buildings.find(b => b.type === 'lab')
    if (lab && !state.techs.includes('power')) {
      const slot = lab.slots.find(s => !s.techId)
      if (slot) {
        slot.techId = 'power'
        slot.status = 'running'
      }
    }
    // 装配机：power 完成前产包，完成后停机攒铁板建抽水站与电厂
    const assembler = state.buildings.find(b => b.type === 'assembler')
    if (assembler) {
      const slot = assembler.slots[0]!
      if (state.techs.includes('power')) {
        slot.recipeId = null
        slot.progress = 0
        slot.status = 'idle'
      } else {
        const recipe = (state.stock.ironGear ?? 0) < 20 ? 'ironGear' : 'automationPack'
        if (slot.recipeId !== recipe) {
          slot.recipeId = recipe
          slot.progress = 0
          slot.status = 'running'
        }
      }
    }
    // 火力发电厂：power 完成后建；抽水站供水，蒸汽机装机
    if (state.techs.includes('power') && count(state, 'waterPump') < 1) {
      const pump = addBuilding(state, 'waterPump')
      if (pump) setOreSlot(state, pump.id, 0, 'water')
    }
    const pump = state.buildings.find(b => b.type === 'waterPump')
    if (pump && !pump.slots[0]!.recipeId) setOreSlot(state, pump.id, 0, 'water')
    if (state.techs.includes('power') && count(state, 'boiler') < 1) addBuilding(state, 'boiler')
    const boiler = state.buildings.find(b => b.type === 'boiler')
    if (boiler && !boiler.slots[0]!.powerMachine) boiler.slots[0]!.powerMachine = 'steamEngine'

    tickFactory(state, ctx(state, now), 60)
    now += 60

    if (state.techs.includes('power') && count(state, 'boiler') >= 1 && count(state, 'waterPump') >= 1) break
  }
  return state
}

// ---------- S0 自举 ----------
{
  const state = autoBootstrap()
  assert.ok(state.techs.includes('power'), '应研究完电力系统')
  assert.ok(state.buildings.some(b => b.type === 'waterPump'), '应建成抽水站')
  assert.ok(state.buildings.some(b => b.type === 'boiler'), '应建成火力发电厂')
  console.log(
    `S0 自举通过：矿井 ${count(state, 'mine')} · 石炉 ${count(state, 'stoneFurnace')} · 装配机 ${count(state, 'assembler')} · 实验室 ${count(state, 'lab')} · 抽水站 ${count(state, 'waterPump')}`
  )
}

// ---------- S1.5 通电后研究：抽水站 + 火电 + 实验室 ----------
{
  const state = createFactoryState('standard')
  state.techs.push('power')
  state.stock.ironPlate = 200
  state.stock.copperPlate = 100
  state.stock.stoneBrick = 100
  state.stock.coal = 1000
  state.stock.automationPack = 500
  const lab = addBuilding(state, 'lab')!
  const pump = addBuilding(state, 'waterPump')!
  setOreSlot(state, pump.id, 0, 'water')
  const boiler = addBuilding(state, 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  lab.slots[0]!.techId = 'automation'
  lab.slots[0]!.status = 'running'
  for (let i = 0; i < 200; i++) tickFactory(state, ctx(state, i), 1)
  assert.ok((state.fluids.water ?? 0) > 0, '抽水站应产出水')
  assert.ok(state.techs.includes('automation'), '抽水站 + 火电供电后应能完成自动化研究')
  console.log('S1.5 通电研究通过：抽水站 + 火电 + 自动化')
}

// ---------- S1 电驱：火力发电厂后切换电驱，产量提升 ----------
{
  const state = createFactoryState('standard')
  state.techs.push('power')
  state.stock.ironPlate = 200
  state.stock.copperPlate = 100
  state.stock.stoneBrick = 100
  state.stock.ironOre = 0
  state.stock.coal = 1000
  const mine = addBuilding(state, 'mine')!
  setOreSlot(state, mine.id, 0, 'ironOre')
  // 燃煤模式 200 秒产量
  mine.coalMode = true
  for (let i = 0; i < 200; i++) tickFactory(state, ctx(state, i), 1)
  const coalYield = state.stock.ironOre ?? 0
  // 电驱模式：建火电并安装蒸汽机、供水
  const boiler = addBuilding(state, 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  state.fluids.water = 100_000
  state.stock.ironOre = 0
  mine.coalMode = false
  for (let i = 0; i < 200; i++) tickFactory(state, ctx(state, i), 1)
  const elecYield = state.stock.ironOre ?? 0
  assert.ok(elecYield > 0, '电驱应持续产出')
  assert.ok(elecYield > coalYield, '电驱产量应高于燃煤')
  console.log(`S1 电驱通过：燃煤 200 秒 ${coalYield} · 电驱 200 秒 ${elecYield}`)
}

console.log('推进模拟通过：S0 自举 + S1 电驱切换 + S1.5 通电研究')
