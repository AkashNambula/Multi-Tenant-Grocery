import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useSelector } from 'react-redux'
import { CircleAlert, CircleCheck, Info, PackageOpen, X } from 'lucide-react'
import { notify, store, type RootState } from '../../store'
import { useTranslation } from './Language'
import { useTenantSite } from '../../context/TenantSite'

export function PageHead({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  const t = useTranslation()
  return <div className="page-head"><div><h1>{t(title)}</h1>{detail && <p>{t(detail)}</p>}</div>{children}</div>
}
export function Empty({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  const t = useTranslation()
  return <div className="empty"><PackageOpen size={32}/><h2>{t(title)}</h2>{detail && <p>{t(detail)}</p>}{children}</div>
}
export function Problem({ children }: { children?: ReactNode }) {
  const t = useTranslation()
  return children ? <p className="problem" role="alert">{typeof children === 'string' ? t(children) : children}</p> : null
}
export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' }) {
  const t = useTranslation()
  return <span className={'badge badge-' + tone}>{typeof children === 'string' ? t(children) : children}</span>
}
export function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const t = useTranslation()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby={heading} onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="dialog-inner"><div className="page-head"><h2 id={heading}>{t(title)}</h2><button type="button" className="icon-btn" aria-label={t('Close dialog')} onClick={close}><X size={18}/></button></div>{children}</div>
  </dialog>
}
export function Toast() {
  const notice = useSelector((state: RootState) => state.notice)
  const customer = useTenantSite().application === 'storefront'
  const t = useTranslation()
  useEffect(() => {
    if (!notice.message) return
    const timer = window.setTimeout(() => store.dispatch(notify('')), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])
  if (!notice.message) return null
  const Icon = notice.tone === 'error' ? CircleAlert : customer && notice.tone === 'default' ? Info : CircleCheck
  return <div role="status" className={'toast' + (customer ? ' toast-customer' : '')} data-tone={notice.tone}>
    <Icon size={19} aria-hidden="true"/>{t(notice.message)}<button className="icon-btn" aria-label={t('Dismiss notification')} onClick={() => store.dispatch(notify(''))}><X size={15}/></button>
  </div>
}
export function Pager({ page, count, size, setPage }: { page: number; count: number; size: number; setPage: (page: number) => void }) {
  const pages = Math.ceil(count / size)
  const t = useTranslation()
  if (pages <= 1) return null
  return <nav aria-label={t('Pagination')} className="pagination"><button className="btn secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('Previous')}</button><span>{t('Page {page} of {pages}', { page, pages })}</span><button className="btn secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('Next')}</button></nav>
}
