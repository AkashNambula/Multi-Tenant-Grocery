import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { z } from 'zod'
import { ArrowLeft, CircleCheck, KeyRound, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { LanguageSwitch, useTranslation } from '../../components/common/Language'
import { StoreBrand } from '../../components/common/StoreBrand'
import { DataForm } from '../../components/forms/Fields'
import { useTenantSite } from '../../context/TenantSite'
import { useDb, useSession, useTenant } from '../../hooks/useApp'
import type { Scope } from '../../services/apiClient'
import { requestOtp, resetPassword, verifyOtp } from '../../services/groceryApi'
import { joinRoute } from '../../services/tenantUrls'
import { customerEmail, password } from '../../validations/forms'
import { EmailCodeForm } from './EmailCodeForm'

const emailSchema = z.object({ email: customerEmail })
const passwordSchema = z.object({ password, confirm: password })
  .refine(values => values.password === values.confirm, { path: ['confirm'], message: 'Passwords must match.' })

const steps = ['Email', 'Verification code', 'New password']
const descriptions = [
  'Enter the email address associated with your account.',
  'If this email is registered, check your inbox and spam folder for a code.',
  'Choose a password with at least 8 characters.',
]

function EmailAuth({ scope, loginTo, backTo, brand }: {
  scope: Scope; loginTo: string; backTo?: string; brand: ReactNode
}) {
  const t = useTranslation()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [retryAt, setRetryAt] = useState<number>()
  const [token, setToken] = useState('')
  const [done, setDone] = useState(false)
  const stage = token ? 2 : retryAt !== undefined ? 1 : 0
  const title = done ? 'Password reset' : ['Forgot password?', 'Check your email', 'Set a new password'][stage]
  const description = done ? 'Your password was updated and existing sessions were signed out.' : descriptions[stage]
  const Icon = done ? CircleCheck : [Mail, KeyRound, LockKeyhole][stage]
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [title])

  function restart() {
    setToken('')
    setRetryAt(undefined)
  }

  const exitTo = done ? loginTo : backTo ?? loginTo
  const exitLabel = !done && backTo ? 'My profile' : 'Back to sign in'

  return <div className="recovery-shell">
    <div className="recovery-toolbar">
      {!done && stage > 0
        ? <button type="button" className="btn secondary" onClick={restart}><ArrowLeft size={17} aria-hidden="true"/>{t('Back to email')}</button>
        : <Link className="btn secondary" to={exitTo} state={state}><ArrowLeft size={17} aria-hidden="true"/>{t('Back')}</Link>}
      {scope.role !== 'super-admin' && <LanguageSwitch/>}
    </div>
    <section className="recovery-card" aria-labelledby={headingId}>
      <div className="recovery-photo" aria-hidden="true">
        <img src={import.meta.env.BASE_URL + 'customer-registration.webp'} alt="" width={900} height={1125}/>
      </div>
      <div className="recovery-content">
        <div className="wordmark recovery-brand">{brand}</div>
        {!done && <ol className="recovery-steps" aria-label={t('Password recovery steps')}>
          {steps.map((step, index) => <li key={step} aria-current={stage === index ? 'step' : undefined}
            data-complete={stage > index}>{t(step)}</li>)}
        </ol>}
        <header className="recovery-heading" data-complete={done}>
          <span className="recovery-icon"><Icon size={23} aria-hidden="true"/></span>
          <h1 id={headingId} ref={heading} tabIndex={-1}>{t(title)}</h1>
          <p role={done ? 'status' : undefined}>{t(description)}</p>
        </header>
        {done ? <Link className="btn primary full-width" to={loginTo} state={state}>{t(exitLabel)}</Link>
        : token ? <DataForm key="password" schema={passwordSchema} initial={{ password: '', confirm: '' }} fields={[
          { name: 'password', label: 'New password', type: 'password', autoComplete: 'new-password' },
          { name: 'confirm', label: 'Confirm new password', type: 'password', autoComplete: 'new-password' },
        ]} label={t('Reset password')} submit={async values => {
          const result = await resetPassword(scope, email, token, values.password, values.confirm)
          if (result.error) return result.error
          setDone(true)
          setToken('')
        }}/>
        : retryAt !== undefined ? <EmailCodeForm email={email} retryAt={retryAt}
          resend={() => requestOtp(scope, email)}
          verify={async code => {
            const result = await verifyOtp(scope, email, code)
            if (result.error) return result.error
            if (result.data) setToken(result.data.token)
          }}/>
        : <DataForm key="email" schema={emailSchema} initial={{ email }} fields={[
          { name: 'email', label: 'Registered email address', type: 'email', autoComplete: 'email' },
        ]} label={t('Send code')} submit={async ({ email }) => {
          const result = await requestOtp(scope, email)
          if (result.retryAfter === undefined) return result.error
          setEmail(email)
          setRetryAt(Date.now() + result.retryAfter * 1000)
        }}/>}
        {!done && <footer className="recovery-footer">
          <Link className="text-link" to={exitTo} state={state}>{t(exitLabel)}</Link>
        </footer>}
      </div>
    </section>
  </div>
}

export function CustomerPasswordReset() {
  const tenant = useTenant()
  const { customerBase } = useTenantSite()
  const session = useSession('customer:' + tenant.id)
  return <EmailAuth scope={{ role: 'customer', slug: tenant.slug }}
    loginTo={joinRoute(customerBase, 'login')} backTo={session ? joinRoute(customerBase, 'profile') : undefined}
    brand={<StoreBrand tenant={tenant}/>}/>
}

export function AdminEmailAuth({ shop = false }: { shop?: boolean }) {
  const { shopBase, superBase, tenant } = useTenantSite()
  const { superSettings } = useDb()
  const brand = shop && tenant ? <StoreBrand tenant={tenant}/>
    : <><span className="mark"><ShieldCheck size={20} aria-hidden="true"/></span>{superSettings.name}</>
  return <main className={'auth-screen admin-auth-screen' + (shop ? '' : ' platform-auth')}>
    <EmailAuth scope={shop ? { role: 'shop-admin', slug: tenant?.slug } : { role: 'super-admin' }}
      loginTo={joinRoute(shop ? shopBase : superBase, 'login')} brand={brand}/>
  </main>
}
