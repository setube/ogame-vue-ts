/// <reference types="vite/client" />

/** 构建时注入的版本号 */
declare const __APP_VERSION__: string
/** 构建时注入的构建时间 */
declare const __BUILD_TIME__: string

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
