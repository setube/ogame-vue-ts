import { ref } from 'vue'

/** 右下角浮窗共享状态：同一时间只打开一个工具面板 */
const activeId = ref<string | null>(null)

export const useFloatingPanel = () => ({
  activeId,
  toggle(id: string) {
    activeId.value = activeId.value === id ? null : id
  },
  close(id: string) {
    if (activeId.value === id) activeId.value = null
  }
})
