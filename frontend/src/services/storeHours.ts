import type { Tenant } from '../types/domain'

const indiaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function businessHours(value: string) {
  const times = value.trim().split(/\s*[-\u2013\u2014]\s*/)
  if (times.length !== 2) return
  const minutes = times.map(time => {
    const match = /^(\d{1,2}):([0-5]\d)\s*(AM|PM)?$/i.exec(time)
    if (!match) return NaN
    const hour = Number(match[1])
    const period = match[3]?.toUpperCase()
    if (period ? hour < 1 || hour > 12 : hour > 23) return NaN
    return (period ? hour % 12 + (period === 'PM' ? 12 : 0) : hour) * 60 + Number(match[2])
  })
  const [opens, closes] = minutes
  if (minutes.every(Number.isFinite) && opens !== closes) return { opens, closes }
}

export function takingOrders(tenant: Tenant, now = new Date()) {
  if (!tenant.active) return false
  const mode = tenant.availability ?? (tenant.available ? 'automatic' : 'closed')
  if (mode !== 'automatic') return mode === 'open'
  const hours = businessHours(tenant.hours)
  if (!hours) return tenant.available
  const [hour, minute] = indiaClock.format(now).split(':').map(Number)
  const time = hour * 60 + minute
  const { opens, closes } = hours
  return opens < closes ? time >= opens && time < closes : time >= opens || time < closes
}
