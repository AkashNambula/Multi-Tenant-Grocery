import { useTenantSite } from '../../context/TenantSite'
import { useCatalogText, useLanguage, useTranslation } from '../../components/common/Language'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowUpRight, Boxes, CircleCheck, ClipboardList, Package, Plus, Store, TriangleAlert, Wallet } from 'lucide-react'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { OrderStatusBadge, OrdersTable } from '../../components/common/Orders'
import { Table } from '../../components/tables/Table'
import { useDb, useTakingOrders, useTenant } from '../../hooks/useApp'
import { money } from '../../utils/format'
import { currentOrderStatus, statuses, type Customer } from '../../types/domain'
import { addressLabel, availableVariants, packLabel, packStockStatus, stockStatusTone } from '../../services/commerce'
import { groceryApi } from '../../services/groceryApi'
import { errorMessage } from '../../services/workspace'
import { hasShopAccess, type ShopModule } from '../../constants/shopAccess'
import { MobileDashboard, useMobileLayout } from '../../components/common/MobileApp'

function useShopScope() {
  const db = useDb()
  const tenant = useTenant()
  const includes = (item: { tenantId: string }) => item.tenantId === tenant.id
  return {
    tenant, products: db.products.filter(item => includes(item) && !item.archived), customers: db.customers.filter(includes),
    orders: db.orders.filter(includes).sort((a, b) => b.date.localeCompare(a.date)),
  }
}
export function Overview() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { name } = useCatalogText()
  const { tenant, products, orders } = useShopScope()
  const mobile = useMobileLayout()
  const takingOrders = useTakingOrders(tenant)
  const canView = (module: ShopModule) => hasShopAccess(tenant, module)
  const open = orders.filter(order => !['Delivered', 'Cancelled', 'Delivery failed'].includes(order.status))
  const received = open.filter(order => currentOrderStatus(order.status) === 'Order received')
  const unavailable = products.flatMap(product => availableVariants(product).map(pack => ({
    product, pack, status: packStockStatus(pack, product.low, product.min),
  }))).filter(item => item.status !== 'In stock')
  const out = unavailable.filter(item => item.status === 'Out of stock')
  const low = unavailable.filter(item => item.status === 'Low stock')
  const stats = [
    ...(canView('orders') ? [
      { label: 'Open orders', value: open.length, Icon: ClipboardList },
      { label: 'Awaiting packing', value: received.length, Icon: Package },
    ] : []),
    ...(canView('inventory') ? [
      { label: 'Low-stock packs', value: low.length, Icon: TriangleAlert },
      { label: 'Out-of-stock packs', value: out.length, Icon: Boxes },
    ] : []),
  ]
  if (mobile) return <MobileDashboard subtitle={name(tenant)} status={<Badge tone={takingOrders ? 'green' : 'amber'}>{takingOrders ? 'Accepting orders' : 'Orders paused'}</Badge>}
    stats={[
      ...(canView('orders') ? [{ label: 'Orders', value: orders.length }] : []),
      ...(canView('orders') && canView('reports') ? [{ label: 'Revenue', value: money(orders.filter(order => order.status === 'Delivered').reduce((total, order) => total + order.total, 0)) }] : []),
      ...(canView('inventory') ? [{ label: 'Low-stock packs', value: low.length }] : []),
      ...(canView('products') ? [{ label: 'Products', value: products.length }] : []),
    ]}
    actions={canView('products') || canView('orders') || canView('inventory') ? <>
      {canView('products') && <Link className="btn primary" to={shopBase + '/products/create'}><Plus size={17}/>{t('Add product')}</Link>}
      {canView('orders') ? <Link className="btn secondary" to={shopBase + '/orders'}>{t('View orders')}</Link>
        : canView('inventory') && <Link className="btn secondary" to={shopBase + '/inventory'}>{t('View inventory')}</Link>}
    </> : undefined}
    listTitle={t(canView('orders') ? 'Recent orders' : 'Stock alerts')}
    rows={canView('orders') ? orders.slice(0, 4).map(order => ({ id: order.id, title: order.id, detail: t(currentOrderStatus(order.status)) + ' · ' + money(order.total), to: shopBase + '/orders/' + order.id }))
      : canView('inventory') ? [...out, ...low].slice(0, 4).map(({ product, pack, status }) =>
        ({ id: pack.id, title: name(product), detail: t(status), to: shopBase + '/inventory' })) : undefined}
    empty={t(canView('orders') ? 'No orders yet' : 'No stock alerts')}/>
  return <><PageHead title={t("Dashboard")}/>
    <section className="workspace-banner"><div><p>{t("Store operations")}</p><h2>{name(tenant)}</h2></div>
      <span className="workspace-indicator" data-open={takingOrders}><Store size={17} aria-hidden="true"/>{t(takingOrders ? "Accepting orders" : "Orders paused")}</span>
    </section>
    {stats.length > 0 && <div className="stats-grid workspace-stats">{stats.map(({ label, value, Icon }) =>
      <article className="stat" key={label}><div className="stat-icon"><Icon size={19} aria-hidden="true"/></div><span>{t(label)}</span><strong>{value}</strong></article>,
    )}</div>}
    <div className="workspace-grid">
      {canView('orders') && <section className="panel workspace-panel">
        <div className="between"><h2>{t("Fulfillment queue")}</h2><Link className="text-link workspace-link" to={shopBase + '/orders'}>{t("View orders")}<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
        {open.length ? <ul className="workspace-list">{open.slice(0, 5).map(order =>
          <li key={order.id}><div><strong>{order.name}</strong>
            <small><Link className="text-link" to={shopBase + '/orders/' + order.id}>{order.id}</Link></small></div>
            <div className="workspace-order-state"><OrderStatusBadge order={order}/><small>{money(order.total)}</small></div>
          </li>,
        )}</ul> :
          <Empty title={t("No open orders")}/>}
      </section>}
      {canView('inventory') && <section className="panel workspace-panel">
        <div className="between"><h2>{t("Stock alerts")}</h2><Link className="text-link workspace-link" to={shopBase + '/inventory'}>{t("View inventory")}<ArrowUpRight size={15} aria-hidden="true"/></Link></div>
        {unavailable.length ? <ul className="workspace-list">{[...out, ...low].slice(0, 5).map(({ product, pack, status }) =>
          <li key={pack.id}><div><strong>{name(product)}</strong><small>{t(packLabel(pack))} · {t('{count} available', { count: pack.stock })}</small></div>
            <Badge tone={stockStatusTone(status)}>{status}</Badge></li>,
        )}</ul> : <Empty title={t("No stock alerts")}/>}
      </section>}
    </div>
  </>
}

