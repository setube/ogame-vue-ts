/**
 * 工厂引擎冒烟：验证开局链路、电力满足率、燃烧模式与研究推进。
 * 运行：pnpm run smoke:factory-engine
 */
import assert from 'node:assert/strict'
import {
  addBuilding,
  applyConfigToBuildings,
  assignRecipe,
  batchBuildings,
  batchSetOre,
  batchUpgradeBuildings,
  buildBuildingsAt,
  createFactoryState,
  createZone,
  grantBuilding,
  layoutBuildings,
  moveBuilding,
  normalizeFactoryState,
  setOreSlot,
  setSlot,
  swapBuildingGroups,
  swapBuildingPositions,
  tickFactory,
  fluidCap,
  fluidThroughput,
  upgradeBuilding,
  upgradeDeltaCost
} from '@/logic/factory/engine'
import type { FactoryContext } from '@/logic/factory/engine'
import { DAY_SECONDS, MAX_INSTANCES, NIGHT_SECONDS } from '@/config/factory/balance'
import { BUILDINGS } from '@/config/factory/buildings'
import { RECIPE_MAP } from '@/config/factory/recipes'
import { equipAccount, equipmentEffects, unequipAccount } from '@/logic/factory/equipment'
import { createFactoryAccount, tickFactoryAccount } from '@/logic/factory/account'
import { statsHistoryOf } from '@/logic/factory/statsHistory'
import { applyTemplateAccount, bindTechAccount, cancelResearchAccount, saveTemplateAccount } from '@/logic/factory/actions'
import { nextAutoWaveAccount } from '@/logic/factory/actions'
import { buildShipBatchAccount, deleteOutpostAccount, dismantleShipAccount, setPowerFuelAccount } from '@/logic/factory/actions'
import { createOutpost } from '@/logic/factory/outposts'
import { applyFactoryDelta, diffFactory } from '@/core/factoryDelta'
import { TECH_MAP } from '@/config/factory/techs'
import {
  darkMatterRatePerHour,
  fleetCombatPower,
  shipCargoCapacity,
  solarSatelliteMultiplier,
  solarSatellitePower,
  spyScanCooldownMultiplier
} from '@/logic/factory/ships'

function ctx(now = 0): FactoryContext {
  return { now, preset: 'standard', techs: [], infinite: { mining: 0, smelting: 0, logistics: 0, weapon: 0 } }
}

// ---------- 0. 采掘权限：铀矿需核能，抽水站只出水，油井只出原油 ----------
{
  const state = createFactoryState('standard')
  const mine = addBuilding(state, 'mine')!
  assert.equal(setOreSlot(state, mine.id, 0, 'uraniumOre'), false, '未研究核能时不应能采铀矿')
  state.techs.push('nuclear')
  assert.equal(setOreSlot(state, mine.id, 0, 'uraniumOre'), true, '研究核能后应能采铀矿')

  grantBuilding(state, 'waterPump')
  const pump = state.buildings.find(building => building.type === 'waterPump')!
  assert.equal(setOreSlot(state, pump.id, 0, 'ironOre'), false, '抽水站不应能采铁矿石')
  assert.equal(setOreSlot(state, pump.id, 0, 'water'), true, '抽水站应能产水')
  tickFactory(state, ctx(1))
  assert.ok((state.fluids.water ?? 0) > 0, '抽水站应产出水')

  grantBuilding(state, 'oilWell')
  const well = state.buildings.find(building => building.type === 'oilWell')!
  assert.equal(setOreSlot(state, well.id, 0, 'water'), false, '油井不应能产水')
  assert.equal(setOreSlot(state, well.id, 0, 'crudeOil'), true, '油井应能采原油')
}

