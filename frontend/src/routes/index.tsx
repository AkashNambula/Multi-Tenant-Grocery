import { useTranslation } from '../components/common/Language'
import { lazy, Suspense, type ComponentType } from 'react'
import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { BackButton } from '../components/common/BackButton'
import { Empty, PageHead } from '../components/common/ui'
import { hasShopAccess, shopAdminHome, type ShopModule } from '../constants/shopAccess'
import { useTenant } from '../hooks/useApp'
import { AdminLayout } from '../layouts/AdminLayout'
import { StoreLayout } from '../layouts/StoreLayout'
import { AdminLogin, ShopAdminDirectory } from '../pages/auth/AdminLogin'
import { useTenantSite } from '../context/TenantSite'
import { businessHref, joinRoute } from '../services/tenantUrls'

const BusinessLanding = lazy(() => import('../pages/business/Business').then(module => ({ default: module.Landing })))
const DemoPage = lazy(() => import('../pages/business/Demo').then(module => ({ default: module.DemoPage })))
const StoreRequests = lazy(() => import('../pages/super-admin/StoreRequests').then(module => ({ default: module.StoreRequests })))
const SetupPassword = lazy(() => import('../pages/auth/SetupPassword').then(module => ({ default: module.SetupPassword })))

const Overview = () => import('../pages/shop-admin/Overview')
const Stores = () => import('../pages/super-admin/Stores')
const Products = () => import('../pages/shop-admin/Products')
const ShopCatalog = () => import('../pages/shop-admin/Catalog')
const ShopCoupons = () => import('../pages/shop-admin/Coupons')
const StoreCatalog = () => import('../pages/customer/Catalog')
const CustomerAuth = () => import('../pages/auth/CustomerAuth')
const PasswordReset = () => import('../pages/auth/CustomerPasswordReset')
const Cart = () => import('../pages/customer/Cart')
const Account = () => import('../pages/customer/Account')
const Orders = () => import('../components/common/Orders')

function loadPage<T, P extends object>(loader: () => Promise<T>, pick: (module: T) => ComponentType<P>) {
  return lazy(async () => ({ default: pick(await loader()) }))
}
const AccountAddresses = loadPage(Account, module => module.Addresses)
const AccountCustomerOrder = loadPage(Account, module => module.CustomerOrder)
const AccountMyOrders = loadPage(Account, module => module.MyOrders)
const AccountProfile = loadPage(Account, module => module.Profile)
const CartCart = loadPage(Cart, module => module.Cart)
const CartCheckout = loadPage(Cart, module => module.Checkout)
const CustomerAuthCustomerAuth = loadPage(CustomerAuth, module => module.CustomerAuth)
const CustomerAuthCustomerGuard = loadPage(CustomerAuth, module => module.CustomerGuard)
const CustomerRegistrationRedirect = loadPage(CustomerAuth, module => module.CustomerRegistrationRedirect)
const CustomerLogout = loadPage(CustomerAuth, module => module.CustomerLogout)
const CustomerPasswordReset = loadPage(PasswordReset, module => module.CustomerPasswordReset)
const AdminEmailAuth = loadPage(PasswordReset, module => module.AdminEmailAuth)
const OrdersAdminOrderDetail = loadPage(Orders, module => module.AdminOrderDetail)
const OverviewAdminCustomers = loadPage(Overview, module => module.AdminCustomers)
const OverviewAdminOrders = loadPage(Overview, module => module.AdminOrders)
const OverviewReports = loadPage(Overview, module => module.Reports)
const OverviewOverview = loadPage(Overview, module => module.Overview)
const ProductsAdminProducts = loadPage(Products, module => module.AdminProducts)
const ProductsProductEditor = loadPage(Products, module => module.ProductEditor)
const ProductsProductView = loadPage(Products, module => module.ProductView)
const ShopCatalogCategories = loadPage(ShopCatalog, module => module.Categories)
const ShopCatalogInventory = loadPage(ShopCatalog, module => module.Inventory)
const ShopAdminCoupons = loadPage(ShopCoupons, module => module.Coupons)
const StoreCatalogCategoryListing = loadPage(StoreCatalog, module => module.CategoryListing)
const StoreCatalogHome = loadPage(StoreCatalog, module => module.Home)
const StoreCatalogListing = loadPage(StoreCatalog, module => module.Listing)
const StoreCatalogProductDetails = loadPage(StoreCatalog, module => module.ProductDetails)
const StoreWishlist = loadPage(StoreCatalog, module => module.Wishlist)
const StoresSettings = loadPage(Stores, module => module.Settings)
const StoresPlatformReports = loadPage(Stores, module => module.PlatformReports)
const StoresPlatformOverview = loadPage(Stores, module => module.PlatformOverview)
const StoresBanners = loadPage(Stores, module => module.Banners)
const StoresStoreDetails = loadPage(Stores, module => module.StoreDetails)
const StoresStoreEditor = loadPage(Stores, module => module.StoreEditor)
const PlatformStoreThemes = loadPage(() => import('../pages/super-admin/StoreThemes'), module => module.StoreThemes)
const StoresStores = loadPage(Stores, module => module.Stores)

