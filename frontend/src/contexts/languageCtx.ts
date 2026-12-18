import { createContext, useContext } from 'react'
import type { Lang } from '../i18n'

interface LanguageContextValue {
  lang: Lang
  setLang: (l: Lang) => void
  /** Look up a key in the shared `ui` table. */
  t: (key: string) => string
  /** Pick between an inline Japanese / English pair. */
  tt: (ja: string, en: string) => string
}

export const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ja',
  setLang: () => {},
  t: (k) => k,
  tt: (ja) => ja,
})

export function useLanguage() {
  return useContext(LanguageContext)
}
