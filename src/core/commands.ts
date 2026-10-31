/**
 * 命令层（Command Layer）
 *
 * 所有会改变游戏状态的操作都必须走这里，而不是由 UI 直接改 store。
 * 这样做的目的：
 * 1. 服务端可以复用同一套校验逻辑（防作弊）；
 * 2. 玩家操作变成可序列化的数据，便于联机传输与回放；
 * 3. UI 只关心「成功/失败」，不关心规则细节。
 *
 * 约定：
 * - 命令只描述「意图」，所有校验与副作用都在这里完成；
 * - 成功返回 `{ ok: true }`（需要时带产物）；
 * - 失败返回 `{ ok: false, reason? }`，reason 是 i18n key，缺省时由调用方给出兜底文案。
 */
import type { ChatMessage, Planet, Player } from '@/types/game'
import type { EngineContext, World } from './types'
import { allPlayers, findPlayerById } from './world'
import { getWorldLayout, systemIdAt } from './galaxyContext'
import { laneHops } from '@/logic/hyperlaneLogic'
import { signalOf, tradeBucketOf } from '@/logic/signalLogic'
import * as messageLogic from '@/logic/messageLogic'
import type { MessageCollection } from '@/logic/messageLogic'
import type { BuildingId, EquipmentId, InfiniteResearchId, LaunchSelection, MaterialId, ModuleType, PowerFuel, PowerMachine, PowerSourceKey, TechId } from '@/types/factory'
import type { OrderSide } from '@/logic/factory/market'
import type { FreeFleetEventType } from '@/logic/factory/factions'
import * as factoryActions from '@/logic/factory/actions'
import { spyScanCooldownMultiplier } from '@/logic/factory/ships'
import * as globalMarket from '@/logic/factory/globalMarket'

/** 星图扫描：同一恒星系的冷却时间 */
export const GALAXY_SCAN_COOLDOWN_MS = 10 * 60 * 1000
/** 星图扫描：基础射程（跳），再叠加天体物理等级 */
export const GALAXY_SCAN_RANGE_BASE = 2

/** 单条聊天消息最大长度 */
export const MAX_CHAT_LENGTH = 160
/** 同一玩家发送聊天的最小间隔 */
export const CHAT_COOLDOWN_MS = 1000
/** 每个玩家保留的聊天记录条数 */
export const MAX_CHAT_HISTORY = 100

