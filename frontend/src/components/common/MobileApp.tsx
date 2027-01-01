import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Search, type LucideIcon } from 'lucide-react'
import { useTranslation } from './Language'

const mobileQuery = '(max-width: 799.98px)'
const mobileSnapshot = () => window.matchMedia(mobileQuery).matches
function watchMobile(change: () => void) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}
export const useMobileLayout = () => useSyncExternalStore(watchMobile, mobileSnapshot, () => false)

export function MobileSearch({ label, value, change, submit }: {
  label: string; value: string; change: (value: string) => void; submit: () => void
}) {
  const t = useTranslation()
  return <form className="mobile-search" role="search" onSubmit={event => {
    event.preventDefault()
    event.currentTarget.querySelector('input')?.blur()
    submit()
  }}>
    <button type="submit" aria-label={t('Search')}><Search size={19} aria-hidden="true"/></button>
    <input type="search" aria-label={label} placeholder={t('Search groceries')} enterKeyHint="search" autoComplete="off"
      value={value} onChange={event => change(event.target.value)}/>
  </form>
}

export function MobilePromotion({ to, title, detail, art }: { to: string; title: string; detail: string; art: ReactNode }) {
  return <Link className="mobile-promotion" to={to}><span><strong>{title}</strong><small>{detail}</small></span>
    <span className="mobile-promotion-art" aria-hidden="true">{art}</span></Link>
}

export type MobileTab = {
  label: string; icon: LucideIcon; active?: boolean; count?: number
} & ({ to: string; activate?: () => void } | { activate: () => void })

export function MobileTabs({ label, tabs }: { label: string; tabs: MobileTab[] }) {
  const t = useTranslation()
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => bar.current?.toggleAttribute('data-keyboard', window.innerHeight - viewport.height > 120 && viewport.scale < 1.05)
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])
  return <nav ref={bar} className="mobile-tabs" aria-label={label} style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
    {tabs.map(({ label, icon: Icon, active, count, ...action }) => {
      const name = count ? label + ', ' + t(count === 1 ? '{count} item' : '{count} items', { count }) : label
      const contents = <><span className="mobile-tab-icon"><Icon size={21} aria-hidden="true"/>
        {!!count && <span className="mobile-tab-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}</span><span>{label}</span></>
      return 'to' in action
        ? <Link key={label} to={action.to} onClick={action.activate} aria-label={name} aria-current={active ? 'page' : undefined}>{contents}</Link>
        : <button key={label} type="button" onClick={action.activate} aria-label={name} aria-haspopup="dialog" data-active={active || undefined}>{contents}</button>
    })}
  </nav>
}

export function MobileHeading({ title, detail }: { title: string; detail?: string }) {
  return <div className="mobile-page-title"><h1>{title}</h1>{detail && <p>{detail}</p>}</div>
}

type DashboardRow = { id: string; title: string; detail: string; to: string }
export function MobileDashboard({ subtitle, status, stats, actions, listTitle, rows, empty }: {
  subtitle: string; status?: ReactNode; stats: { label: string; value: string | number }[]
  actions?: ReactNode; listTitle: string; rows?: DashboardRow[]; empty: string
}) {
  const t = useTranslation()
  return <div className="mobile-dashboard">
    <MobileHeading title={t('Dashboard')} detail={subtitle}/>
    {stats.length > 0 && <dl className="mobile-metrics">{stats.map(({ label, value }) =>
      <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>}
    {actions && <section className="mobile-quick-actions"><h2>{t('Quick actions')}</h2><div>{actions}</div></section>}
    {rows && <section className="mobile-recent"><h2>{listTitle}</h2>
      {rows.length ? <ul>{rows.map(row => <li key={row.id}><Link to={row.to}><span><strong>{row.title}</strong><small>{row.detail}</small></span>
        <ChevronRight size={17} aria-hidden="true"/></Link></li>)}</ul> : <p>{empty}</p>}
    </section>}
    {status && <div className="mobile-dashboard-status">{status}</div>}
  </div>
}
