export const money = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount)
export const dateLabel = (date: string, locale = 'en-IN') => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(date))
export const makeId = () => crypto.randomUUID()
export const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100
