import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { translations } from '../../constants/telugu'
import type { Category, Product } from '../../types/domain'

type Language = 'en' | 'te'
const storageKey = 'dailybasket.language'
const Locale = createContext<{ language: Language; setLanguage: (language: Language) => void }>({ language: 'en', setLanguage: () => {} })

export function LanguageProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [preferred, setPreferred] = useState<Language>(() => {
    try { return localStorage.getItem(storageKey) === 'te' ? 'te' : 'en' } catch { return 'en' }
  })
  const language = enabled ? preferred : 'en'
  useEffect(() => { document.documentElement.lang = language }, [language])
  return <Locale.Provider value={{ language, setLanguage(value) {
    setPreferred(value)
    try { localStorage.setItem(storageKey, value) } catch { /* Keep the current preference in memory. */ }
  } }}>{children}</Locale.Provider>
}

export function useTranslation() {
  const { language } = useContext(Locale)
  return (text: string, values: Record<string, string | number> = {}) => {
    if (language === 'en' && !Object.keys(values).length) return text
    const message = language === 'te' ? translateTelugu(text) : text
    return message.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder))
  }
}

const storedMessages = [
  [/^Minimum custom weight is (\d+) g\.$/, 'Minimum custom weight is {grams} g.', 'grams'],
  [/^Maximum custom weight is (\d+) g\.$/, 'Maximum custom weight is {grams} g.', 'grams'],
  [/^Only (\d+) g in stock\.$/, 'Only {grams} g in stock.', 'grams'],
  [/^Minimum quantity is (\d+)\.$/, 'Minimum quantity is {count}.', 'count'],
  [/^Maximum quantity is (\d+)\.$/, 'Maximum quantity is {count}.', 'count'],
  [/^Only (\d+) in stock\.$/, 'Only {count} in stock.', 'count'],
  [/^Order (DB-[A-Z0-9-]+)$/, 'Order {id}', 'id'],
  [/^Cancelled order (DB-[A-Z0-9-]+)$/, 'Cancelled order {id}', 'id'],
] as const

function translateTelugu(text: string) {
  if (Object.hasOwn(translations, text)) return translations[text]
  const pack = /^(\S+) (Kg|Gram|g|Litre|Millilitre|Piece|Packet|Bottle|Box|Dozen)$/.exec(text)
  if (pack) return pack[1] + ' ' + translations[pack[2]]
  for (const [pattern, key, parameter] of storedMessages) {
    const match = pattern.exec(text)
    if (!match) continue
    return translations[key].replace('{' + parameter + '}', match[1])
  }
  return text
}

export function useLanguage() { return useContext(Locale).language }

export function useCatalogText() {
  const language = useLanguage()
  const t = useTranslation()
  const name = (item: { name: string; nameTe?: string }) => (language === 'te' && item.nameTe) || t(item.name)
  const description = (product: Product) => {
    if (language === 'en') return product.description
    if (product.descriptionTe) return product.descriptionTe
    if (product.description === product.name + ' from ' + product.brand + '. A reliable choice for your everyday grocery shop.') {
      return t('{brand} {product}. A reliable choice for your everyday grocery shop.', { brand: t(product.brand), product: name(product) })
    }
    return t(product.description)
  }
  const subcategory = (category: Category | undefined, value: string) => {
    const index = category?.subcategories.indexOf(value) ?? -1
    return (language === 'te' && category?.subcategoriesTe?.[index]) || t(value)
  }
  return { name, description, subcategory }
}

export function LanguageSwitch() {
  const { language, setLanguage } = useContext(Locale)
  return <div className="language-switch" role="group" aria-label={language === 'te' ? 'భాష' : 'Language'}>
    <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
    <button type="button" lang="te" aria-pressed={language === 'te'} onClick={() => setLanguage('te')}>తెలుగు</button>
  </div>
}
