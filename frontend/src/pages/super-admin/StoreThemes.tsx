import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, PageHead, Problem } from '../../components/common/ui'
import { StoreThemePicker, ThemeActions } from '../../components/forms/StoreThemePicker'
import { storeThemeId, type StoreThemeId } from '../../constants/storeThemes'
import { toast, useDb } from '../../hooks/useApp'
import { groceryApi } from '../../services/groceryApi'
import type { Tenant } from '../../types/domain'

export function StoreThemes() {
  const { tenants } = useDb()
  const [params, setParams] = useSearchParams()
  const tenant = tenants.find(item => item.id === params.get('store')) ?? tenants[0]
  const current = storeThemeId(tenant?.theme)
  return <><PageHead title="Store themes" detail="Set the colors for a storefront and its Shop Admin portal."/>
    {!tenant ? <Empty title="No stores yet"/> : <section className="panel themes-panel">
      <label className="field themes-store"><span>Store</span>
        <select aria-label="Store" value={tenant.id} onChange={event => setParams({ store: event.target.value }, { replace: true })}>
          {tenants.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <ThemeEditor key={tenant.id + ':' + current} tenant={tenant} current={current}/>
    </section>}
  </>
}

function ThemeEditor({ tenant, current }: { tenant: Tenant; current: StoreThemeId }) {
  const [draft, setDraft] = useState(current)
  const [problem, setProblem] = useState('')
  const previous = tenant.previousTheme
  async function save(next: StoreThemeId | 'undo') {
    const error = await groceryApi.changeStoreTheme(tenant.id, current, next)
    setProblem(error)
    if (!error) toast(next === 'undo' ? 'Previous theme restored' : 'Store theme saved')
  }
  return <>
    <StoreThemePicker value={draft} change={value => { setDraft(value); setProblem('') }}>
      <ThemeActions current={current} draft={draft} previous={previous} save={() => save(draft)}
        cancel={() => { setDraft(current); setProblem('') }} undo={() => save('undo')}/>
    </StoreThemePicker>
    <Problem>{problem}</Problem>
  </>
}
