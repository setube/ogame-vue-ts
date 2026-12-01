import { defineStore } from 'pinia'
import type {
  Planet,
  Player,
  FleetMission,
  WebDAVConfig
} from '@/types/game'
import type { ResourcePinId } from '@/types/factory'
import { createFactoryAccount } from '@/logic/factory/account'
import type { Locale } from '@/locales'
import { APP_ID } from '@/config/brand'
import { encryptData, decryptData } from '@/utils/crypto'
import { saveStorage } from '@/services/saveStorage'

export const useGameStore = defineStore('game', {
  state: () => ({
    gameTime: Date.now(),
    isPaused: false,
    gameSpeed: 1,
    /** 昼夜动态主题（实验性） */
    dayNightTheme: false,
    /** 在线自动锈群攻击间隔（分钟） */
    autoWaveIntervalMinutes: 30,
    /** 上次自动锈群攻击时间（毫秒时间戳） */
    lastAutoWaveAt: 0,
    caravans: [] as Array<{ id: string; fromSystemId: string; toSystemId: string; departAt: number; arriveAt: number }>,
    player: {
      id: 'player1',
      name: '',
      planets: [] as Planet[],
      factory: createFactoryAccount(),
      fleetMissions: [] as FleetMission[],
      points: 0,
      isGMEnabled: false, // 鏄庣‘璁剧疆 GM 妯″紡榛樿涓?false
    } as Player,
    currentPlanetId: '',
    isDark: '',
    locale: 'zh-CN' as Locale,
    /** 顶部资源栏置顶顺序（按数组顺序展示） */
    resourceBarPinned: ['ironPlate', 'copperPlate', 'steel', 'circuit'] as ResourcePinId[],
    /** 成就面板已查看数量，用于右下角未读徽标 */
    achievementSeen: 0,
    notificationSettings: {
      browser: false,
      inApp: true,
      suppressInFocus: false,
      types: {
        construction: true,
        research: true,
        unlock: true
      }
    },
    webdavConfig: null as WebDAVConfig | null
  }),
  actions: {
    async requestBrowserPermission(): Promise<boolean> {
      if (!('Notification' in window)) return false

      if (Notification.permission === 'granted') return true

      const permission = await Notification.requestPermission()
      return permission === 'granted'
    }
  },
  getters: {
    currentPlanet(): Planet | undefined {
      return this.player.planets.find(p => p.id === this.currentPlanetId)
    }
  },
  persist: {
    key: APP_ID,
    storage: saveStorage,
    serializer: {
      serialize: state => encryptData(state),
      deserialize: value => decryptData(value)
    }
  }
})
