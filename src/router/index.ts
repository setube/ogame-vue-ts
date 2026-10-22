import { createRouter, createWebHashHistory } from 'vue-router'
import { useGameStore } from '@/stores/gameStore'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
    { path: '/overview', name: 'overview', component: () => import('@/views/OverviewView.vue') },
    { path: '/base', name: 'base', component: () => import('@/views/BaseView.vue') },
    { path: '/buildings', redirect: { path: '/base', query: { tab: 'factory' } } },
    { path: '/research', redirect: { path: '/base', query: { tab: 'tech' } } },
    { path: '/shipyard', redirect: { path: '/base', query: { tab: 'outpost' } } },
    { path: '/defense', redirect: { path: '/base', query: { tab: 'combat' } } },
    { path: '/tech', redirect: { path: '/base', query: { tab: 'tech' } } },
    { path: '/combat', redirect: { path: '/base', query: { tab: 'combat' } } },
    { path: '/outpost', redirect: { path: '/base', query: { tab: 'outpost' } } },
    { path: '/market', redirect: { path: '/base', query: { tab: 'market' } } },
    { path: '/launch', redirect: { path: '/base', query: { tab: 'launch' } } },
    { path: '/galaxy', name: 'galaxy', component: () => import('@/views/GalaxyView.vue') },
    { path: '/starmap', redirect: '/galaxy' },
    { path: '/messages', name: 'messages', component: () => import('@/views/MessagesView.vue') },
    // 旧系统地址：全部收敛回工厂主线
    { path: '/fleet', redirect: '/base' },
    { path: '/officers', redirect: '/base' },
    { path: '/battle-simulator', redirect: { path: '/base', query: { tab: 'combat' } } },
    { path: '/campaign', redirect: '/base' },
    // 玩家、排行、成就已并入总览页：保留旧地址跳转，避免书签失效
    { path: '/players', redirect: { path: '/overview', query: { chat: '1' } } },
    { path: '/achievements', redirect: '/overview' },
    { path: '/ranking', redirect: '/overview' },
    { path: '/settings', name: 'settings', component: () => import('@/views/SettingsView.vue') },
    { path: '/gm', redirect: '/overview' },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') }
  ]
})

// 路由守卫：首页是「模式选择」页，始终可访问；其它页面需要先同意隐私协议
router.beforeEach((to, _from, next) => {
  // 首页：单机 / 联机入口，永远放行
  if (to.path === '/') {
    next()
    return
  }

  const gameStore = useGameStore()

  // 其余页面：未同意隐私协议则回到首页
  if (!gameStore.player.privacyAgreed) {
    next('/')
    return
  }

  next()
})

export default router
