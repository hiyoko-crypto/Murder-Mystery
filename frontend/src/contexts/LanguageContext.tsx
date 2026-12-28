import { useState, type ReactNode } from 'react'
import { ui, type Lang } from '../i18n'
import { LanguageContext } from './languageCtx'

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    return (localStorage.getItem('lang') as Lang) ?? 'ja'
  })

  const changeLang = (l: Lang) => {
    localStorage.setItem('lang', l)
    setLang(l)
  }

  const t = (key: string): string => ui[key]?.[lang] ?? key
  const tt = (ja: string, en: string): string => (lang === 'ja' ? ja : en)

  return (
    <LanguageContext.Provider value={{ lang, setLang: changeLang, t, tt }}>
      {children}
    </LanguageContext.Provider>
  )
}
