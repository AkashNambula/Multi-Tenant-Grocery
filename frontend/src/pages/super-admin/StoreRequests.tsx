import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Badge, Dialog, Empty, PageHead, Pager, Problem } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'
import { Table } from '../../components/tables/Table'
import { useTenantSite } from '../../context/TenantSite'
import { toast } from '../../hooks/useApp'
import { api } from '../../services/apiClient'
import { suggestStoreSlug } from '../../services/tenantResolver'
import { joinRoute } from '../../services/tenantUrls'
import { errorMessage, refreshWorkspace } from '../../services/workspace'
import { dateLabel } from '../../utils/format'
import { required } from '../../validations/forms'

const scope = { role: 'super-admin' } as const
const statuses = ['pending', 'approved', 'rejected'] as const
type Status = typeof statuses[number]
type StoreRequest = {
  id: string; owner: string; storeName: string; email: string; phone: string; location: string; message: string
  status: Status; reason: string | null; storeId: string | null; createdAt: string; reviewedAt: string | null
}
const labels = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' } as const

export function StoreRequests() {
  const { superBase } = useTenantSite()
  const [status, setStatus] = useState<Status>('pending')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ items: StoreRequest[]; total: number }>()
  const [error, setError] = useState('')
  const [review, setReview] = useState<StoreRequest>()
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved')

  useEffect(() => {
    let active = true
    setError('')
    setResult(undefined)
    api<{ items: StoreRequest[]; total: number }>('/platform/store-requests?status=' + status + '&page=' + page, { scope })
      .then(data => { if (active) setResult(data) }, failure => { if (active) setError(errorMessage(failure)) })
    return () => { active = false }
  }, [status, page, revision])

  const schema = decision === 'approved'
    ? z.object({ reason: required.max(200), slug: required.max(63), username: required.max(120) })
    : z.object({ reason: required.max(200) })

  return <><PageHead title="Store requests"/>
    <div className="row store-request-filters" aria-label="Request status">
      {statuses.map(item => <button key={item} type="button" className={'btn ' + (item === status ? 'primary' : 'secondary')}
        aria-pressed={item === status} onClick={() => { setPage(1); setStatus(item) }}>{labels[item]}</button>)}
    </div>
    {error ? <><Problem>{error}</Problem><button className="btn secondary" onClick={() => setRevision(value => value + 1)}>Retry</button></>
      : !result ? <p role="status" className="loading">Loading store requests…</p>
      : !result.items.length ? <Empty title={'No ' + status + ' requests'}/>
      : <section className="panel">
        <Table mobileCards rows={result.items} getKey={row => row.id} empty="No store requests" columns={[
          { title: 'Store', cell: row => <strong>{row.storeName}</strong> },
          { title: 'Owner', cell: row => row.owner },
          { title: 'Location', cell: row => row.location },
          { title: 'Submitted', cell: row => dateLabel(row.createdAt) },
          { title: 'Status', cell: row => <Badge tone={row.status === 'approved' ? 'green' : row.status === 'rejected' ? 'red' : 'amber'}>{labels[row.status]}</Badge> },
          { title: 'Actions', cell: row => <button type="button" className="link-btn" onClick={() => { setDecision('approved'); setReview(row) }}>
            {row.status === 'pending' ? 'Review request' : 'View request'}</button> },
        ]}/>
        <Pager page={page} count={result.total} size={20} setPage={setPage}/>
      </section>}
    {review && <Dialog title={review.storeName} close={() => setReview(undefined)}>
      <dl className="details-grid">{Object.entries({
        Owner: review.owner, Email: review.email, Phone: review.phone, Location: review.location,
        ...(review.message ? { Message: review.message } : {}), ...(review.reason ? { Reason: review.reason } : {}),
      }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {review.storeId && <Link className="btn secondary" to={joinRoute(superBase, 'stores/' + review.storeId)}>Open store record</Link>}
      {review.status === 'pending' && <>
        <div className="row store-request-filters">
          <button className={'btn ' + (decision === 'approved' ? 'primary' : 'secondary')} type="button" aria-pressed={decision === 'approved'}
            onClick={() => setDecision('approved')}>Approve</button>
          <button className={'btn ' + (decision === 'rejected' ? 'danger' : 'secondary')} type="button" aria-pressed={decision === 'rejected'}
            onClick={() => setDecision('rejected')}>Reject</button>
        </div>
        <DataForm key={decision} schema={schema}
          initial={{ slug: suggestStoreSlug(review.storeName), username: suggestStoreSlug(review.storeName) + '.admin', reason: '' }}
          fields={[...(decision === 'approved' ? [{ name: 'slug', label: 'Store slug' }, { name: 'username', label: 'Shop Admin username' }] : []),
            { name: 'reason', label: 'Reason', type: 'textarea', wide: true }]}
          label={decision === 'approved' ? 'Approve and create store' : 'Reject request'}
          submit={async values => {
            try {
              await api('/platform/store-requests/' + review.id + '/decision', { method: 'POST', body: { ...values, status: decision }, scope })
              if (decision === 'approved') await refreshWorkspace()
              toast(decision === 'approved' ? 'Store approved' : 'Store request rejected', decision === 'approved' ? 'success' : 'destructive')
              setReview(undefined)
              setPage(1)
              setRevision(value => value + 1)
            } catch (failure) { return errorMessage(failure) }
          }}/>
      </>}
    </Dialog>}
  </>
}