function ShopHome() {
  const t = useTranslation()
  const tenant = useTenant()
  const { shopBase } = useTenantSite()
  const home = shopAdminHome(tenant, shopBase)
  if (home !== shopBase) return <Navigate to={home} replace/>
  return <PageHead title={t("No tabs assigned")} detail={t("Ask your Super Admin to grant access to the tabs you need.")}/>
}

function ShopModuleGuard({ module }: { module: ShopModule }) {
  const t = useTranslation()
  const tenant = useTenant()
  const { shopBase } = useTenantSite()
  if (hasShopAccess(tenant, module)) return <Outlet context={tenant}/>
  return <><PageHead title={t("Access unavailable")} detail={t("Your Super Admin controls access to this tab.")}/>
    <Link to={shopAdminHome(tenant, shopBase)} className="btn secondary">{t("Go to your workspace")}</Link></>
}

function StoreRecordsRestricted() {
  const t = useTranslation()
  const { superBase } = useTenantSite()
  return <><PageHead title={t("Access unavailable")} detail="Customer records and order history are available in the assigned Shop Admin workspace."/>
    <Link to={joinRoute(superBase, 'stores')} className="btn secondary">Go to stores</Link></>
}

export function AppRoutes() {
  const t = useTranslation()
  const site = useTenantSite()
  const { application, customerBase, shopBase, superBase } = site
  const errorTitle = { 'not-found': 'Store not found', unavailable: 'Store unavailable', unsupported: 'Unsupported hostname' } as const
  if (application === 'not-found' || application === 'unavailable' || application === 'unsupported') {
    return <main className="shell"><BackButton to={businessHref(site)}/><Empty title={t(errorTitle[application])}><Link className="btn primary" to={businessHref(site)}>{t('Browse stores')}</Link></Empty></main>
  }
  return <Suspense fallback={<div className="loading shell" role="status">{t('Loading…')}</div>}><Routes>
    {application === 'business' && <Route index element={<BusinessLanding/>}/>}
    {application === 'demo-store' && <>
      <Route path={joinRoute(customerBase)} element={<DemoPage key="customer"/>}/>
      <Route path={joinRoute(customerBase, 'product/:productId')} element={<DemoPage key="customer"/>}/>
    </>}
    {application === 'demo-admin' && <Route path={joinRoute(shopBase, '*')} element={<DemoPage key="admin" admin/>}/>}
    {application === 'super-admin' && <>
    <Route path={joinRoute(superBase, 'login')} element={<AdminLogin/>}/>
    <Route path={joinRoute(superBase, 'forgot-password')} element={<AdminEmailAuth/>}/>
    <Route path={joinRoute(superBase)} element={<AdminLayout role="super-admin"/>}>
      <Route index element={<Navigate to="dashboard" replace/>}/>
      <Route path="dashboard" element={<StoresPlatformOverview/>}/>
      <Route path="stores" element={<StoresStores/>}/>
      <Route path="store-requests" element={<StoreRequests/>}/>
      <Route path="stores/create" element={<StoresStoreEditor/>}/>
      <Route path="stores/:storeId" element={<StoresStoreDetails/>}/>
      <Route path="stores/:storeId/edit" element={<StoresStoreEditor/>}/>
      <Route path="shop-admins" element={<StoresStores admins/>}/>
      <Route path="customers/*" element={<StoreRecordsRestricted/>}/>
      <Route path="orders/*" element={<StoreRecordsRestricted/>}/>
      <Route path="reports" element={<StoresPlatformReports/>}/>
      <Route path="themes" element={<PlatformStoreThemes/>}/>
      <Route path="settings" element={<StoresSettings platform/>}/>
    </Route></>}
    {application === 'shop-admin' && <>
    <Route path={joinRoute(shopBase, 'setup-password')} element={site.tenant ? <SetupPassword/> : <ShopAdminDirectory/>}/>
    <Route path={joinRoute(shopBase, 'login')} element={site.tenant ? <AdminLogin key={site.tenant.id} tenant={site.tenant}/> : <ShopAdminDirectory/>}/>
    <Route path={joinRoute(shopBase, 'forgot-password')} element={site.tenant ? <AdminEmailAuth key={site.tenant.id} shop/> : <ShopAdminDirectory/>}/>
    <Route path={shopBase} element={<AdminLayout role="shop-admin"/>}>
      <Route index element={<ShopHome/>}/>
      <Route element={<ShopModuleGuard module="dashboard"/>}><Route path="dashboard" element={<OverviewOverview/>}/></Route>
      <Route element={<ShopModuleGuard module="products"/>}>
        <Route path="products" element={<ProductsAdminProducts/>}/>
        <Route path="products/create" element={<ProductsProductEditor/>}/>
        <Route path="products/:productId" element={<ProductsProductView/>}/>
        <Route path="products/:productId/edit" element={<ProductsProductEditor/>}/>
      </Route>
      <Route element={<ShopModuleGuard module="categories"/>}><Route path="categories" element={<ShopCatalogCategories/>}/></Route>
      <Route path="subcategories" element={<Navigate to="../categories" replace/>}/>
      <Route element={<ShopModuleGuard module="inventory"/>}><Route path="inventory" element={<ShopCatalogInventory/>}/></Route>
      <Route element={<ShopModuleGuard module="orders"/>}>
        <Route path="orders" element={<OverviewAdminOrders/>}/>
        <Route path="orders/:orderId" element={<OrdersAdminOrderDetail/>}/>
      </Route>
      <Route element={<ShopModuleGuard module="customers"/>}><Route path="customers" element={<OverviewAdminCustomers/>}/></Route>
      <Route path="offers" element={<Navigate to="../products" replace/>}/>
      <Route element={<ShopModuleGuard module="coupons"/>}><Route path="coupons" element={<ShopAdminCoupons/>}/></Route>
      <Route element={<ShopModuleGuard module="banners"/>}><Route path="banners" element={<StoresBanners/>}/></Route>
      <Route element={<ShopModuleGuard module="reports"/>}><Route path="reports" element={<OverviewReports/>}/></Route>
      <Route element={<ShopModuleGuard module="settings"/>}><Route path="settings" element={<StoresSettings/>}/></Route>
    </Route></>}
    {application === 'storefront' && <Route path={joinRoute(customerBase)} element={<StoreLayout/>}>
      <Route index element={<StoreCatalogHome/>}/>
      <Route path="categories" element={<StoreCatalogCategoryListing/>}/>
      <Route path="products" element={<StoreCatalogListing/>}/>
      <Route path="category/:categoryId" element={<StoreCatalogListing/>}/>
      <Route path="offers" element={<StoreCatalogListing offers/>}/>
      <Route path="product/:productId" element={<StoreCatalogProductDetails/>}/>
      <Route path="wishlist" element={<StoreWishlist/>}/>
      <Route path="register" element={<CustomerRegistrationRedirect/>}/>
      <Route path="login" element={<CustomerAuthCustomerAuth/>}/>
      <Route path="forgot-password" element={<CustomerPasswordReset/>}/>
      <Route path="logout" element={<CustomerLogout/>}/>
      <Route path="cart" element={<CartCart/>}/>
      <Route path="checkout" element={<CartCheckout/>}/>
      <Route element={<CustomerAuthCustomerGuard/>}>
        <Route path="order-success/:orderId" element={<AccountCustomerOrder success/>}/>
        <Route path="my-orders" element={<AccountMyOrders/>}/>
        <Route path="my-orders/:orderId" element={<AccountCustomerOrder/>}/>
        <Route path="profile" element={<AccountProfile/>}/>
        <Route path="addresses" element={<AccountAddresses/>}/>
      </Route>
    </Route>}
    <Route path="*" element={<main className="shell"><BackButton to={businessHref(site)}/><Empty title={t("Page unavailable")}><Link className="btn primary" to={businessHref(site)}>{t("Browse stores")}</Link></Empty></main>}/>
  </Routes></Suspense>
}
