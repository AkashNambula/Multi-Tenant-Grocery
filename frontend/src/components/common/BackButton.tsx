import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from './Language'

export function BackButton({ to, history = false, state }: { to: string; history?: boolean; state?: unknown }) {
  const t = useTranslation()
  const navigate = useNavigate()
  const content = <><ArrowLeft size={16} aria-hidden="true"/>{t('Back')}</>
  if (history) return <button type="button" className="btn secondary breadcrumb" onClick={() => {
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate(to, { replace: true, state })
  }}>{content}</button>
  return <Link className="btn secondary breadcrumb" to={to} state={state}>{content}</Link>
}
