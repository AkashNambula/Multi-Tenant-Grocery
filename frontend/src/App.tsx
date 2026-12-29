import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { Toast } from './components/common/ui'
import { AppRoutes } from './routes'
import { LanguageProvider } from './components/common/Language'
import { createTenantSite, TenantSiteContext } from './context/TenantSite'
import { useDb } from './hooks/useApp'
import { resolveTenant } from './services/tenantResolver'
import { storeThemeStyle } from './constants/storeThemes'

export default function App() {
  const { pathname } = useLocation()
  const { tenants } = useDb()
  const site = createTenantSite(resolveTenant(window.location.hostname, pathname, tenants), window.location.origin)
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const content = <><AppRoutes key={site.application + ':' + (site.tenantId ?? '')}/><Toast/></>
  return <TenantSiteContext.Provider value={site}>
    <LanguageProvider enabled={site.application !== 'super-admin'}>
      {site.tenant && (site.application === 'storefront' || site.application === 'shop-admin')
        ? <div className="tenant-theme" style={storeThemeStyle(site.tenant.theme)}>{content}</div>
        : content}
    </LanguageProvider>
  </TenantSiteContext.Provider>
}
