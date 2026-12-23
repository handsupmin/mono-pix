import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '@/locales/en/translation.json'
import ko from '@/locales/ko/translation.json'
import ja from '@/locales/ja/translation.json'
import zh from '@/locales/zh/translation.json'
import zhTW from '@/locales/zh-TW/translation.json'
import es from '@/locales/es/translation.json'
import { LANGUAGES, useSettingsStore, type Language } from '@/stores/settings.store'

/** A browser language tag (`zh-HK`, `ko-KR`, `zh-Hant-TW`…) as one of ours, if we have it. */
export function matchLanguage(tag: string): Language | null {
  const lower = tag.toLowerCase()
  if (lower.startsWith('zh')) {
    // Taiwan, Hong Kong and Macau write Traditional Chinese.
    return /hant|-tw|-hk|-mo/.test(lower) ? 'zh-TW' : 'zh'
  }
  const base = lower.split('-')[0]
  return (LANGUAGES as readonly string[]).includes(base) ? (base as Language) : null
}

/**
 * The language to open in: the one the visitor picked; else the one the page is written in
 * (the Chinese landing pages); else the first browser language we have; else English.
 */
function initialLanguage(): Language {
  const { language, languagePicked } = useSettingsStore.getState()
  // Settings saved before `languagePicked` existed: anything but the old default was picked.
  if (languagePicked || language !== 'en') return language
  const page = document.documentElement.lang
  if (page && page !== 'en') {
    const fromPage = matchLanguage(page)
    if (fromPage) return fromPage
  }
  for (const tag of navigator.languages ?? [navigator.language]) {
    const match = matchLanguage(tag)
    if (match) return match
  }
  return 'en'
}

const lng = initialLanguage()
useSettingsStore.setState({ language: lng })

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ko: { translation: ko },
    ja: { translation: ja },
    zh: { translation: zh },
    'zh-TW': { translation: zhTW },
    es: { translation: es },
  },
  lng,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

const htmlLang = (language: string) =>
  language === 'zh' ? 'zh-Hans' : language === 'zh-TW' ? 'zh-Hant' : language
document.documentElement.lang = htmlLang(lng)
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = htmlLang(language)
})

export default i18n
