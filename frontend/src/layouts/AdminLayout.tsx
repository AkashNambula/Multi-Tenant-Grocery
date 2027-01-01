import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { NavLink, Navigate, Outlet, Link, useLocation } from 'react-router-dom'
import { BarChart3, Boxes, ClipboardList, Ellipsis, Image, LayoutDashboard, LogOut, Package, Palette, PanelLeft, Settings, ShoppingBasket, Store, Tags, UserRound, Users, TicketPercent, type LucideIcon } from 'lucide-react'
import { toast, useDb, useSession } from '../hooks/useApp'
import { shopAdminTenant, signOut } from '../services/groceryApi'
import { hasShopAccess, shopAdminHome, shopModules } from '../constants/shopAccess'
import { LanguageSwitch, useCatalogText, useTranslation } from '../components/common/Language'
import { StoreBrand } from '../components/common/StoreBrand'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute, tenantHref } from '../services/tenantUrls'
import { BackButton } from '../components/common/BackButton'
import { Dialog, PageHead } from '../components/common/ui'
import { MobileTabs, useMobileLayout } from '../components/common/MobileApp'
import { storeThemeStyle } from '../constants/storeThemes'

const superItems = [
  ['dashboard', 'Dashboard', LayoutDashboard], ['stores', 'Stores', Store], ['shop-admins', 'Shop Admins', Users],
  ['store-requests', 'Store Requests', ClipboardList], ['reports', 'Reports', BarChart3], ['themes', 'Store themes', Palette], ['settings', 'Settings', Settings],
] as const
const shopIcons = {
  dashboard: LayoutDashboard, products: Package, categories: Tags, inventory: Boxes, orders: ClipboardList,
  customers: Users, coupons: TicketPercent, banners: Image, reports: BarChart3, settings: Settings,
} as const
const primaryModules = {
  'shop-admin': ['dashboard', 'products', 'orders', 'inventory'],
  'super-admin': ['dashboard', 'stores', 'store-requests', 'shop-admins'],
}

type AdminItem = { key: string; label: string; to: string; icon: LucideIcon; end?: boolean }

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
  const roleName = role === 'super-admin' ? 'Super Admin' : t('Shop Admin')
  const storefront = tenant ? tenantHref(site, tenant) : businessHref(site)
  const storefrontLabel = tenant ? t('View storefront') : 'OneVisit home'
  return <AdminFrame role={role} title={roleName} themed={legacyTheme} style={legacyTheme ? storeThemeStyle(tenant.theme) : undefined}
    caption={role === 'super-admin' ? 'Platform administration' : t('Shop Admin')}
    brand={<Link to={home} className="wordmark" aria-label={tenant ? name(tenant) : t("DailyBasket administration")}>
      {tenant ? <StoreBrand tenant={tenant} nameClassName="sidebar-label"/> : <><span className="mark"><ShoppingBasket size={20}/></span><span className="sidebar-label">{db.superSettings.name}</span></>}
    </Link>}
    items={navigation.map(([path, label, icon]) => ({ key: path, label: t(label), to: joinRoute(base, path), icon }))}
    footer={<button className="sidebar-logout" aria-label={t("Sign out")} onClick={async () => {
      signOutDestination.current = login
      const error = await signOut({ role, slug: tenant?.slug })
      if (error) { toast(error, 'error'); return }
      toast('Signed out')
    }}><LogOut size={18}/><span className="sidebar-label">{t("Sign out")}</span></button>}
    mobileExtras={<><Link to={storefront}><Store size={18}/>{storefrontLabel}</Link>
      {role === 'shop-admin' && <div className="mobile-sheet-secondary"><LanguageSwitch/></div>}</>}
    toolbar={<><span>{roleName}</span><Link className="btn secondary" to={storefront}>{storefrontLabel}</Link>
      {role === 'shop-admin' && <LanguageSwitch/>}</>}>
    {pathname !== home && pathname !== joinRoute(base) && <BackButton to={backTo} history/>}
    <Outlet context={tenant}/>
  </AdminFrame>
}

export function AdminFrame({ role, title, demo, caption, brand, items, onNavigate, toolbar, mobileExtras, footer, themed, style, children }: {
  role: keyof typeof primaryModules; title: string; demo?: boolean; caption: string; brand: ReactNode
  items: AdminItem[]; onNavigate?: () => void; toolbar: ReactNode; mobileExtras?: ReactNode
  footer?: ReactNode; themed?: boolean; style?: CSSProperties; children: ReactNode
}) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const { pathname } = useLocation()
  const mobile = useMobileLayout()
  useEffect(() => { setOpen(false) }, [pathname, mobile])
  const selectItem = () => { setOpen(false); onNavigate?.() }
  const isCurrent = ({ to, end }: AdminItem) => pathname === to || (!end && pathname.startsWith(to + '/'))
  const primary = primaryModules[role].flatMap(key => items.filter(item => item.key === key))
  const secondary = items.filter(item => !primary.includes(item))
  const renderLink = ({ key, label, to, icon: Icon, end }: AdminItem) =>
    <NavLink key={key} aria-label={label} title={label} onClick={selectItem} to={to} end={end}><Icon size={18} aria-hidden="true"/><span className="sidebar-label">{label}</span></NavLink>
  return <div className={'admin-layout' + (mobile ? ' mobile-app' : '') + (collapsed ? ' admin-collapsed' : '') + (themed ? ' tenant-theme' : '')} style={style}>
    {!mobile && <aside id="admin-sidebar" className="sidebar">
      {brand}<p className="sidebar-caption">{caption}</p>
      <nav aria-label={t("Administration")}>{items.map(renderLink)}</nav>
      {footer}
    </aside>}
    <div className="admin-body">{mobile ? <header className="mobile-app-header"><strong>{title}</strong>{demo && <span className="mobile-demo-chip">Demo</span>}
      <button type="button" className="mobile-header-action" aria-label={t('Open administration menu')} aria-haspopup="dialog" onClick={() => setOpen(true)}><UserRound size={21} aria-hidden="true"/></button>
    </header> : <header className="admin-top">
      <button className="icon-btn desktop-toggle" aria-controls="admin-sidebar" aria-expanded={!collapsed} aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")} onClick={() => setCollapsed(!collapsed)}><PanelLeft size={19}/></button>
      {toolbar}
    </header>}<main className="admin-main">{children}</main></div>
    {mobile && <MobileTabs label={t('Administration navigation')} tabs={[
      ...primary.map(item => ({ ...item, active: isCurrent(item), activate: selectItem })),
      { label: t('More'), icon: Ellipsis, active: open || secondary.some(isCurrent), activate: () => setOpen(true) },
    ]}/>}
    {mobile && open && <Dialog title={t('More')} close={() => setOpen(false)} restoreFocus>
      <nav className="mobile-sheet-links" aria-label={t('More administration modules')}>
        {secondary.map(renderLink)}
      </nav>
      <div className="mobile-sheet-links mobile-sheet-extras">{mobileExtras}{footer}</div>
    </Dialog>}
  </div>
}
