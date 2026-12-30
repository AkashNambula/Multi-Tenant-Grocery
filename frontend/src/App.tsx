import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { Toast } from './components/common/ui'
import { AppRoutes } from './routes'
import { LanguageProvider } from './components/common/Language'
import { createTenantSite, TenantSiteContext } from './context/TenantSite'
import { useSelector } from 'react-redux'
import type { RootState } from './store'
import { refreshWorkspace, workspaceScope, workspaceUpdates } from './services/workspace'
import { resolveTenant } from './services/tenantResolver'
import { storeThemeStyle } from './constants/storeThemes'

export default function App() {
  const { pathname } = useLocation()
  const tenants = useSelector((state: RootState) => state.db.tenants)
  const key = useSelector((state: RootState) => state.key)
  const ready = useSelector((state: RootState) => state.ready)
  const error = useSelector((state: RootState) => state.error)
  const requested = workspaceScope(pathname).key
  useEffect(() => { void refreshWorkspace() }, [requested])
  useEffect(() => {
    const update = () => { void refreshWorkspace() }
    window.addEventListener('focus', update)
    workspaceUpdates?.addEventListener('message', update)
    return () => { window.removeEventListener('focus', update); workspaceUpdates?.removeEventListener('message', update) }
  }, [])
  const site = createTenantSite(resolveTenant(window.location.hostname, pathname, tenants), window.location.origin)
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  if (key === requested && error) return <main className="shell">
    <p role="alert">{error}</p><button className="btn primary" onClick={() => void refreshWorkspace()}>Retry</button>
  </main>
  if (key !== requested || !ready) return <div className="loading shell" role="status">Loading grocery workspace...</div>
  const content = <><AppRoutes key={site.application + ':' + (site.tenantId ?? '')}/><Toast/></>
  return <TenantSiteContext.Provider value={site}>
    <LanguageProvider enabled={site.application !== 'super-admin'}>
      {site.tenant && (site.application === 'storefront' || site.application === 'shop-admin')
        ? <div className="tenant-theme" style={storeThemeStyle(site.tenant.theme)}>{content}</div>
        : content}
    </LanguageProvider>
  </TenantSiteContext.Provider>
}