// ---------- 0.5 无电厂时装配机不应偷偷用电生产 ----------
{
  const state = createFactoryState('standard')
  grantBuilding(state, 'assembler')
  const assembler = state.buildings.find(building => building.type === 'assembler')!
  assert.equal(setSlot(state, assembler.id, 0, 'ironGear'), true, '装配机应能分配铁齿轮')
  for (let i = 0; i < 60; i++) tickFactory(state, ctx(i))
  assert.equal(state.stock.ironGear ?? 0, 0, '无电厂时装配机不应产出铁齿轮')
  assert.equal(assembler.slots[0]!.status, 'undervolt', '无电厂时装配机应显示欠压')

  grantBuilding(state, 'boiler')
  const boiler = state.buildings.find(building => building.type === 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  state.fluids.water = 1000
  for (let i = 60; i < 120; i++) tickFactory(state, ctx(i))
  assert.ok((state.stock.ironGear ?? 0) > 0, '有电厂后装配机应恢复生产')
}

// ---------- 0.6 流体储罐、排空阀与流体吞吐 ----------
{
  const state = createFactoryState('standard')
  assert.equal(fluidCap(state), 100000, '基础流体上限应为 100000')
  grantBuilding(state, 'fluidTank', 2)
  assert.equal(fluidCap(state), 150000, '2 级流体储罐应增加 50000 容量')
  grantBuilding(state, 'logisticsTower', 1)
  assert.equal(fluidThroughput(state), 140, '1 级物流塔应提供 40% 流体吞吐')

  state.fluids.water = 100
  grantBuilding(state, 'ventValve', 1)
  const vent = state.buildings.find(building => building.type === 'ventValve')!
  assert.equal(setOreSlot(state, vent.id, 0, 'water'), true, '排空阀应可选择水')
  tickFactory(state, ctx(0), 1)
  assert.ok((state.fluids.water ?? 0) < 100, '排空阀应实际减少流体库存')

  const oilState = createFactoryState('standard')
  grantBuilding(oilState, 'oilWell', 1)
  const oilWell = oilState.buildings.find(building => building.type === 'oilWell')!
  assert.equal(setOreSlot(oilState, oilWell.id, 0, 'crudeOil'), true, '油井应可选择原油')
  for (let i = 0; i < 10; i++) tickFactory(oilState, ctx(i), 1)
  assert.ok((oilState.fluids.crudeOil ?? 0) > 0, '油井应产出原油')
}

// ---------- 0.7 取消研究必须清空进度并释放槽位 ----------
{
  const account = createFactoryAccount('standard')
  account.factory.techs.push('assembly')
  grantBuilding(account.factory, 'lab')
  const lab = account.factory.buildings.find(building => building.type === 'lab')!
  assert.ok(bindTechAccount(account, lab.id, 0, 'power'), '应能把科技绑定到实验室')
  account.factory.researchProgress.power = 50
  assert.ok(cancelResearchAccount(account, lab.id, 0), '应能取消研究')
  assert.equal(lab.slots[0]!.techId, undefined, '取消后槽位应释放')
  assert.equal(account.factory.researchProgress.power, undefined, '取消后研究进度应清空')
  assert.ok(bindTechAccount(account, lab.id, 0, 'power'), '取消后可以重新研究同一科技')
}

// ---------- 0.75 36×36 格子布局：坐标、碰撞、移动、批量与旧存档补位 ----------
{
  assert.equal(MAX_INSTANCES, 36 * 36, '实体总数上限应与 36×36 格子一致')
  const state = createFactoryState('standard')
  state.stock.ironPlate = 2000
  state.stock.stone = 1000
  const mineA = addBuilding(state, 'mine')!
  const mineB = addBuilding(state, 'mine')!
  assert.equal(mineA.x, 0, '首座建筑应落在 (0,0)')
  assert.equal(mineA.y, 0, '首座建筑应落在 (0,0)')
  assert.equal(mineB.x, 1, '第二座建筑应自动顺延到 (1,0)')
  assert.equal(addBuilding(state, 'mine', 1, 0, 0), null, '已占用格子不能重复建造')

  const assembler = addBuilding(state, 'assembler', 1, 5, 7)!
  assert.equal(assembler.x, 5, '应能指定格子坐标')
  assert.equal(assembler.y, 7, '应能指定格子坐标')
  assert.equal(moveBuilding(state, assembler.id, 6, 7), true, '应能移动到空格')
  assert.equal(moveBuilding(state, assembler.id, 0, 0), false, '不能移动到已占用格')
  assert.equal(swapBuildingPositions(state, mineA.id, mineB.id), true, '应能交换两座建筑的位置')
  assert.equal(mineA.x, 1, '交换后第一座应到第二座的位置')
  assert.equal(mineB.x, 0, '交换后第二座应到第一座的位置')
  assert.equal(swapBuildingPositions(state, mineA.id, mineB.id), true, '应能再次交换复位')

  const configSource = addBuilding(state, 'mine', 1, 10, 10)!
  const configTargetA = addBuilding(state, 'mine', 1, 11, 10)!
  const configTargetB = addBuilding(state, 'mine', 1, 12, 10)!
  for (let i = 0; i < configSource.slots.length; i += 1) setOreSlot(state, configSource.id, i, 'ironOre')
  const configStats = applyConfigToBuildings(state, [configTargetA.id, configTargetB.id], 'mine', configSource.slots)
  assert.equal(configStats.buildings, 2, '批量配置应一次性覆盖所有目标建筑')
  assert.equal(configStats.slots, configTargetA.slots.length * 2, '批量配置应覆盖所有槽位')
  assert.ok(configTargetA.slots.every(slot => slot.recipeId === 'ironOre'), '第一个目标的所有槽位都应写入')
  assert.ok(configTargetB.slots.every(slot => slot.recipeId === 'ironOre'), '第二个目标的所有槽位都应写入')

  const batchBuild = buildBuildingsAt(state, 'mine', [
    { x: 20, y: 20 },
    { x: 21, y: 20 },
    { x: 21, y: 20 }
  ])
  assert.equal(batchBuild.built, 2, '批量建造应跳过重复格并建造其余空格')
  assert.equal(batchBuild.skipped, 1, '批量建造应统计重复/占用格')

  const upgrades = batchUpgradeBuildings(state, [configTargetA.id, configTargetB.id])
  assert.equal(upgrades.buildings, 2, '批量升级应一次处理全部目标建筑')
  assert.equal(configTargetA.level, 2, '第一个目标应升到 2 级')
  assert.equal(configTargetB.level, 2, '第二个目标应升到 2 级')

  const oreBatch = batchSetOre(state, [configSource.id], 'copperOre')
  assert.equal(oreBatch.buildings, 1, '批量矿种应一次处理目标')
  assert.ok(configSource.slots.every(slot => slot.recipeId === 'copperOre'), '目标全部槽位应一次写入铜矿')

  const groupSwap = swapBuildingGroups(state, [
    { instanceId: mineA.id, x: 11, y: 10 },
    { instanceId: mineB.id, x: 12, y: 10 }
  ])
  assert.equal(groupSwap.buildings, 2, '整组交换应一次处理两座建筑')
  assert.equal(mineA.x, 11, '整组交换后第一座应到目标格')
  assert.equal(mineB.x, 12, '整组交换后第二座应到目标格')

  const zone = createZone(state, ['30,30', '31,30', '31,31'], '采掘区', '#3b82f6', 'ironPlate')
  assert.ok(zone, '应能创建异形区域')
  assert.equal(zone?.cells.length, 3, '区域应保存全部格子')
  assert.equal(zone?.icon, 'ironPlate', '区域应保存名称图标')
  const mergedZone = createZone(state, ['32,30'], '合并区域', '#f43f5e', undefined, zone!.id)
  assert.equal(mergedZone?.id, zone?.id, '合并应沿用目标区域 id')
  assert.equal(mergedZone?.cells.length, 4, '合并后区域应包含新增格子')
  assert.equal(mergedZone?.name, '采掘区', '合并应沿用目标区域名称')

  assert.equal(
    layoutBuildings(state, [
      { instanceId: mineA.id, x: 2, y: 2 },
      { instanceId: mineB.id, x: 3, y: 2 }
    ]),
    true,
    '应能批量落位'
  )
  assert.equal(mineA.x, 2, '批量落位后坐标应更新')
  assert.equal(mineB.x, 3, '批量落位后坐标应更新')
  assert.equal(
    layoutBuildings(state, [
      { instanceId: mineA.id, x: 2, y: 2 },
      { instanceId: mineB.id, x: 2, y: 2 }
    ]),
    false,
    '批量落位不能互相重叠'
  )

  assert.equal(batchBuildings(state, [mineA.id, mineB.id], 'disable'), 2, '应能批量停用')
  assert.equal(mineA.enabled, false, '批量停用应生效')
  assert.equal(batchBuildings(state, [mineA.id], 'demolish'), 1, '应能批量拆除')
  assert.ok(!state.buildings.some(inst => inst.id === mineA.id), '拆除后实例应移除')

  const legacy = createFactoryState('standard')
  legacy.stock.ironPlate = 100
  legacy.stock.stone = 100
  const oldMine = addBuilding(legacy, 'mine')!
  delete (oldMine as { x?: number }).x
  delete (oldMine as { y?: number }).y
  const normalized = normalizeFactoryState(legacy)
  assert.equal(normalized.buildings[0]!.x, 0, '旧存档建筑应补到 (0,0)')
  assert.equal(normalized.buildings[0]!.y, 0, '旧存档建筑应补到 (0,0)')

  const full = createFactoryState('standard')
  for (let i = 0; i < MAX_INSTANCES; i++) assert.ok(grantBuilding(full, 'mine'), `第 ${i + 1} 座建筑应能放下`)
  assert.equal(full.buildings.length, MAX_INSTANCES, '应能放满 36×36 格')
  assert.equal(new Set(full.buildings.map(inst => `${inst.x},${inst.y}`)).size, MAX_INSTANCES, '格子坐标不应重复')
  assert.equal(grantBuilding(full, 'mine'), false, '格子满后不能再建造')
}

// ---------- 0.8 升级扣除必须与展示的增量成本一致 ----------
{
  const state = createFactoryState('standard')
  const mine = addBuilding(state, 'mine')!
  const delta = upgradeDeltaCost('mine', mine.level)
  const beforeIron = state.stock.ironPlate ?? 0
  const beforeStone = state.stock.stone ?? 0
  assert.ok(upgradeBuilding(state, mine.id), '矿井应能升级')
  assert.equal(state.stock.ironPlate, beforeIron - (delta.ironPlate ?? 0), '升级应只扣展示的增量铁板')
  assert.equal(state.stock.stone, beforeStone - (delta.stone ?? 0), '升级应只扣展示的增量石矿')
  assert.equal(mine.level, 2, '升级后等级应 +1')
}

// ---------- 0.8 实验室速度模块应加速研究（科技包充足时） ----------
{
  const makeAccount = (speedModules: number, level = 4) => {
    const account = createFactoryAccount('standard')
    const lab = grantBuilding(account.factory, 'lab', level)
    assert.ok(lab, `应能创建 Lv${level} 实验室`)
    const instance = account.factory.buildings.find(building => building.type === 'lab')!
    for (let i = 0; i < speedModules; i++) instance.modules.push('speed')
    assert.ok(bindTechAccount(account, instance.id, 0, 'power'), '应能绑定研究')
    account.factory.stock.automationPack = 1000
    tickFactoryAccount(account, 10)
    return account.factory.researchProgress.power ?? 0
  }
  const low = makeAccount(0, 1)
  const normal = makeAccount(0)
  const boosted = makeAccount(1)
  assert.ok(normal > low, '实验室等级应提升研究速度')
  assert.ok(boosted > normal, '科技包充足时速度模块应提高研究速度')
}

// ---------- 0.9 自动锈群攻击选择下一波 ----------
{
  const account = createFactoryAccount('standard')
  account.wave.clearCounts = { 1: 1, 2: 1 }
  assert.equal(nextAutoWaveAccount(account), 3, '自动攻击应选择已通关最高波次的下一波')
  account.wave.cooldownUntil[3] = Date.now() + 60_000
  assert.equal(nextAutoWaveAccount(account), 4, '冷却中的波次应跳过')
}

// ---------- 1. 燃煤自举：矿井 → 石炉 → 装配机 ----------
{
  const state = createFactoryState('standard')
  const coalState = createFactoryState('standard')
  const stoneFurnace = addBuilding(coalState, 'stoneFurnace')!
  assert.equal(stoneFurnace.coalMode, true, '石炉应默认锁定燃煤模式')
  const coal = state.stock.coal ?? 0
  assert.equal(coal, 400, '初始煤应为 400')

  const mine = addBuilding(state, 'mine')!
  assert.ok(mine, '矿井应当可以建造')
  mine.coalMode = true
  assert.ok(setOreSlot(state, mine.id, 0, 'ironOre'), '矿井应能指定铁矿石')

  const furnace = addBuilding(state, 'stoneFurnace', 2)!
  assert.ok(furnace, '石炉应当可以建造')
  assignRecipe(state, furnace.id, 'ironPlate', 2)
  assert.equal(furnace.slots[0]!.recipeId, 'ironPlate', '石炉应能分配铁板')

  // 初始铁板 40 支付矿井后剩 20，需先炼出 20 块才够装配机
  for (let i = 0; i < 300; i++) tickFactory(state, ctx(i))
  assert.ok((state.stock.ironPlate ?? 0) > 40, `300 秒后应有足够铁板，实际 ${state.stock.ironPlate}`)

  const assembler = addBuilding(state, 'assembler')!
  assert.ok(assembler, '攒够铁板后装配机应当可以建造')
  assembler.coalMode = true
  assignRecipe(state, assembler.id, 'ironGear', 1)
  assert.equal(assembler.slots[0]!.recipeId, 'ironGear', '装配机应能分配铁齿轮')

  for (let i = 300; i < 420; i++) tickFactory(state, ctx(i))

  assert.ok((state.stock.ironOre ?? 0) > 0 || (state.stock.ironPlate ?? 0) > 0, '应当产出铁矿石或铁板')
  assert.ok((state.stock.ironGear ?? 0) > 0, '应当产出铁齿轮')
  assert.ok((state.stock.coal ?? 0) < coal, '燃煤模式应当消耗煤')

  // 账户 tick 必须把实际产能写入 productionRates，供在线客户端诊断使用
  const account = createFactoryAccount('standard')
  account.factory = state
  tickFactoryAccount(account, 60)
  assert.ok((account.productionRates?.ironPlate ?? 0) > 0, '账户应记录实际铁板产能')
  assert.ok((account.productionMaterialRates?.ironPlate ?? 0) > 0, '账户应记录材料级实际产能')
}

// ---------- 2. 电力：火电供能，矿井电驱更快 ----------
{
  const state = createFactoryState('standard')
  state.stock.stoneBrick = 100
  state.stock.ironPlate = 200
  state.techs.push('power')
  const boiler = addBuilding(state, 'boiler')!
  assert.ok(boiler, '火力发电厂应当可以建造')
  boiler.slots[0]!.powerMachine = 'steamEngine'
  state.fluids.water = 1000
  const mine = addBuilding(state, 'mine')!
  setOreSlot(state, mine.id, 0, 'ironOre')
  assert.equal(mine.coalMode, undefined, '矿井默认电驱')
  tickFactory(state, ctx(100))
  assert.ok(state.powerRatio > 0.9, `有火电时满足率应为 1，实际 ${state.powerRatio}`)
  assert.equal(state.powerStats?.thermal.installed, 900, '火电装机容量应为 900kW')
  assert.equal(state.powerStats?.thermal.available, 900, '有燃料时火电可用容量应为 900kW')
  assert.ok((state.powerStats?.thermal.used ?? 0) > 0, '火电应承担当前负载')

  grantBuilding(state, 'solarArray')
  tickFactory(state, ctx(101))
  assert.equal(state.powerStats?.solar.installed, 60, '光电装机容量应独立统计')
  assert.equal(state.powerStats?.solar.available, 60, '白天光电可用容量应为 60kW')
  state.buildings = state.buildings.filter(building => building.type !== 'solarArray')

  // 拆掉发电厂后满足率归零，电驱矿井停摆
  const before = state.stock.ironOre ?? 0
  boiler.enabled = false
  for (let i = 0; i < 60; i++) tickFactory(state, ctx(200 + i))
  assert.ok(state.powerRatio < 0.1, `断电后满足率应接近 0，实际 ${state.powerRatio}`)
  assert.ok((state.stock.ironOre ?? 0) - before < 2, '断电后电驱矿井不应继续产出')
}

// ---------- 2.5 供电顺序与蓄电阵列夜间放电 ----------
{
  const state = createFactoryState('standard')
  state.techs.push('power')
  state.stock.ironPlate = 200
  state.stock.stoneBrick = 100
  state.stock.coal = 1000
  state.fluids.water = 100_000
  const boiler = addBuilding(state, 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  const mine = addBuilding(state, 'mine')!
  setOreSlot(state, mine.id, 0, 'ironOre')
  grantBuilding(state, 'solarArray')

  state.powerPriority = ['thermal', 'solar', 'nuclear']
  tickFactory(state, ctx(0))
  assert.equal(state.powerStats?.thermal.used, 90, '火电优先时应承担全部 90kW 负载')
  assert.equal(state.powerStats?.solar.used, 0, '光电优先级较低时不应承担负载')

  state.powerPriority = ['solar', 'thermal', 'nuclear']
  tickFactory(state, ctx(1))
  assert.equal(state.powerStats?.solar.used, 60, '光电优先后应承担 60kW')
  assert.equal(state.powerStats?.thermal.used, 30, '剩余 30kW 应由火电承担')

  boiler.fuelType = 'petroleumGas'
  state.fluids.petroleumGas = 100
  tickFactory(state, ctx(2))
  assert.equal(state.powerStats?.thermal.available, 900, '石油气充足时火电应可用')

  const nuclear = createFactoryState('standard')
  const reactor = grantBuilding(nuclear, 'nuclearReactor')
  assert.ok(reactor, '应能创建核反应堆')
  const reactorInstance = nuclear.buildings.find(b => b.type === 'nuclearReactor')!
  reactorInstance.slots[0]!.powerMachine = 'steamTurbine'
  nuclear.fluids.water = 10_000
  nuclear.stock.nuclearFuelCell = 10
  const reactorLoad = grantBuilding(nuclear, 'mine')
  assert.ok(reactorLoad, '核反应堆测试应能放置负载矿井')
  setOreSlot(nuclear, nuclear.buildings.find(b => b.type === 'mine')!.id, 0, 'ironOre')
  tickFactory(nuclear, ctx(3))
  assert.equal(nuclear.powerStats?.nuclear.installed, 40000, '汽轮机装机容量应为 40MW')
  assert.equal(nuclear.powerStats?.nuclear.available, 40000, '核燃料与冷却水充足时应可用')
  assert.ok((nuclear.stock.depletedNuclearFuelCell ?? 0) > 0, '反应堆燃烧燃料应产生乏燃料棒')

  // 离心机配方链：铀处理、铀增殖、乏燃料后处理
  assert.deepEqual(BUILDINGS.centrifuge.categories, ['centrifuge'], '离心机应只跑离心配方')
  assert.equal(RECIPE_MAP.uraniumEnrich?.category, 'centrifuge', '铀处理应在离心机中运行')
  assert.equal(RECIPE_MAP.kovarexEnrich?.category, 'centrifuge', '铀增殖应在离心机中运行')
  assert.equal(RECIPE_MAP.nuclearFuelReprocessing?.category, 'centrifuge', '乏燃料后处理应在离心机中运行')

  const kovarex = createFactoryState('standard')
  kovarex.techs.push('nuclear', 'kovarex')
  assert.ok(grantBuilding(kovarex, 'centrifuge'), '应能放置离心机')
  const kovarexCentrifuge = kovarex.buildings.find(b => b.type === 'centrifuge')!
  kovarex.stock.uranium235 = 40
  kovarex.stock.uranium238 = 5
  assignRecipe(kovarex, kovarexCentrifuge.id, 'kovarexEnrich', 1)
  tickFactory(kovarex, { ...ctx(4), satellitePower: 100_000 }, 60)
  assert.equal(kovarex.stock.uranium235, 41, '铀增殖应净增 1 铀-235')
  assert.equal(kovarex.stock.uranium238, 2, '铀增殖应净耗 3 铀-238')

  const reprocess = createFactoryState('standard')
  reprocess.techs.push('nuclear', 'nuclearReprocessing')
  grantBuilding(reprocess, 'centrifuge')
  const reprocessCentrifuge = reprocess.buildings.find(b => b.type === 'centrifuge')!
  reprocess.stock.depletedNuclearFuelCell = 5
  assignRecipe(reprocess, reprocessCentrifuge.id, 'nuclearFuelReprocessing', 1)
  tickFactory(reprocess, { ...ctx(5), satellitePower: 100_000 }, 60)
  assert.equal(reprocess.stock.depletedNuclearFuelCell, 0, '后处理应消耗 5 根乏燃料棒')
  assert.equal(reprocess.stock.uranium238, 3, '后处理应回收 3 铀-238')

  const stored = createFactoryState('standard')
  const storedMine = addBuilding(stored, 'mine')!
  setOreSlot(stored, storedMine.id, 0, 'ironOre')
  grantBuilding(stored, 'accumulatorBank')
  stored.storedEnergy = 5
  tickFactory(stored, ctx(0))
  assert.equal(stored.powerStats?.supplied, 0, '白天蓄电阵列不应放电')
  assert.equal(stored.storedEnergy, 5, '白天无盈余时蓄电应保持不变')
  tickFactory(stored, ctx(DAY_SECONDS - NIGHT_SECONDS + 1))
  assert.ok((stored.powerStats?.supplied ?? 0) >= 90, '夜间蓄电应承担负载')
  assert.ok((stored.storedEnergy ?? 0) < 5, '夜间放电后储能应下降')
}

// ---------- 2.6 断料槽位不消耗电力 ----------
{
  const state = createFactoryState('standard')
  state.stock.ironPlate = 100
  grantBuilding(state, 'assembler')
  const assembler = state.buildings.find(building => building.type === 'assembler')!
  assignRecipe(state, assembler.id, 'ironGear', 1)
  state.techs.push('power')
  state.stock.stoneBrick = 100
  const boiler = addBuilding(state, 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  state.fluids.water = 1000
  state.stock.coal = 1000
  state.stock.ironPlate = 0
  tickFactory(state, ctx(0))
  tickFactory(state, ctx(1))
  assert.equal(assembler.slots[0]!.status, 'starved', '缺少铁板时装配机应断料')
  assert.equal(state.powerStats?.demand, 0, '断料槽位不应计入电力需求')
}

// ---------- 2.7 实验室研究需要电力 ----------
{
  const state = createFactoryState('standard')
  state.techs.push('power')
  state.stock.automationPack = 1000
  grantBuilding(state, 'lab')
  const lab = state.buildings.find(building => building.type === 'lab')!
  lab.slots[0]!.techId = 'automation'
  tickFactory(state, ctx(0))
  assert.equal(lab.slots[0]!.status, 'undervolt', '无电时实验室应欠压')
  assert.equal(state.researchProgress.automation ?? 0, 0, '无电时不应推进研究')

  const boiler = grantBuilding(state, 'boiler')
  assert.ok(boiler, '应能创建火电')
  const boilerInstance = state.buildings.find(building => building.type === 'boiler')!
  boilerInstance.slots[0]!.powerMachine = 'steamEngine'
  state.fluids.water = 1000
  state.stock.coal = 1000
  tickFactory(state, ctx(1))
  assert.ok((state.researchProgress.automation ?? 0) > 0, '有电后实验室应推进研究')
}

// ---------- 2.7b 科技包不足一个 tick 时也要按剩余量推进 ----------
{
  const state = createFactoryState('standard')
  assert.ok(grantBuilding(state, 'lab', 2), '应能创建 Lv2 实验室')
  const lab = state.buildings.find(building => building.type === 'lab')!
  lab.slots[0]!.techId = 'automation'
  state.stock.automationPack = 1
  tickFactory(state, ctx(0))
  assert.ok((state.researchProgress.automation ?? 0) > 0, '科技包不足一个 tick 时应按剩余量推进研究')
  tickFactory(state, ctx(1))
  assert.equal(lab.slots[0]!.status, 'starved', '科技包耗尽后实验室应断料')
}

// ---------- 2.8 太阳能卫星计入光电 ----------
{
  const state = createFactoryState('standard')
  const mine = addBuilding(state, 'mine')!
  setOreSlot(state, mine.id, 0, 'ironOre')
  const satelliteCtx = ctx(0)
  satelliteCtx.satellitePower = 90
  tickFactory(state, satelliteCtx)
  assert.equal(state.powerStats?.solar.installed, 90, '太阳能卫星应计入光电装机')
  assert.equal(state.powerStats?.solar.available, 90, '白天太阳能卫星应可发电')
  const nightCtx = ctx(DAY_SECONDS - NIGHT_SECONDS)
  nightCtx.satellitePower = 90
  tickFactory(state, nightCtx)
  assert.equal(state.powerStats?.solar.available, 90, '太阳能卫星不受昼夜限制')
}

// ---------- 2.9 舰船功能数值 ----------
{
  assert.equal(shipCargoCapacity({ 小型货船: 1, 大型货船: 1, 回收船: 1 }), 3900, '所有货舱舰船都应计入运力')
  assert.equal(solarSatellitePower({ 太阳能卫星: 3 }), 300, '太阳能卫星应每颗提供 100kW')
  assert.equal(solarSatelliteMultiplier({ 太阳能卫星: 100 }), 1.5, '太阳能卫星数量应触发增幅')
  assert.equal(solarSatellitePower({ 太阳能卫星: 100 }), 15000, '100 颗太阳能卫星应获得 1.5 倍增幅')
  assert.equal(solarSatelliteMultiplier({ 太阳能卫星: 400 }), 3, '400 颗太阳能卫星应达到 3 倍增幅')
  assert.equal(solarSatellitePower({ 太阳能卫星: 400 }), 120000, '400 颗太阳能卫星应提供 120000kW')
  assert.equal(solarSatelliteMultiplier({ 太阳能卫星: 1000 }), 6, '增幅不应再封顶')
  assert.equal(solarSatellitePower({ 太阳能卫星: 1000 }), 600000, '1000 颗太阳能卫星应继续增加供电')
  assert.equal(solarSatelliteMultiplier({ 太阳能卫星: 5000 }), 26, '5000 颗太阳能卫星应达到 26 倍增幅')
  assert.equal(solarSatellitePower({ 太阳能卫星: 5000 }), 13_000_000, '5000 颗太阳能卫星应提供 1300 万 kW')
  assert.equal(solarSatellitePower({ 太阳能卫星: 6000 }), 13_000_000, '超过 5000 颗后不应继续增加供电')
  assert.equal(darkMatterRatePerHour({ 暗物质采集船: 2 }), 2, '暗物质采集船应每小时产 1 暗物质')
  assert.equal(spyScanCooldownMultiplier({ 间谍卫星: 3 }), 0.85, '间谍卫星应缩短扫描冷却')
  assert.equal(fleetCombatPower({ 轻型战斗机: 2, 死星: 1 }), 30, '战斗舰应计入舰队战斗力')

  const capAccount = createFactoryAccount('standard')
  capAccount.factory.stock.hullFrame = 5000
  capAccount.factory.stock.thrusterAssembly = 5000
  assert.equal(buildShipBatchAccount(capAccount, '太阳能卫星', 5000), true, '应能建满 5000 颗太阳能卫星')
  assert.equal(capAccount.ships['太阳能卫星'], 5000, '太阳能卫星数量应为 5000')
  assert.equal(buildShipBatchAccount(capAccount, '太阳能卫星', 1), false, '太阳能卫星超过 5000 颗后应拒绝建造')

  const account = createFactoryAccount('standard')
  account.ships['暗物质采集船'] = 2
  const before = account.darkMatter
  tickFactoryAccount(account, 3600)
  assert.ok(account.darkMatter >= before + 1.99, '暗物质采集船应随时间产出暗物质')
}

// ---------- 2.10 前哨拆除返还 50% 与舰船批量建造/拆除 ----------
{
  const account = createFactoryAccount('standard')
  const boiler = grantBuilding(account.factory, 'boiler', 1)
  assert.ok(boiler, '应能创建火电')
  const boilerInstance = account.factory.buildings.find(b => b.type === 'boiler')!
  const beforeFuelPatch = JSON.parse(JSON.stringify(account.factory)) as typeof account.factory
  assert.equal(setPowerFuelAccount(account, boilerInstance.id, 'solidFuel'), true, '火电应能切换固体燃料')
  assert.equal(boilerInstance.fuelType, 'solidFuel', '燃料应切换为固体燃料')
  const fuelOps = diffFactory(beforeFuelPatch, account.factory)
  assert.ok(fuelOps.some(op => op.p.endsWith('fuelType')), '燃料切换应生成联机增量')
  const clientFactory = JSON.parse(JSON.stringify(beforeFuelPatch)) as typeof account.factory
  applyFactoryDelta(clientFactory as unknown as Record<string, unknown>, { ops: fuelOps })
  assert.equal(clientFactory.buildings.find(b => b.type === 'boiler')?.fuelType, 'solidFuel', '客户端应应用燃料增量')
  assert.equal(setPowerFuelAccount(account, boilerInstance.id, 'coal'), true, '火电应能切回煤炭')
  assert.equal(boilerInstance.fuelType, 'coal', '燃料应切回煤炭')

  const outpost = createOutpost('测试前哨', 'ironOre', 'standard')
  outpost.mineSlots = 2
  outpost.warehouseLevel = 1
  outpost.solarLevel = 2
  account.outposts.push(outpost)
  const beforeIron = account.factory.stock.ironPlate ?? 0
  const beforeStone = account.factory.stock.stone ?? 0
  assert.equal(deleteOutpostAccount(account, outpost.id), true, '前哨应可拆除')
  assert.equal(account.outposts.length, 0, '拆除后前哨应消失')
  assert.equal(account.factory.stock.ironPlate, beforeIron + 45, '前哨铁板应返还 50%')
  assert.equal(account.factory.stock.stone, beforeStone + 10, '前哨石头应返还 50%')

  account.factory.stock.hullFrame = 30
  account.factory.stock.thrusterAssembly = 20
  assert.equal(buildShipBatchAccount(account, '大型货船', 10), true, '应能批量建造舰船')
  assert.equal(account.ships['大型货船'], 10, '批量建造数量应正确')
  assert.equal(dismantleShipAccount(account, '大型货船', 1), true, '舰船应可拆除')
  assert.equal(account.ships['大型货船'], 9, '拆除后舰船数量应减少')
  assert.equal(account.factory.stock.hullFrame, 1, '拆除应返还 50% 船体组件')
}

// ---------- 2.11 光电满足时不消耗火电燃料 ----------
{
  const state = createFactoryState('standard')
  grantBuilding(state, 'solarArray', 2)
  grantBuilding(state, 'boiler')
  const boiler = state.buildings.find(b => b.type === 'boiler')!
  boiler.slots[0]!.powerMachine = 'steamEngine'
  grantBuilding(state, 'mine')
  const mine = state.buildings.find(b => b.type === 'mine')!
  setOreSlot(state, mine.id, 0, 'ironOre')
  state.stock.coal = 100
  state.fluids.water = 100
  tickFactory(state, ctx(0))
  assert.equal(state.powerStats?.supplied, 90, '光电应满足矿井需求')
  assert.equal(boiler.slots[0]!.status, 'standby', '未调度的蒸汽机应显示备用')
  assert.equal(state.stock.coal, 100, '备用火电不应消耗煤炭')
  assert.equal(state.fluids.water, 100, '备用火电不应消耗水')
}

// ---------- 3. 研究：实验室消耗科技包推进科技 ----------
{
  const state = createFactoryState('standard')
  state.stock.ironPlate = 100
  state.stock.copperPlate = 100
  const lab = addBuilding(state, 'lab')!
  assert.ok(lab, '实验室应当可以建造')
  state.stock.automationPack = 500
  lab.slots[0]!.techId = 'power'
  for (let i = 0; i < TECH_MAP.power.cost; i++) tickFactory(state, ctx(i))
  assert.ok(state.techs.includes('power'), '应当完成电力系统')
  assert.ok((state.stock.automationPack ?? 0) < 500, '应当消耗自动化包')
  assert.equal((state.stock.automationPack ?? 0), 500 - TECH_MAP.power.cost, '消耗量应等于科技成本')
}

// ---------- 4. 库存上限：无仓库时封顶 50000 ----------
{
  const state = createFactoryState('standard')
  state.stock.ironPlate = 49990
  const mine = addBuilding(state, 'mine')!
  mine.coalMode = true
  setOreSlot(state, mine.id, 0, 'ironOre')
  const furnace = addBuilding(state, 'stoneFurnace')!
  assignRecipe(state, furnace.id, 'ironPlate', 1)
  for (let i = 0; i < 500; i++) tickFactory(state, ctx(i))
  assert.ok((state.stock.ironPlate ?? 0) <= 50000, '铁板不应超过仓库上限')
  const blocked = state.buildings.some(b => b.slots.some(s => s.status === 'blocked'))
  assert.ok(blocked, '达到上限后应出现堵塞状态')
}

console.log('工厂引擎冒烟通过：自举链路、电力满足率、研究推进、库存上限')

// ---------- 5. 波次：炮塔输出与首通掉落 ----------
{
  const { createBattle, stepBattle, baseDrops, rewardFactor, waveHp, maxWave, disturbanceLevel, turretLoadout } = await import('@/logic/factory/waves')
  const state = createFactoryState('standard')
  state.techs.push('basicMilitary')
  state.stock.ironPlate = 1000
  state.stock.copperPlate = 1000
  const turret = addBuilding(state, 'turret', 4)!
  assert.ok(turret, '炮塔应当可以建造')
  state.stock.magazine = 1000
  assert.ok(turretLoadout(state).damageMultiplier > 1, '炮塔等级应提供额外伤害倍率')

  const hp1 = waveHp(1, 1, 1)
  assert.equal(hp1, 3240, `第 1 波基础 HP 应为 3240，实际 ${hp1}`)
  assert.ok(disturbanceLevel(state) >= 1, '扰动等级至少为 1')
  assert.ok(maxWave(state) >= 5, '扰动 1 时可挑战第 5 波')

  const battle = createBattle(state, 1, 1)
  let guard = 0
  while (!battle.finished && guard < 10000) {
    stepBattle(state, battle, 1)
    guard++
  }
  assert.ok(battle.finished && battle.won, '第 1 波应当胜利')
  assert.ok((state.stock.magazine ?? 0) < 1000, '应当消耗弹药')

  const drops = baseDrops(1, 'standard')
  assert.ok(drops.rustAlloy >= 4 && drops.rustAlloy <= 8, '锈蚀合金 4~8')
  assert.equal(drops.neuralCord, 0, '普通波不掉神经索')
  assert.equal(rewardFactor(0, true), 1.5, '每日首通系数 150%')
  assert.equal(rewardFactor(3, false), 0.1, '第四次起 10%')
}

console.log('工厂引擎冒烟通过：自举链路、电力满足率、研究推进、库存上限、波次结算')

// ---------- 6. 诊断面板：产能窗口、状态聚合与缺失项 ----------
{
  const { ProductionWindow, recipeDiagnostics, recipeMissing, recipeStatus } = await import('@/logic/factory/diagnostics')
  const productionWindow = new ProductionWindow()
  // 状态聚合
  assert.equal(recipeStatus([]), 'idle', '无槽位 = 无槽位')
  assert.equal(recipeStatus(['running', 'running']), 'running', '全部运行 = 正常')
  assert.equal(recipeStatus(['running', 'starved']), 'starved', '有断料 = 断料')
  assert.equal(recipeStatus(['starved', 'blocked']), 'blocked', '堵塞优先于断料')

  // 产能窗口：60 秒产出归因
  const state = createFactoryState('standard')
  const furnace = addBuilding(state, 'stoneFurnace', 2)!
  assert.ok(furnace, '石炉应当可以建造')
  assignRecipe(state, furnace.id, 'ironPlate', 2)
  state.stock.ironOre = 10000

  for (let i = 0; i < 60; i++) {
    const report = tickFactory(state, ctx(i), 1)
    productionWindow.add(state, report, 1)
  }
  const ironRate = productionWindow.rateOf('ironPlate')
  assert.ok(ironRate > 0.1, `60 秒后铁板实际产能应大于 0.1/s，实际 ${ironRate}`)

  // 诊断行
  const rows = recipeDiagnostics(state, productionWindow)
  const ironRow = rows.find(r => r.recipeId === 'ironPlate')!
  assert.ok(ironRow, '铁板应有诊断行')
  assert.equal(ironRow.slots, 2, '铁板占 2 槽')
  assert.ok(ironRow.theoretical > 0, '理论产能为正')
  assert.ok(ironRow.actual > 0, '实际产能为正')

  // 缺失项：断料缺铁矿石
  state.stock.ironOre = 0
  tickFactory(state, ctx(120), 1)
  const missing = recipeMissing(state, 'ironPlate', 'starved')
  assert.ok(missing.includes('铁矿石'), `断料缺失项应含铁矿石，实际 ${missing.join('、')}`)
}

// ---------- 7. 配给优先级：同 tick 内高优先配方先拿料 ----------
{
  const state = createFactoryState('standard')
  state.techs.push('mechanics')
  const pipeMachine = grantBuilding(state, 'assembler', 1)
  const gearMachine = grantBuilding(state, 'assembler', 1)
  const pipeInst = state.buildings.find(b => b.type === 'assembler' && b.slots[0]?.recipeId === null)!
  const gearInst = state.buildings.filter(b => b.type === 'assembler')[1]!
  assert.ok(pipeMachine && gearMachine, '装配机应可建造')
  assignRecipe(state, pipeInst.id, 'pipe', 1)
  assignRecipe(state, gearInst.id, 'ironGear', 1)
  for (const inst of [pipeInst, gearInst]) {
    inst.coalMode = true
    const slot = inst.slots[0]!
    slot.progress = 1
    slot.status = 'running'
  }
  state.stock.ironPlate = 2 // 只够 pipe×1，不够 ironGear×2
  state.priority = { ironPlate: ['pipe', 'ironGear'] }
  const report = tickFactory(state, ctx(0), 1)
  assert.ok((report.produced.pipe ?? 0) > 0, '高优先的管道应先拿到铁板')
  assert.equal(report.produced.ironGear ?? 0, 0, '低优先的齿轮应断料')
}

// ---------- 8. 工程服装备：网格、个人电网与效果 ----------
{
  const state = createFactoryState('standard')
  state.suit = 'modular'
  state.equipment.personalSolar = 1
  state.equipment.exoskeleton = 1
  assert.ok(equipAccount(state, 'personalSolar'), '太阳能板应可装备')
  assert.ok(equipAccount(state, 'exoskeleton'), '外骨骼应可装备')
  let effects = equipmentEffects(state)
  assert.equal(effects.supply, 30, '个人太阳能应提供 30 kW')
  assert.equal(effects.demand, 20, '外骨骼应耗电 20 kW')
  assert.equal(effects.speedBonus, 0.05, '外骨骼应提供 5% 速度')
  assert.equal(state.equipment.personalSolar, 0, '装备后仓库应扣减')

  state.equipment.personalRobot = 1
  assert.ok(equipAccount(state, 'personalRobot'), '个人机器人应可装备')
  effects = equipmentEffects(state)
  assert.equal(effects.moduleSlots, 0, '供电不足时个人机器人应停用')
  assert.equal(effects.speedBonus, 0, '供电不足时外骨骼应停用')

  state.equipment.portableReactor = 1
  assert.ok(equipAccount(state, 'portableReactor'), '便携核反应堆应可装备')
  effects = equipmentEffects(state)
  assert.equal(effects.moduleSlots, 1, '供电充足时个人机器人提供 1 个模块槽')
  assert.equal(effects.speedBonus, 0.05, '供电充足时外骨骼恢复')

  const exo = state.equipped!.find(item => item.equipmentId === 'exoskeleton')!
  assert.ok(unequipAccount(state, exo.id), '装备应可卸下')
  assert.equal(state.equipment.exoskeleton, 1, '卸下后应回到仓库')
  assert.equal(equipmentEffects(state).speedBonus, 0, '卸下后速度加成应消失')
}

// ---------- 9. 产线模板：保存与套用槽位分配 ----------
{
  const account = createFactoryAccount('standard')
  const state = account.factory
  state.techs.push('mechanics')
  const assembler = grantBuilding(state, 'assembler', 1)
  assert.ok(assembler, '装配机应可创建')
  const inst = state.buildings.find(b => b.type === 'assembler')!
  assignRecipe(state, inst.id, 'pipe', 1)
  assert.ok(saveTemplateAccount(account, '测试模板').ok, '模板应可保存')
  const template = state.templates![0]!
  inst.slots[0]!.recipeId = null
  assert.ok(applyTemplateAccount(account, template.id), '模板应可套用')
  assert.equal(inst.slots[0]!.recipeId, 'pipe', '套用后应恢复管道配方')
  assert.equal(saveTemplateAccount(account, '第二套').ok, true, '模板数量未超限')
  assert.equal(state.templates!.length, 2, '模板应保存两套')
}

// ---------- 10. 生产统计历史：分钟桶、速率与曲线 ----------
{
  const account = createFactoryAccount('standard')
  const history = statsHistoryOf(account)
  history.record(60, 60, { powerRatio: 1, produced: { ironPlate: 60 }, consumed: { ironOre: 60 }, researched: [] }, account.factory.powerStats)
  const summary = history.summarize('1m')
  assert.equal(summary.seconds, 60, '统计窗口应累计 60 秒')
  assert.equal(summary.produced.ironPlate, 60, '统计应记录产量')
  assert.equal(Math.round((summary.produced.ironPlate / summary.seconds) * 60), 60, '每分钟产量应为 60')
  assert.ok(history.series('1m', 'produced', 'ironPlate').length > 0, '统计曲线应有点')
}

console.log('工厂引擎冒烟通过：自举链路、电力满足率、研究推进、库存上限、波次结算、诊断面板、配给优先级、工程服装备、产线模板、生产统计')
