import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { z } from 'zod'
import { StoreBrand } from '../../components/common/StoreBrand'
import { DataForm } from '../../components/forms/Fields'
import { toast, useDb, useSession } from '../../hooks/useApp'
import { adminSignIn, shopAdminTenant, superUsername } from '../../services/mockApi'
import { setSession, store } from '../../store'
import type { Tenant } from '../../types/domain'
import { required } from '../../validations/forms'
import { LanguageSwitch, useTranslation } from '../../components/common/Language'

const schema = z.object({ username: required, password: z.string().min(1, 'This field is required.') })

export function ShopAdminLogin() {
  const t = useTranslation()
  const { storeSlug } = useParams()
  const db = useDb()
  const tenant = db.tenants.find(item => item.slug === storeSlug)
  if (tenant) return <AdminLogin key={tenant.id} tenant={tenant}/>
  return <main className="auth-screen"><section className="panel auth-panel">
    <h1>{t('Store unavailable')}</h1>
    <Link className="text-link" to="/shop-admin/login">{t('Choose a store')}</Link>
  </section></main>
}

export function ShopAdminDirectory() {
  const t = useTranslation()
  const db = useDb()
  const session = useSession('shop-admin')
  const assigned = db.tenants.find(item => item.id === session?.tenantId)
  if (assigned) return <Navigate to={'/store/' + assigned.slug + '/admin/login'} replace/>
  return <main className="auth-screen"><section className="panel auth-panel">
    <h1>{t('Choose your store')}</h1>
    <ul className="auth-store-list">{db.tenants.filter(tenant => tenant.active && tenant.adminEnabled !== false).map(tenant =>
      <li key={tenant.id}><Link className="wordmark" to={'/store/' + tenant.slug + '/admin/login'}><StoreBrand tenant={tenant}/></Link></li>
    )}</ul>
  </section></main>
}

export function AdminLogin({ tenant }: { tenant?: Tenant }) {
  const t = useTranslation()
  const db = useDb()
  const role = tenant ? 'shop-admin' : 'super-admin'
  const session = useSession(role)
  const navigate = useNavigate()
  const home = tenant ? '/shop-admin' : '/super-admin/dashboard'
  const signedIn = tenant ? shopAdminTenant(db, session)?.id === tenant.id : session?.role === role && session.id === superUsername
  if (signedIn) return <Navigate to={home} replace/>
  return <main className={'auth-screen' + (tenant ? '' : ' platform-auth')}><section className="panel auth-panel">
    <div className="between">
      {tenant ? <><Link to={'/store/' + tenant.slug} className="wordmark"><StoreBrand tenant={tenant}/></Link><LanguageSwitch/></>
        : <div className="wordmark"><span className="mark"><ShieldCheck size={20}/></span>{db.superSettings.name}</div>}
    </div>
    <h1>{tenant ? t('Shop Admin sign in') : 'Super Admin sign in'}</h1>
    <p className="muted">{tenant ? t('Sign in to manage your store.') : 'Sign in to manage stores and Shop Admin access.'}</p>
    <DataForm schema={schema} initial={{ username: '', password: '' }} fields={[
      { name: 'username', label: 'Username', autoComplete: 'username', wide: true },
      { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password', wide: true },
    ]} label={t('Sign in')} submit={async ({ username, password }) => {
      const next = await adminSignIn(db, username, password, tenant?.id)
      if (!next) return 'Username or password is incorrect, or access is disabled.'
      store.dispatch(setSession({ key: role, session: next }))
      toast('Signed in')
      navigate(home, { replace: true })
    }}/>
  </section></main>
}