const reportPeriods = [7, 30, 90]

export function Reports() {
  const t = useTranslation()
  const { name } = useCatalogText()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  const tenant = useTenant()
  const [period, setPeriod] = useState(30)
  const [report, setReport] = useState<Awaited<ReturnType<typeof groceryApi.report>>>()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let active = true
    setReport(undefined)
    setProblem('')
    void groceryApi.report(tenant.id, period).then(
      data => { if (active) setReport(data) },
      error => { if (active) setProblem(errorMessage(error)) },
    )
    return () => { active = false }
  }, [tenant.id, period])
  const sales = report?.sales ?? 0
  const delivered = report?.delivered ?? 0
  const placed = report?.placed ?? 0
  const chart = report?.daily.map(day => ({
    day: new Date(day.date + 'T00:00:00+05:30').toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' }),
    sales: day.sales,
  })) ?? []
  const topProducts = report?.products ?? []
  const outcomes = statuses.map(status => ({ status, count: report?.outcomes[status] ?? 0 })).filter(item => item.count > 0)
  const stats = [
    { label: 'Delivered order value', value: money(sales), Icon: Wallet },
    { label: 'Orders placed', value: placed, Icon: ClipboardList },
    { label: 'Delivered orders', value: delivered, Icon: CircleCheck },
    { label: 'Average delivered order', value: delivered ? money(sales / delivered) : '—', Icon: Package },
  ]
  return <><PageHead title={t("Reports")} detail={name(tenant)}>
    <label className="field workspace-filter"><span>{t("Order date range")}</span><select aria-label={t("Order date range")} value={period} onChange={event => setPeriod(Number(event.target.value))}>
      {reportPeriods.map(days => <option key={days} value={days}>{t('Last {days} days', { days })}</option>)}
    </select></label>
  </PageHead>
    <Problem>{problem}</Problem>{!report && !problem && <div role="status" className="loading">{t("Loading…")}</div>}
    <div className="stats-grid workspace-stats report-stats">{stats.map(({ label, value, Icon }) =>
      <article className="stat" key={label}><div className="stat-icon"><Icon size={19} aria-hidden="true"/></div><span>{t(label)}</span><strong>{value}</strong></article>,
    )}</div>
    <div className="workspace-grid report-grid">
      <section className="panel workspace-panel"><h2>{t("Delivered sales trend")}</h2>
        <p className="muted">{t("Grouped by the date each order was placed.")}</p>
        {delivered ? <ResponsiveContainer width="100%" height={250} minWidth={0}>
          <BarChart data={chart} margin={{ top: 14, right: 10, left: 0, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--line)"/>
            <XAxis dataKey="day" minTickGap={22} tick={{ fontSize: 11 }} tickLine={false}/>
            <YAxis width={55} tick={{ fontSize: 11 }} tickLine={false} allowDecimals={false}/>
            <Tooltip cursor={{ fill: 'var(--soft)' }} formatter={value => money(Number(value))}/>
            <Bar dataKey="sales" name={t('Sales')} fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={34}/>
          </BarChart>
        </ResponsiveContainer> : <Empty title={t("No delivered orders in this period")}/>}
      </section>
      <section className="panel workspace-panel"><h2>{t("Order status breakdown")}</h2>
        {outcomes.length ? <ul className="workspace-list report-breakdown">{outcomes.map(({ status, count }) =>
          <li key={status}><div className="between"><span>{t(status)}</span><strong>{count}</strong></div>
            <progress value={count} max={placed} aria-label={t(status)}/></li>,
        )}</ul> : <Empty title={t("No orders in this period")}/>}
      </section>
    </div>
    <section className="panel workspace-panel report-products"><h2>{t("Top products by sales")}</h2>
      <p className="muted">{t("Delivered item sales before order coupons and delivery fees.")}</p>
      {topProducts.length ? <ul className="workspace-list">{topProducts.map((item, index) =>
        <li key={index}><strong>{name(item)}</strong><span>{money(item.total)}</span></li>,
      )}</ul> : <Empty title={t("No product sales in this period")}/>}
    </section>
  </>
}

