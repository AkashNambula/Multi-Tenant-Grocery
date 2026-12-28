import { useId, useRef, useState } from 'react'
import { LogOut, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from '../common/Language'

export function CustomerMenu({ base }: { base: string }) {
  const t = useTranslation()
  const navigate = useNavigate()
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return <div className="customer-menu" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) { close(); trigger.current?.focus() }
  }}>
    <button ref={trigger} type="button" className="header-action" aria-label={t('Account')} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <UserRound size={20} aria-hidden="true"/><span>{t('Account')}</span>
    </button>
    <nav id={id} className="customer-menu-links" aria-label={t('My account')} hidden={!open}>
      <Link to={base + '/profile'} onClick={close}>{t('My profile')}</Link>
      <Link to={base + '/my-orders'} onClick={close}>{t('Orders')}</Link>
      <Link to={base + '/profile?change-password=1'} onClick={close}>{t('Change password')}</Link>
      <Link to={base + '/forgot-password'} onClick={close}>{t('Forgot password?')}</Link>
      <button type="button" onClick={() => { close(); navigate(base + '/logout', { replace: true }) }}><LogOut size={16} aria-hidden="true"/>{t('Logout')}</button>
    </nav>
  </div>
}
