import type { CSSProperties } from 'react'

export const storeThemes = {
  espresso: { name: 'Espresso & Linen', ink: '#3d2b20', accent: '#604638', background: '#f7efe3', tint: '#ebdbc4', soft: '#eae6e1', surface: '#fffcf6' },
  forest: { name: 'Forest & Oat', ink: '#19382e', accent: '#2e5b46', background: '#f4f5ed', tint: '#dce7d4', soft: '#e5ece1', surface: '#fffdf8' },
  navy: { name: 'Navy & Pearl', ink: '#202f45', accent: '#344e74', background: '#f2f4f8', tint: '#dae4f1', soft: '#e3eaf4', surface: '#ffffff' },
  terracotta: { name: 'Terracotta & Sand', ink: '#4b2c25', accent: '#914a38', background: '#faf0e7', tint: '#f0d7c6', soft: '#f2e3dc', surface: '#fffcf8' },
  olive: { name: 'Olive & Ivory', ink: '#323922', accent: '#515d32', background: '#f6f5eb', tint: '#e6e8cf', soft: '#e9ebdb', surface: '#fffef9' },
  slate: { name: 'Slate & Porcelain', ink: '#263640', accent: '#405d6c', background: '#eff4f5', tint: '#d7e5e7', soft: '#e3ebee', surface: '#fbfefe' },
  plum: { name: 'Plum & Cashmere', ink: '#3b2b43', accent: '#654a72', background: '#f6f0f7', tint: '#e8dced', soft: '#ede4ef', surface: '#fffcff' },
  teal: { name: 'Teal & Seashell', ink: '#183936', accent: '#246359', background: '#edf6f3', tint: '#d0e9e1', soft: '#dcede7', surface: '#fbfefa' },
  cocoa: { name: 'Cocoa & Blush', ink: '#432d2c', accent: '#76504e', background: '#f9f0ee', tint: '#efdcd9', soft: '#eee1de', surface: '#fffaf9' },
  charcoal: { name: 'Charcoal & Stone', ink: '#2e3034', accent: '#555b62', background: '#f2f1ef', tint: '#e2dfda', soft: '#e8e6e3', surface: '#fdfcfb' },
  indigo: { name: 'Indigo & Mist', ink: '#2d304d', accent: '#494d83', background: '#f0f1f8', tint: '#dddff2', soft: '#e5e6f1', surface: '#fcfcff' },
  bronze: { name: 'Bronze & Parchment', ink: '#43341f', accent: '#79572e', background: '#f8f3e8', tint: '#ede1c8', soft: '#efe8da', surface: '#fffdf7' },
} as const

export type StoreThemeId = keyof typeof storeThemes
export const defaultStoreTheme: StoreThemeId = 'espresso'

export function isStoreTheme(value: string): value is StoreThemeId {
  return Object.hasOwn(storeThemes, value)
}

export function storeThemeId(value?: string): StoreThemeId {
  return value && isStoreTheme(value) ? value : defaultStoreTheme
}

export function storeThemeStyle(value?: StoreThemeId): CSSProperties {
  const { ink, accent, background, tint, soft, surface } = storeThemes[storeThemeId(value)]
  return {
    '--espresso': ink, '--sand': background, '--sand-deep': tint, '--white': surface,
    '--accent': accent, '--accent-dark': ink, '--soft': soft,
    '--accent-hover': 'color-mix(in srgb, var(--accent) 60%, var(--espresso))',
    '--secondary-bg': soft, '--secondary-hover': tint,
    '--control-line': 'color-mix(in srgb, var(--espresso) 24%, var(--white))',
    '--line': 'color-mix(in srgb, var(--accent) 16%, var(--white))',
    '--focus-ring': accent, '--field-text': ink, '--select-arrow': accent,
    '--muted': 'color-mix(in srgb, var(--espresso) 76%, var(--white))',
    '--logo-surface': soft, '--icon-surface': soft,
    '--dialog-shade': 'color-mix(in srgb, var(--espresso) 72%, transparent)',
    '--dialog-shadow': 'color-mix(in srgb, var(--espresso) 25%, transparent)',
  } as CSSProperties
}