export function AdminOrders() {
  const { shopBase } = useTenantSite()
  const t = useTranslation()
  const { orders } = useShopScope()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const rows = orders.filter(order => (!status || currentOrderStatus(order.status) === status) && [order.id, order.name, order.mobile].join(' ').toLowerCase().includes(query.toLowerCase()))
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 12)))
  return <><PageHead title={t("Orders")} detail={t("Search and review orders.")}/><section className="panel"><div className="toolbar">
    <input aria-label={t("Search orders")} placeholder={t('Search order ID or customer…')} value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/>
    <select aria-label={t("Order status")} value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">{t("All statuses")}</option>{statuses.map(item => <option value={item} key={item}>{t(item)}</option>)}</select>
  </div><OrdersTable orders={rows.slice((current - 1) * 12, current * 12)} link={order => shopBase + '/orders/' + order.id} editStatus/>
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
    <Table mobileCards rows={rows.slice((current - 1) * 12, current * 12)} getKey={item => item.id} columns={[
      { title: 'Name', cell: item => <button className="link-btn" onClick={() => setSelected(item)}>{item.name}</button> }, { title: 'Mobile', cell: item => item.mobile }, { title: 'Email', cell: item => item.email || '—' },
      ...(showOrders ? [{ title: 'Orders', cell: (item: Customer) => customerOrders(item).length }] : []),
    ]}/><Pager page={current} size={12} count={rows.length} setPage={setPage}/></section>
    {selected && <Dialog title={selected.name} close={() => setSelected(undefined)}>
      <p>{selected.mobile}{selected.email && ' · ' + selected.email}</p>
      {selected.addresses.length > 0 && <ul>{selected.addresses.map(address => <li key={address.id}>{addressLabel(address)}</li>)}</ul>}
      {showOrders && <><h3>{t("Order history")}</h3><OrdersTable orders={customerOrders(selected)} showCustomer={false} link={order => shopBase + '/orders/' + order.id}/></>}
    </Dialog>}</>
}
