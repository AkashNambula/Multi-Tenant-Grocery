import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { NavLink, Navigate, Outlet, Link, useLocation } from 'react-router-dom'
import { BarChart3, Boxes, ClipboardList, Image, LayoutDashboard, LogOut, Menu, Package, Palette, PanelLeft, Settings, ShoppingBasket, Store, Tags, Users, X, TicketPercent } from 'lucide-react'
import { toast, useDb, useSession } from '../hooks/useApp'
import { shopAdminTenant, signOut } from '../services/groceryApi'
import { hasShopAccess, shopAdminHome, shopModules } from '../constants/shopAccess'
import { LanguageSwitch, useCatalogText, useTranslation } from '../components/common/Language'
import { StoreBrand } from '../components/common/StoreBrand'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute, tenantHref } from '../services/tenantUrls'
import { BackButton } from '../components/common/BackButton'
import { PageHead } from '../components/common/ui'
import { storeThemeStyle } from '../constants/storeThemes'

const superItems = [
  ['dashboard', 'Dashboard', LayoutDashboard], ['stores', 'Stores', Store], ['shop-admins', 'Shop Admins', Users],
  ['store-requests', 'Store Requests', ClipboardList], ['reports', 'Reports', BarChart3], ['themes', 'Store themes', Palette], ['settings', 'Settings', Settings],
] as const
const shopIcons = {
  dashboard: LayoutDashboard, products: Package, categories: Tags, inventory: Boxes, orders: ClipboardList,
  customers: Users, coupons: TicketPercent, banners: Image, reports: BarChart3, settings: Settings,
} as const

export function AdminLayout({ role }: { role: 'super-admin' | 'shop-admin' }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const site = useTenantSite()
  const { pathname } = useLocation()
  const session = useSession(role)
  const db = useDb()
  const signOutDestination = useRef<string>(undefined)
  const tenant = shopAdminTenant(db, session)
  const assigned = tenant ?? (role === 'shop-admin' ? db.tenants.find(item => item.id === session?.tenantId) : undefined)
  const base = role === 'shop-admin' ? site.shopBase : site.superBase
  const login = role === 'shop-admin' && !site.tenant && assigned ? tenantHref(site, assigned, 'admin/login') : joinRoute(base, 'login')
  if (role === 'shop-admin' && site.tenant && tenant && site.tenant.id !== tenant.id) {
    return <main className="shell"><BackButton to={tenantHref(site, site.tenant)}/><PageHead title={t('Access denied')} detail={t('This Shop Admin account is assigned to a different store.')}/>
      <Link className="btn primary" to={login}>{t('Sign in to this store')}</Link></main>
  }
  if (session?.role !== role || (role === 'shop-admin' && !tenant)) {
    return <Navigate to={signOutDestination.current ?? login} replace/>
  }
  const navigation = tenant ? shopModules.filter(module => hasShopAccess(tenant, module.key))
    .map(({ key, label }) => [key, label, shopIcons[key]] as const) : superItems
  const legacyTheme = tenant && !site.tenant
  const home = tenant ? shopAdminHome(tenant, base) : joinRoute(base, 'dashboard')
  const segments = pathname.slice(base.length).split('/').filter(Boolean)
  const backTo = segments.length > 1 ? joinRoute(base, segments.slice(0, -1).join('/')) : home
  return <AdminFrame themed={legacyTheme} style={legacyTheme ? storeThemeStyle(tenant.theme) : undefined}
    caption={role === 'super-admin' ? 'Platform administration' : t('Shop Admin')}
    brand={<Link to={home} className="wordmark" aria-label={tenant ? name(tenant) : t("DailyBasket administration")}>
      {tenant ? <StoreBrand tenant={tenant} nameClassName="sidebar-label"/> : <><span className="mark"><ShoppingBasket size={20}/></span><span className="sidebar-label">{db.superSettings.name}</span></>}
    </Link>}
    navigation={close => navigation.map(([path, label, Icon]) =>
      <NavLink aria-label={t(label)} title={t(label)} onClick={close} key={path} to={joinRoute(base, path)}><Icon size={18}/><span className="sidebar-label">{t(label)}</span></NavLink>)}
    footer={<button className="sidebar-logout" aria-label={t("Sign out")} onClick={async () => {
      signOutDestination.current = login
      const error = await signOut({ role, slug: tenant?.slug })
      if (error) { toast(error, 'error'); return }
      toast('Signed out')
    }}><LogOut size={18}/><span className="sidebar-label">{t("Sign out")}</span></button>}
    toolbar={<><span>{role === 'super-admin' ? 'Super Admin' : t("Shop Admin")}</span>
      <Link className="btn secondary" to={tenant ? tenantHref(site, tenant) : businessHref(site)}>{tenant ? t("View storefront") : 'OneVisit home'}</Link>
      {role === 'shop-admin' && <LanguageSwitch/>}</>}>
    {pathname !== home && pathname !== joinRoute(base) && <BackButton to={backTo} history/>}
    <Outlet context={tenant}/>
  </AdminFrame>
}

export function AdminFrame({ caption, brand, navigation, toolbar, footer, themed, style, children }: {
  caption: string; brand: ReactNode; navigation: (close: () => void) => ReactNode
  toolbar: ReactNode; footer?: ReactNode; themed?: boolean; style?: CSSProperties; children: ReactNode
}) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  return <div className={'admin-layout' + (collapsed ? ' admin-collapsed' : '') + (themed ? ' tenant-theme' : '')} style={style}>
    <aside id="admin-sidebar" className={'sidebar ' + (open ? 'sidebar-open' : '')}>
      {brand}<p className="sidebar-caption">{caption}</p>
      <nav aria-label={t("Administration")}>{navigation(() => setOpen(false))}</nav>
      {footer}
    </aside>
    {open && <button className="mobile-overlay" aria-label={t("Close navigation")} onClick={() => setOpen(false)}/>}
    <div className="admin-body"><header className="admin-top">
      <button className="icon-btn mobile-toggle" aria-controls="admin-sidebar" aria-expanded={open} aria-label={open ? t("Close navigation") : t("Open navigation")} onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
      <button className="icon-btn desktop-toggle" aria-controls="admin-sidebar" aria-expanded={!collapsed} aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")} onClick={() => setCollapsed(!collapsed)}><PanelLeft size={19}/></button>
      {toolbar}
    </header><main className="admin-main">{children}</main></div>
  </div>
}
