// 默认且当前唯一维护的语言
import zhCN from './zh-CN'

export type Locale = 'zh-CN'

export type TranslationSchema = typeof zhCN

type LocaleModule = { default: TranslationSchema }
const localeLoaders: Record<Locale, () => Promise<LocaleModule>> = {
  'zh-CN': () => Promise.resolve({ default: zhCN })
}

const loadedLocales: Partial<Record<Locale, TranslationSchema>> = {
  'zh-CN': zhCN
}

export const loadLocale = async (locale: Locale): Promise<TranslationSchema> => {
  if (loadedLocales[locale]) return loadedLocales[locale]!
  const loader = localeLoaders[locale]
  if (!loader) return zhCN
  try {
    const module = await loader()
    loadedLocales[locale] = module.default
    return module.default
  } catch {
    return zhCN
  }
}

export const getLocale = (locale: Locale): TranslationSchema => loadedLocales[locale] || zhCN

export const isLocaleLoaded = (locale: Locale): boolean => locale in loadedLocales

export const localeNames: Record<Locale, string> = {
  'zh-CN': '简体中文'
}

export const detectBrowserLocale = (): Locale => 'zh-CN'
