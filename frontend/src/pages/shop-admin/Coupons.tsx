import { useState } from 'react'
import { useTranslation } from '../../components/common/Language'
import { Badge, Dialog, PageHead } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { toast, useDb, useTenant } from '../../hooks/useApp'
import { couponSchema } from '../../services/coupons'
import { groceryApi } from '../../services/groceryApi'
import type { Coupon } from '../../types/domain'
import { money } from '../../utils/format'

export function Coupons() {
  const t = useTranslation()
  const tenant = useTenant()
  const db = useDb()
  const [editing, setEditing] = useState<Coupon | 'new'>()
  const coupons = db.coupons?.filter(item => item.tenantId === tenant.id) ?? []
  const coupon = editing === 'new' ? undefined : editing
  return <>
    <PageHead title="Coupons"><button type="button" className="btn primary" onClick={() => setEditing('new')}>{t('Create coupon')}</button></PageHead>
    <section className="panel"><Table mobileCards rows={coupons} getKey={item => item.id} empty="No coupons yet" columns={[
      { title: 'Coupon name', cell: item => item.name },
      { title: 'Coupon code', cell: item => <strong>{item.code}</strong> },
      { title: 'Discount', cell: item => item.kind === 'percentage' ? item.value + '%' : money(item.value) },
      { title: 'Status', cell: item => <Badge tone={item.active ? 'green' : 'gray'}>{item.active ? 'Active' : 'Inactive'}</Badge> },
      { title: 'Actions', cell: item => <button type="button" className="link-btn" onClick={() => setEditing(item)}>{t('Edit')}</button> },
    ]}/></section>
    {editing && <Dialog title={coupon ? 'Edit coupon' : 'Create coupon'} close={() => setEditing(undefined)}>
      <DataForm schema={couponSchema} initial={{
        name: coupon?.name ?? '', code: coupon?.code ?? '', kind: coupon?.kind ?? 'percentage',
        value: coupon?.value ?? 10, active: coupon?.active ?? true,
      }} fields={[
        { name: 'name', label: 'Coupon name' },
        { name: 'code', label: 'Coupon code', autoComplete: 'off' },
        { name: 'kind', label: 'Discount type', type: 'select', options: [
          { value: 'percentage', label: 'Percentage (%)' }, { value: 'fixed', label: 'Fixed amount (₹)' },
        ] },
        { name: 'value', label: 'Discount amount', type: 'number' },
        { name: 'active', label: 'Coupon is active', type: 'checkbox', wide: true },
      ]} label="Save coupon" submit={async values => {
        const problem = await groceryApi.saveCoupon(tenant.id, values, coupon?.id)
        if (problem) return problem
        setEditing(undefined)
        toast('Coupon saved')
      }}/>
    </Dialog>}
  </>
}
