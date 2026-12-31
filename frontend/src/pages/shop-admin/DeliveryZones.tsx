import { useState } from 'react'
import { Badge, Dialog, Problem } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { deliveryKey } from '../../services/commerce'
import { groceryApi } from '../../services/groceryApi'
import { toast } from '../../hooks/useApp'
import type { DeliveryRule, Tenant } from '../../types/domain'
import { money } from '../../utils/format'
import { deliveryZoneSchema } from '../../validations/forms'

export function DeliveryZones({ tenant }: { tenant: Tenant }) {
  const [editing, setEditing] = useState<DeliveryRule | 'new'>()
  const [deleting, setDeleting] = useState<DeliveryRule>()
  const [problem, setProblem] = useState('')
  const update = (original: DeliveryRule | undefined, values?: DeliveryRule) =>
    groceryApi.updateDeliveryZone(tenant.id, original && deliveryKey(original), values)

  return <section className="panel editor-panel" aria-labelledby="delivery-zones-heading">
    <div className="between">
      <h2 id="delivery-zones-heading">Delivery zones</h2>
      <button className="btn primary" onClick={() => setEditing('new')}>Add zone</button>
    </div>
    {!tenant.deliveryRules?.length && !!tenant.deliveryAreas?.length &&
      <p className="muted">Add the city and PIN for each previous delivery area: {tenant.deliveryAreas.join(', ')}.</p>}
    <Table mobileCards rows={tenant.deliveryRules ?? []} getKey={deliveryKey} empty="No delivery zones configured" columns={[
      { title: 'Area', cell: zone => zone.area },
      { title: 'City', cell: zone => zone.city },
      { title: 'PIN code', cell: zone => zone.pin },
      { title: 'Delivery', cell: zone => money(zone.delivery) },
      { title: 'Minimum order', cell: zone => money(zone.minimum) },
      { title: 'Status', cell: zone => <Badge tone={zone.active === false ? 'gray' : 'green'}>{zone.active === false ? 'Inactive' : 'Active'}</Badge> },
      { title: 'Actions', cell: zone => <div className="row">
        <button className="link-btn" onClick={() => setEditing(zone)}>Edit</button>
        <button className="link-btn" onClick={async () => {
          const error = await update(zone, { ...zone, active: zone.active === false })
          toast(error || 'Delivery zone updated', error ? 'error' : undefined)
        }}>{zone.active === false ? 'Activate' : 'Deactivate'}</button>
        <button className="link-btn danger-text" onClick={() => { setProblem(''); setDeleting(zone) }}>Delete</button>
      </div> },
    ]}/>
    {editing && <Dialog title={editing === 'new' ? 'Add delivery zone' : 'Edit delivery zone'} close={() => setEditing(undefined)}>
      <DataForm schema={deliveryZoneSchema} initial={editing === 'new'
        ? { area: '', city: '', pin: '', delivery: 0, minimum: 0, active: true }
        : { ...editing, active: editing.active !== false }}
        fields={[
          { name: 'area', label: 'Area' }, { name: 'city', label: 'City' }, { name: 'pin', label: 'PIN code' },
          { name: 'delivery', label: 'Delivery charge', type: 'number' },
          { name: 'minimum', label: 'Minimum order', type: 'number' },
          { name: 'active', label: 'Zone is active', type: 'checkbox' },
        ]} label="Save zone" submit={async values => {
          const error = await update(editing === 'new' ? undefined : editing, values)
          if (error) return error
          setEditing(undefined)
          toast('Delivery zone saved')
        }}/>
    </Dialog>}
    {deleting && <Dialog title="Delete delivery zone?" close={() => setDeleting(undefined)}>
      <p>{deleting.area}, {deleting.city}, {deleting.pin}</p><Problem>{problem}</Problem>
      <button className="btn danger" onClick={async () => {
        const error = await update(deleting)
        if (error) { setProblem(error); return }
        setDeleting(undefined)
        toast('Delivery zone deleted', 'destructive')
      }}>Delete zone</button>
    </Dialog>}
  </section>
}