/** 所有可派发的游戏命令 */
export type GameCommand =
  // 聊天（联机模式）
  | { type: 'chat.send'; text: string; toPlayerId?: string }
  // 星图（扫描 / 命名）
  | { type: 'galaxy.scan'; planetId: string; targetSystemId: string }
  | { type: 'galaxy.rename'; systemId: string; name: string }
  | { type: 'signal.collect'; systemId: string }
  | { type: 'signal.warp'; systemId: string }
  | { type: 'signal.trade'; systemId: string; goodIndex: number }
  | { type: 'signal.lair'; systemId: string }
  | { type: 'planet.rename'; planetId: string; name: string }
  // 消息 / 通知（服务端权威数组）
  | { type: 'messages.clear'; collections: MessageCollection[] }
  | { type: 'messages.delete'; collection: MessageCollection; id: string }
  | { type: 'messages.markRead'; collections: MessageCollection[]; id?: string }
  // 工厂（§14.1：全部通过命令层，服务端与单机共用）
  | { type: 'factory.build'; buildingType: BuildingId; level?: number; x?: number; y?: number }
  | { type: 'factory.buildBatch'; buildingType: BuildingId; level?: number; cells: Array<{ x: number; y: number }> }
  | { type: 'factory.move'; instanceId: string; x: number; y: number }
  | { type: 'factory.swap'; firstId: string; secondId: string }
  | { type: 'factory.layout'; placements: Array<{ instanceId: string; x: number; y: number }> }
  | { type: 'factory.selection'; ids: string[]; action: 'enable' | 'disable' | 'clearSlots' | 'demolish' }
  | { type: 'factory.batchConfigure'; ids: string[]; buildingType: BuildingId; slots: Array<{ recipeId: string | null; powerMachine?: PowerMachine | null }> }
  | { type: 'factory.batchUpgrade'; ids: string[] }
  | { type: 'factory.batchRecipe'; ids: string[]; recipeId: string; slotMode: 'all' | 'empty' }
  | { type: 'factory.batchOre'; ids: string[]; ore: MaterialId | null }
  | { type: 'factory.batchModule'; ids: string[]; moduleType: ModuleType; count: number }
  | { type: 'factory.swapGroups'; placements: Array<{ instanceId: string; x: number; y: number }> }
  | { type: 'factory.zone.create'; cells: string[]; name: string; color: string; icon?: string; mergeInto?: string }
  | { type: 'factory.zone.delete'; zoneId: string }
  | { type: 'factory.upgrade'; instanceId: string }
  | { type: 'factory.demolish'; instanceId: string }
  | { type: 'factory.assign'; instanceId: string; recipeId: string; count: number }
  | { type: 'factory.priority.set'; material: MaterialId; recipeIds: string[] }
  | { type: 'factory.assignOre'; instanceId: string; slotIndex: number; ore: MaterialId | null }
  | { type: 'factory.setSlot'; instanceId: string; slotIndex: number; recipeId: string | null }
  | { type: 'factory.setModule'; instanceId: string; moduleType: ModuleType; count: number }
  | { type: 'factory.equipment.equip'; equipmentId: EquipmentId }
  | { type: 'factory.equipment.unequip'; equippedId: string }
  | { type: 'factory.template.save'; name: string }
  | { type: 'factory.template.apply'; id: string }
  | { type: 'factory.template.delete'; id: string }
  | { type: 'factory.bindTech'; instanceId: string; slotIndex: number; techId: TechId | null }
  | { type: 'factory.toggle'; instanceId: string }
  | { type: 'factory.toggleCoal'; instanceId: string }
  | { type: 'factory.power.machine'; instanceId: string; slotIndex: number; machine: PowerMachine | null }
  | { type: 'factory.power.fuel'; instanceId: string; fuel: PowerFuel }
  | { type: 'factory.power.priority'; order: PowerSourceKey[] }
  | { type: 'factory.building.batch'; buildingType: BuildingId; action: 'clearSlots' | 'enable' | 'disable' }
  | { type: 'factory.market.place'; side: OrderSide; material: MaterialId; price: number; amount: number; expiresIn?: number }
  | { type: 'factory.market.direct'; side: OrderSide; material: MaterialId; amount: number }
  | { type: 'factory.market.cancel'; orderId: string }
  | { type: 'factory.market.cancelAll' }
  | { type: 'factory.campaign.claim'; questId: string }
  | { type: 'factory.faction.buyBlueprint' }
  | { type: 'factory.faction.useBlueprint'; techId: TechId }
  | { type: 'factory.faction.startEvent'; eventType: FreeFleetEventType }
  | { type: 'factory.faction.claimEvent'; id: string }
  | { type: 'factory.ship.build'; name: string; count?: number }
  | { type: 'factory.ship.dismantle'; name: string; count?: number }
  | { type: 'factory.outpost.colonize'; name: string; ore: MaterialId }
  | { type: 'factory.outpost.buildMine'; id: string; levels?: number }
  | { type: 'factory.outpost.buildWarehouse'; id: string }
  | { type: 'factory.outpost.buildSolar'; id: string }
  | { type: 'factory.outpost.delete'; id: string }
  | { type: 'factory.outpost.assignCargo'; id: string; cargo: number }
  | { type: 'factory.wave.start'; wave: number; overload?: boolean }
  | { type: 'factory.wave.auto'; wave: number }
  | { type: 'factory.wave.abandon' }
  | { type: 'factory.research.start'; techId: TechId }
  | { type: 'factory.research.cancel'; instanceId: string; slotIndex: number }
  | { type: 'factory.research.infinite'; id: InfiniteResearchId }
  | { type: 'factory.launch'; selection: LaunchSelection }

/** 命令成功 */
export interface CommandSuccess {
  ok: true
  /** 星图扫描结果（只在 galaxy.scan 时返回） */
  galaxyScan?: { systemId: string; scans: number; tier: 1 | 2 }
  /** 工厂蓝图价格等返回数据 */
  price?: number
  /** 批量配置统计 */
  batchConfig?: { buildings: number; slots: number; skipped: number }
  /** 批量建造统计 */
  batchBuild?: { built: number; skipped: number }
  /** 通用批量操作统计 */
  batchAction?: { buildings: number; slots: number; skipped: number }
  /** 创建/合并后的区域 id */
  zoneId?: string
}

