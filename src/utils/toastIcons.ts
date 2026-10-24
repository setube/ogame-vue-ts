import { defineComponent, h, type Component } from 'vue'
import FactoryIcon from '@/components/factory/FactoryIcon.vue'

/** 为 sonner toast 生成一个带材料图标的临时组件 */
export function materialToastIcon(id: string) {
  return defineComponent({
    name: 'MaterialToastIcon',
    setup() {
      return () => h(FactoryIcon, { id, size: 'lg' })
    }
  })
}

/** 为 sonner toast 生成一个普通图标组件 */
export function componentToastIcon(component: Component) {
  return defineComponent({
    name: 'ComponentToastIcon',
    setup() {
      return () => h(component, { class: 'h-5 w-5 text-primary' })
    }
  })
}

