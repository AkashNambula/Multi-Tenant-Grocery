import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LockKeyhole } from 'lucide-react'
import { z } from 'zod'
import { PageHead, Problem } from '../../components/common/ui'
import { StoreBrand } from '../../components/common/StoreBrand'
import { DataForm } from '../../components/forms/Fields'
import { useTenantSite } from '../../context/TenantSite'
import { api, restoreCredentials } from '../../services/apiClient'
import { joinRoute } from '../../services/tenantUrls'
import { errorMessage, refreshWorkspace } from '../../services/workspace'
import { password } from '../../validations/forms'

const schema = z.object({ password, confirm: password }).refine(values => values.password === values.confirm,
  { path: ['confirm'], message: 'Passwords must match.' })

export function SetupPassword() {
  const { tenant, shopBase } = useTenantSite()
  const { hash } = useLocation()
  const [done, setDone] = useState(false)
  const token = hash.slice(1)
  const login = joinRoute(shopBase, 'login')
  if (!tenant) return null
  return <main className="auth-screen admin-auth-screen"><section className="panel auth-panel">
    <div className="wordmark"><StoreBrand tenant={tenant}/></div>
    <PageHead title={done ? 'Password set' : 'Set your Shop Admin password'}/>
    {done ? <p className="success-text" role="status">Your password is ready. Sign in with your Shop Admin username.</p>
      : !/^[A-Za-z0-9_-]{43}$/.test(token) ? <Problem>Open the setup link from your onboarding email or ask your Super Admin for a new one.</Problem>
      : <DataForm schema={schema} label="Set password" initial={{ password: '', confirm: '' }}
        fields={[{ name: 'password', label: 'New password', type: 'password', autoComplete: 'new-password', wide: true },
          { name: 'confirm', label: 'Confirm new password', type: 'password', autoComplete: 'new-password', wide: true }]}
        submit={async values => {
          try {
            await api('/auth/' + tenant.slug + '/setup-password', { method: 'POST', body: { ...values, token }, credentials: 'omit' })
            window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
            await restoreCredentials({ role: 'shop-admin', slug: tenant.slug }, true).catch(() => {})
            await refreshWorkspace()
            setDone(true)
          } catch (failure) { return errorMessage(failure) }
        }}/>}
    <Link className="text-link" to={login}><LockKeyhole size={15} aria-hidden="true"/>{done ? 'Sign in to Shop Admin' : 'Back to Shop Admin sign in'}</Link>
  </section></main>
}