/** 命令失败 */
export interface CommandFailure {
  ok: false
  /** i18n key，缺省时由调用方给出兜底文案 */
  reason?: string
}

export type CommandResult = CommandSuccess | CommandFailure

const succeed = (payload: Omit<CommandSuccess, 'ok'> = {}): CommandSuccess => ({ ok: true, ...payload })
const fail = (reason?: string): CommandFailure => ({ ok: false, reason })

/** 在当前玩家的星球中查找目标星球（服务端同样适用：只有自己的星球能被操作） */
const findOwnPlanet = (world: World, planetId: string): Planet | undefined =>
  world.player.planets.find(planet => planet.id === planetId)

/**
 * 执行一条命令
 *
 * @param world 世界状态（就地修改）
 * @param ctx 引擎上下文
 * @param command 命令
 */
export const applyCommand = (world: World, ctx: EngineContext, command: GameCommand): CommandResult => {
  const now = ctx.now?.() ?? Date.now()
  const player = world.player

  switch (command.type) {
    /* ---------------------------------- 建筑 ---------------------------------- */
    case 'chat.send': {
      const text = command.text.trim().slice(0, MAX_CHAT_LENGTH)
      if (!text) return fail()

      // 防刷屏：同一玩家 1 秒内只能发一条
      const lastOwnMessage = (player.chatMessages ?? [])
        .filter(message => message.fromId === player.id)
        .reduce((latest, message) => Math.max(latest, message.timestamp), 0)
      if (now - lastOwnMessage < CHAT_COOLDOWN_MS) return fail()

      const message: ChatMessage = {
        id: `chat_${now}_${player.id}_${Math.floor(Math.random() * 1000)}`,
        timestamp: now,
        fromId: player.id,
        fromName: player.name,
        toId: command.toPlayerId,
        text,
        read: false
      }

      // 私聊只投递给双方，公共频道投递给所有玩家
      const recipients = command.toPlayerId
        ? [player, findPlayerById(world, command.toPlayerId)].filter((candidate): candidate is Player => !!candidate)
        : allPlayers(world)

      for (const recipient of recipients) {
        if (!recipient.chatMessages) recipient.chatMessages = []
        recipient.chatMessages.push({ ...message })
        // 只保留最近若干条，避免存档无限膨胀
        if (recipient.chatMessages.length > MAX_CHAT_HISTORY) {
          recipient.chatMessages.splice(0, recipient.chatMessages.length - MAX_CHAT_HISTORY)
        }
      }

      return succeed()
    }

    /* ----------------------------------- 星图 ---------------------------------- */
    case 'galaxy.scan': {
      const planet = findOwnPlanet(world, command.planetId)
      if (!planet) return fail('errors.planetNotFound')

      const layout = getWorldLayout(world)
      const target = layout.systemIndex.get(command.targetSystemId)
      if (!target || target.cycle !== (world.cycle ?? 1)) return fail('errors.scanOutOfRange')

      // 射程：基础 2 跳 + 每 5 项工厂科技 +1 跳
      const maxHops = GALAXY_SCAN_RANGE_BASE + Math.floor((player.factory.factory.techs.length ?? 0) / 5)
      const fromSystemId = systemIdAt(world, planet.position)
      const hops = laneHops(layout.adjacency, fromSystemId, target.id, maxHops)
      if (!Number.isFinite(hops)) return fail('errors.scanOutOfRange')

      const existing = player.discoveredSystems?.[target.id]
      const scanCooldown = GALAXY_SCAN_COOLDOWN_MS * spyScanCooldownMultiplier(player.factory.ships)
      if (existing && now - existing.at < scanCooldown) return fail('errors.scanCooldown')

      const scans = (existing?.scans ?? 0) + 1
      player.discoveredSystems = {
        ...(player.discoveredSystems ?? {}),
        [target.id]: { at: now, scans, named: existing?.named }
      }

      return succeed({ galaxyScan: { systemId: target.id, scans, tier: scans >= 2 ? 2 : 1 } })
    }

    case 'messages.clear': {
      if (!Array.isArray(command.collections)) return fail()
      if (command.collections.some(collection => !messageLogic.isMessageCollection(collection))) return fail()
      messageLogic.clearMessages(player, command.collections)
      return succeed()
    }
    case 'messages.delete': {
      if (!messageLogic.isMessageCollection(command.collection)) return fail()
      // 幂等：其他设备已经删掉时也视为成功
      messageLogic.deleteMessage(player, command.collection, command.id)
      return succeed()
    }
    case 'messages.markRead': {
      if (!Array.isArray(command.collections)) return fail()
      if (command.collections.some(collection => !messageLogic.isMessageCollection(collection))) return fail()
      messageLogic.markMessagesRead(player, command.collections, command.id)
      return succeed()
    }
    case 'planet.rename': {
      const target = player.planets.find(planet => planet.id === command.planetId)
      if (!target) return { ok: false, reason: 'errors.requirementsNotMet' }
      const name = command.name.trim()
      if (name.length < 2) return { ok: false, reason: 'errors.renameTooShort' }

      // 星球名不可重名（自己 + 其他玩家 + NPC 星球）
      const taken = [
        ...(world.players ?? []).flatMap(other => other.planets),
        ...Object.values(world.planets ?? {})
      ].some(planet => planet.id !== target.id && planet.name.toLowerCase() === name.toLowerCase())
      if (taken) return { ok: false, reason: 'errors.nameTaken' }

      target.name = name.slice(0, 20)
      return { ok: true }
    }
    case 'signal.warp': {
      const record = player.discoveredSystems?.[command.systemId]
      if (!record) return { ok: false, reason: 'errors.requiresDiscovery' }
      if (record.wormholeUsed) return { ok: false, reason: 'errors.alreadyClaimed' }

      const signal = signalOf(world.layoutSeed ?? 20261018, command.systemId, [...getWorldLayout(world).systemIndex.keys()])
      if (!signal || signal.kind !== 'wormhole' || !signal.targetSystemId) {
        return { ok: false, reason: 'errors.noSignal' }
      }

      const WORMHOLE_COST = 100
      if (player.factory.darkMatter < WORMHOLE_COST) {
        return { ok: false, reason: 'errors.insufficientResources' }
      }

      player.factory.darkMatter -= WORMHOLE_COST
      record.wormholeUsed = true
      player.discoveredSystems ??= {}
      player.discoveredSystems[signal.targetSystemId] = { at: now, scans: 1 }
      return { ok: true }
    }
    case 'signal.collect': {
      const record = player.discoveredSystems?.[command.systemId]
      if (!record) return { ok: false, reason: 'errors.requiresDiscovery' }
      if (record.signalClaimed) return { ok: false, reason: 'errors.alreadyClaimed' }

      const signal = signalOf(
        world.layoutSeed ?? 20261018,
        command.systemId,
        [...getWorldLayout(world).systemIndex.keys()],
        now,
        player.cycle ?? 1
      )
      if (!signal || (signal.kind !== 'derelict' && signal.kind !== 'ruin')) {
        return { ok: false, reason: 'errors.noSignal' }
      }

      const materials = { ...signal.reward }
      if (signal.kind === 'ruin') {
        const rand = ctx.random ?? Math.random
        materials.rustAlloy = (materials.rustAlloy ?? 0) + 3 + Math.floor(rand() * 6)
      }
      factoryActions.grantMaterialsAccount(player.factory, materials)
      record.signalClaimed = true
      ctx.emit(
        {
          kind: 'factoryMaterials',
          materials,
          source: signal.kind === 'ruin' ? 'ruin' : 'other'
        },
        player.id
      )
      return { ok: true }
    }
    case 'signal.trade': {
      const record = player.discoveredSystems?.[command.systemId]
      if (!record) return { ok: false, reason: 'errors.requiresDiscovery' }

      const signal = signalOf(
        world.layoutSeed ?? 20261018,
        command.systemId,
        [...getWorldLayout(world).systemIndex.keys()],
        now,
        player.cycle ?? 1
      )
      if (!signal || signal.kind !== 'tradingPost' || !signal.goods) {
        return { ok: false, reason: 'errors.noSignal' }
      }

      const bucket = tradeBucketOf(now)
      if (record.tradeBucket !== bucket) {
        record.tradeBucket = bucket
        record.tradePurchased = []
      }
      const purchased = record.tradePurchased ?? []
      if (purchased.includes(command.goodIndex)) return { ok: false, reason: 'errors.alreadyClaimed' }
      const good = signal.goods[command.goodIndex]
      if (!good) return { ok: false, reason: 'errors.invalidTarget' }

      if (player.factory.darkMatter < good.price) {
        return { ok: false, reason: 'errors.insufficientResources' }
      }

      player.factory.darkMatter -= good.price
      factoryActions.grantMaterialsAccount(player.factory, { [good.material]: good.amount })
      record.tradePurchased = [...purchased, command.goodIndex]
      return { ok: true }
    }
    case 'signal.lair': {
      const record = player.discoveredSystems?.[command.systemId]
      if (!record) return { ok: false, reason: 'errors.requiresDiscovery' }
      if (record.lairCleared) return { ok: false, reason: 'errors.alreadyClaimed' }

      const signal = signalOf(
        world.layoutSeed ?? 20261018,
        command.systemId,
        [...getWorldLayout(world).systemIndex.keys()],
        now,
        player.cycle ?? 1
      )
      if (!signal || signal.kind !== 'lair') return { ok: false, reason: 'errors.noSignal' }

      const combatNames = ['轻型战斗机', '重型战斗机', '巡洋舰', '战列舰', '战列巡洋舰', '轰炸机', '驱逐舰', '死亡之星']
      const ships = player.factory.ships
      const power = combatNames.reduce((sum, name) => sum + (ships[name] ?? 0) * 10, 0)
      if (power < (signal.lairPower ?? 0)) return { ok: false, reason: 'errors.insufficientShips' }

      // 巢穴战损：每类作战舰船损失 10%（至少 1 艘）
      for (const name of combatNames) {
        const count = ships[name] ?? 0
        if (count > 0) ships[name] = Math.max(0, count - Math.max(1, Math.floor(count * 0.1)))
      }

      const materials = { ...signal.reward }
      factoryActions.grantMaterialsAccount(player.factory, materials)
      record.lairCleared = true
      ctx.emit({ kind: 'factoryMaterials', materials, source: 'lair' }, player.id)
      return { ok: true }
    }
    case 'galaxy.rename': {
      const record = player.discoveredSystems?.[command.systemId]
      if (!record) return fail('errors.scanOutOfRange')

      const name = command.name.trim().replace(/\s+/g, ' ').slice(0, 24)
      if (name.length < 2) return fail('errors.renameTooShort')

      // 恒星系名不可重名：布局默认名 + 其他玩家的自定义名
      const layout = getWorldLayout(world)
      const takenBySystem = [...layout.systemIndex.values()].some(
        system => system.id !== command.systemId && system.name.toLowerCase() === name.toLowerCase()
      )
      const takenByCustom = allPlayers(world).some(other =>
        Object.entries(other.discoveredSystems ?? {}).some(
          ([id, record]) => id !== command.systemId && record.named && record.name?.toLowerCase() === name.toLowerCase()
        )
      )
      if (takenBySystem || takenByCustom) return fail('errors.nameTaken')

      // 命名权归首个命名者；已命名后其它人不能再改
      const owner = allPlayers(world).find(other => other.discoveredSystems?.[command.systemId]?.namedBy)?.discoveredSystems?.[
        command.systemId
      ]?.namedBy
      if (owner && owner !== player.id) return fail('errors.renameAlreadyNamed')

      // 名字随发现记录同步：所有"已发现该星系"的玩家都会看到新名字
      for (const other of allPlayers(world)) {
        const otherRecord = other.discoveredSystems?.[command.systemId]
        if (!otherRecord) continue
        other.discoveredSystems![command.systemId] = {
          ...otherRecord,
          named: true,
          name,
          namedBy: player.id
        }
      }

      return succeed()
    }
    /* ---------------------------------- 工厂 ---------------------------------- */
    case 'factory.build': {
      const inst = factoryActions.buildBuildingAccount(player.factory, command.buildingType, command.level ?? 1, command.x, command.y)
      return inst ? succeed() : fail('errors.requirementsNotMet')
    }
    case 'factory.buildBatch': {
      const result = factoryActions.buildBuildingsAtAccount(player.factory, command.buildingType, command.cells, command.level ?? 1)
      return result.built > 0 ? succeed({ batchBuild: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.move': {
      return factoryActions.moveBuildingAccount(player.factory, command.instanceId, command.x, command.y)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.swap': {
      return factoryActions.swapBuildingsAccount(player.factory, command.firstId, command.secondId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.layout': {
      return factoryActions.layoutBuildingsAccount(player.factory, command.placements)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.selection': {
      const count = factoryActions.batchBuildingsAccount(player.factory, command.ids, command.action)
      return count > 0 ? succeed() : fail('errors.requirementsNotMet')
    }
    case 'factory.batchConfigure': {
      const result = factoryActions.applyConfigToBuildingsAccount(player.factory, command.ids, command.buildingType, command.slots)
      return result.buildings > 0 ? succeed({ batchConfig: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.batchUpgrade': {
      const result = factoryActions.batchUpgradeBuildingsAccount(player.factory, command.ids)
      return result.buildings > 0 ? succeed({ batchAction: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.batchRecipe': {
      const result = factoryActions.batchSetRecipeAccount(player.factory, command.ids, command.recipeId, command.slotMode)
      return result.buildings > 0 ? succeed({ batchAction: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.batchOre': {
      const result = factoryActions.batchSetOreAccount(player.factory, command.ids, command.ore)
      return result.buildings > 0 ? succeed({ batchAction: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.batchModule': {
      const result = factoryActions.batchSetModulesAccount(player.factory, command.ids, command.moduleType, command.count)
      return result.buildings > 0 ? succeed({ batchAction: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.swapGroups': {
      const result = factoryActions.swapBuildingGroupsAccount(player.factory, command.placements)
      return result.buildings > 0 ? succeed({ batchAction: result }) : fail('errors.requirementsNotMet')
    }
    case 'factory.zone.create': {
      const zone = factoryActions.createZoneAccount(player.factory, command.cells, command.name, command.color, command.icon, command.mergeInto)
      return zone ? succeed({ zoneId: zone.id }) : fail('errors.requirementsNotMet')
    }
    case 'factory.zone.delete': {
      return factoryActions.deleteZoneAccount(player.factory, command.zoneId) ? succeed() : fail('errors.requirementsNotMet')
    }
    case 'factory.upgrade': {
      return factoryActions.upgradeBuildingAccount(player.factory, command.instanceId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.demolish': {
      return factoryActions.demolishBuildingAccount(player.factory, command.instanceId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.assign': {
      const inst = player.factory.factory.buildings.find(b => b.id === command.instanceId)
      if (!inst) return fail('errors.requirementsNotMet')
      factoryActions.assignRecipeAccount(player.factory, command.instanceId, command.recipeId, command.count)
      return succeed()
    }
    case 'factory.priority.set': {
      return factoryActions.setPriorityAccount(player.factory, command.material, command.recipeIds)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.assignOre': {
      return factoryActions.assignOreAccount(player.factory, command.instanceId, command.slotIndex, command.ore)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.setSlot': {
      return factoryActions.setSlotAccount(player.factory, command.instanceId, command.slotIndex, command.recipeId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.setModule': {
      return factoryActions.setModuleAccount(player.factory, command.instanceId, command.moduleType, command.count)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.equipment.equip': {
      return factoryActions.equipEquipmentAccount(player.factory, command.equipmentId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.equipment.unequip': {
      return factoryActions.unequipEquipmentAccount(player.factory, command.equippedId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.template.save': {
      const result = factoryActions.saveTemplateAccount(player.factory, command.name)
      return result.ok ? succeed() : fail(result.reason)
    }
    case 'factory.template.apply': {
      return factoryActions.applyTemplateAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.template.delete': {
      return factoryActions.deleteTemplateAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.bindTech': {
      return factoryActions.bindTechAccount(player.factory, command.instanceId, command.slotIndex, command.techId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.toggle': {
      return factoryActions.toggleBuildingAccount(player.factory, command.instanceId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.toggleCoal': {
      return factoryActions.toggleCoalAccount(player.factory, command.instanceId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.power.machine': {
      return factoryActions.setPowerMachineAccount(player.factory, command.instanceId, command.slotIndex, command.machine)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.power.fuel': {
      return factoryActions.setPowerFuelAccount(player.factory, command.instanceId, command.fuel)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.power.priority': {
      return factoryActions.setPowerPriorityAccount(player.factory, command.order)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.building.batch': {
      return factoryActions.batchBuildingAccount(player.factory, command.buildingType, command.action)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.market.place': {
      if (world.globalMarket) {
        const result = globalMarket.placeGlobalOrder(
          world,
          player,
          command.side,
          command.material,
          command.price,
          command.amount,
          Math.floor(now / 1000),
          command.expiresIn
        )
        return result.ok ? succeed() : fail(result.reason)
      }
      const order = factoryActions.placeMarketOrderAccount(
        player.factory,
        command.side,
        command.material,
        command.price,
        command.amount,
        command.expiresIn
      )
      return order.ok ? succeed() : fail(order.reason ?? 'errors.requirementsNotMet')
    }
    case 'factory.market.direct': {
      if (world.globalMarket) {
        const result = globalMarket.guildTradeGlobal(
          world,
          player,
          command.side,
          command.material,
          command.amount,
          Math.floor(now / 1000)
        )
        return result.ok ? succeed() : fail(result.reason)
      }
      const result = factoryActions.guildTradeAccount(player.factory, command.side, command.material, command.amount)
      return result.ok ? succeed() : fail(result.reason)
    }
    case 'factory.market.cancel': {
      if (world.globalMarket) {
        return globalMarket.cancelGlobalOrder(world, player, command.orderId)
          ? succeed()
          : fail('errors.requirementsNotMet')
      }
      return factoryActions.cancelMarketOrderAccount(player.factory, command.orderId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.market.cancelAll': {
      if (world.globalMarket) {
        globalMarket.cancelAllGlobalOrders(world, player)
      } else {
        factoryActions.cancelAllMarketOrdersAccount(player.factory)
      }
      return succeed()
    }
    case 'factory.campaign.claim': {
      return factoryActions.claimQuestRewardAccount(player.factory, command.questId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.faction.buyBlueprint': {
      const result = factoryActions.buyBlueprintAccount(player.factory)
      return result.ok ? succeed({ price: result.price }) : fail(result.reason)
    }
    case 'factory.faction.useBlueprint': {
      return factoryActions.useBlueprintAccount(player.factory, command.techId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.faction.startEvent': {
      const result = factoryActions.startEventAccount(player.factory, command.eventType)
      return result.ok ? succeed() : fail(result.reason)
    }
    case 'factory.faction.claimEvent': {
      return factoryActions.claimEventAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.ship.build': {
      return factoryActions.buildShipBatchAccount(player.factory, command.name, command.count ?? 1)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.ship.dismantle': {
      return factoryActions.dismantleShipAccount(player.factory, command.name, command.count ?? 1)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.colonize': {
      return factoryActions.colonizeAccount(player.factory, command.name, command.ore)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.buildMine': {
      return factoryActions.buildOutpostMineAccount(player.factory, command.id, command.levels ?? 1)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.buildWarehouse': {
      return factoryActions.buildOutpostWarehouseAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.buildSolar': {
      return factoryActions.buildOutpostSolarAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.delete': {
      return factoryActions.deleteOutpostAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.outpost.assignCargo': {
      return factoryActions.assignCargoAccount(player.factory, command.id, command.cargo)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.wave.start': {
      return factoryActions.startWaveAccount(player.factory, command.wave, command.overload)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.wave.auto': {
      return factoryActions.autoWaveAccount(player.factory, command.wave)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.wave.abandon': {
      factoryActions.abandonWaveAccount(player.factory)
      return succeed()
    }
    case 'factory.research.start': {
      return factoryActions.startResearchAccount(player.factory, command.techId)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.research.cancel': {
      return factoryActions.cancelResearchAccount(player.factory, command.instanceId, command.slotIndex)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.research.infinite': {
      return factoryActions.buyInfiniteAccount(player.factory, command.id)
        ? succeed()
        : fail('errors.requirementsNotMet')
    }
    case 'factory.launch': {
      // 星图阵列：持有即跨周目保留全部已发现星系；否则清空
      const carryStarChart = (player.factory.factory.payloads.starChart ?? 0) >= 1
      const result = factoryActions.launchRocketAccount(player.factory, command.selection)
      if (!result.ok) return fail(result.reason)
      if (carryStarChart) {
        player.discoveredSystems ??= {}
      } else {
        player.discoveredSystems = {}
      }
      return succeed()
    }

    default: {
      // 穷尽性检查：新增命令时必须在此登记
      const exhaustive: never = command
      return fail(`unknown command: ${JSON.stringify(exhaustive)}`)
    }
  }
}
