import { useTenantSite } from '../../context/TenantSite'
import { useCatalogText, useLanguage, useTranslation } from '../../components/common/Language'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Boxes, ClipboardList, Package, Users, Wallet, Tags, TriangleAlert } from 'lucide-react'
import { Dialog, PageHead, Pager } from '../../components/common/ui'
import { OrdersTable } from '../../components/common/Orders'
import { Table } from '../../components/tables/Table'
import { useDb, useTenant } from '../../hooks/useApp'
import { money } from '../../utils/format'
import { statuses, type Customer } from '../../types/domain'
import { addressLabel, availableVariants } from '../../services/commerce'
import { hasShopAccess, type ShopModule } from '../../constants/shopAccess'

function useShopScope() {
  const db = useDb()
  const tenant = useTenant()
  const includes = (item: { tenantId: string }) => item.tenantId === tenant.id
  return {
    tenant, products: db.products.filter(item => includes(item) && !item.archived), customers: db.customers.filter(includes),
    orders: db.orders.filter(includes).sort((a, b) => b.date.localeCompare(a.date)), categories: db.categories.filter(item => includes(item) && !item.archived),
  }
}
export function Overview({ reports = false }: { reports?: boolean }) {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name } = useCatalogText()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  const { tenant, products, customers, orders, categories } = useShopScope()
  const canView = (module: ShopModule) => hasShopAccess(tenant, module)
  const showOrderDetails = canView('orders')
  const showSales = reports || showOrderDetails
  const sales = orders.filter(order => order.status === 'Delivered').reduce((total, order) => total + order.total, 0)
  const stats = [
    ...(reports || canView('products') ? [{ label: 'Total products', value: products.length, icon: Package }] : []),
    ...(reports || canView('customers') ? [{ label: 'Total customers', value: customers.length, icon: Users }] : []),
    ...(showSales ? [{ label: 'Total orders', value: orders.length, icon: ClipboardList }] : []),
    ...(reports || canView('categories') ? [{ label: 'Categories', value: categories.length, icon: Tags }] : []),
    ...(showSales ? [
      { label: 'Pending orders', value: orders.filter(item => item.status === 'Pending').length, icon: ClipboardList },
      { label: 'Completed orders', value: orders.filter(item => item.status === 'Delivered').length, icon: ClipboardList },
      { label: 'Sales', value: money(sales), icon: Wallet },
    ] : []),
    ...(reports || canView('inventory') ? [
      { label: 'Low-stock products', value: products.filter(item => availableVariants(item).some(variant => variant.stock > 0 && variant.stock <= item.low)).length, icon: TriangleAlert },
      { label: 'Out-of-stock products', value: products.filter(item => availableVariants(item).every(variant => variant.stock === 0)).length, icon: Boxes },
    ] : []),
  ]
  const chart = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    return { name: date.toLocaleDateString(locale, { weekday: 'short' }), value: orders.filter(order => order.status === 'Delivered' && new Date(order.date).toDateString() === date.toDateString()).reduce((total, order) => total + order.total, 0) }
  })
  return <><PageHead title={reports ? t("Reports") : t("Dashboard")} detail={name(tenant)}/>{stats.length > 0 && <div className="stats-grid">
    {stats.map(({ label, value, icon: Icon }) => <article className="stat" key={label}><div className="stat-icon"><Icon size={19}/></div><span>{t(label)}</span><strong>{value}</strong></article>)}
    </div>}{showSales && <section className="panel chart-panel"><h2>{t('Delivered sales · last 7 days')}</h2>
      <ResponsiveContainer width="100%" height={260} minWidth={0}><BarChart data={chart} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
        <CartesianGrid vertical={false} stroke="#e5efe9"/><XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0}/><YAxis allowDecimals={false} tick={{ fontSize: 12 }}/><Tooltip cursor={{ fill: '#f1f8f3' }}/><Bar dataKey="value" name={t('Sales')} fill="#238253" radius={[5, 5, 0, 0]} maxBarSize={64}/>
      </BarChart></ResponsiveContainer>
    </section>}{showOrderDetails && <section className="panel"><div className="between"><h2>{t("Recent orders")}</h2><Link className="text-link" to={shopBase + '/orders'}>{t("View orders")}</Link></div>
    <OrdersTable orders={orders.slice(0, 5)} link={order => shopBase + '/orders/' + order.id}/></section>}
  </>
}
export function AdminOrders() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { orders } = useShopScope()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const rows = orders.filter(order => (!status || order.status === status) && [order.id, order.name, order.mobile].join(' ').toLowerCase().includes(query.toLowerCase()))
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={t("Orders")} detail={t("Search and review orders.")}/><section className="panel"><div className="toolbar">
    <input aria-label={t("Search orders")} placeholder={t('Search order ID or customer…')} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    <select aria-label={t("Order status")} value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">{t("All statuses")}</option>{statuses.map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
  </div><OrdersTable orders={rows.slice((current - 1) * 12, current * 12)} link={order => shopBase + '/orders/' + order.id}/>
    <Pager page={current} size={12} count={rows.length} setPage={setPage}/></section></>
}
export function AdminCustomers() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { customers, orders, tenant } = useShopScope()
  const showOrders = hasShopAccess(tenant, 'orders')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Customer>()
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const customerOrders = (customer: Customer) => orders.filter(order => order.tenantId === customer.tenantId && order.customerId === customer.id)
  const rows = customers.filter(item => [item.name, item.email, item.mobile].join(' ').toLowerCase().includes(query.toLowerCase()) &&
    (!showOrders || !filter || (customerOrders(item).length > 0) === (filter === 'with')))
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={t("Customers")} detail={showOrders ? t("Review customer accounts and order history.") : t("Review customer accounts.")}/><section className="panel"><div className="toolbar"><input aria-label={t("Search customers")} placeholder={t('Search customer name, email or mobile…')} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    {showOrders && <select aria-label={t("Customer orders")} value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }}><option value="">{t("All customers")}</option><option value="with">{t("With orders")}</option><option value="without">{t("Without orders")}</option></select>}</div>
    <Table rows={rows.slice((current - 1) * 12, current * 12)} getKey={item => item.id} columns={[
      { title: 'Name', cell: item => <button className="link-btn" onClick={() => setSelected(item)}>{item.name}</button> }, { title: 'Mobile', cell: item => item.mobile }, { title: 'Email', cell: item => item.email || '—' },
      ...(showOrders ? [{ title: 'Orders', cell: (item: Customer) => customerOrders(item).length }] : []),
    ]}/><Pager page={current} size={12} count={rows.length} setPage={setPage}/></section>
    {selected && <Dialog title={selected.name} close={() => setSelected(undefined)}>
      <p>{selected.mobile}{selected.email && ' · ' + selected.email}</p>
      {selected.addresses.length > 0 && <ul>{selected.addresses.map(address => <li key={address.id}>{addressLabel(address)}</li>)}</ul>}
      {showOrders && <><h3>{t("Order history")}</h3><OrdersTable orders={customerOrders(selected)} showCustomer={false} link={order => shopBase + '/orders/' + order.id}/></>}
    </Dialog>}</>
}
