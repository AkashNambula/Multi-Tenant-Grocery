import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from '../../components/common/Language'
import { BackButton } from '../../components/common/BackButton'
import { PageHead, Problem } from '../../components/common/ui'
import { useTenantSite } from '../../context/TenantSite'
import { useSession, useTenant } from '../../hooks/useApp'

export function CustomerPasswordReset() {
  const t = useTranslation()
  const tenant = useTenant()
  const { customerBase: base } = useTenantSite()
  const session = useSession('customer:' + tenant.id)
  const { state } = useLocation()

  return <div className="shell reset-shell"><section className="panel editor-panel">
    <BackButton to={base + (session ? '/profile' : '/login')} state={state}/>
    <PageHead title="Forgot password?"/>
    <Problem>{t('Password reset by email is not available yet.')}</Problem>
    <Link className="text-link" to={base + (session ? '/profile' : '/login')} state={state}>{t(session ? 'My profile' : 'Back to sign in')}</Link>
  </section></div>
}
