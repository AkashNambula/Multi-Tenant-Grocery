import { useId, useRef, useState } from 'react'
import { Check, MapPin, Search, X } from 'lucide-react'
import { Dialog, Problem } from '../common/ui'
import { useTranslation } from '../common/Language'
import { activeDeliveryZones, deliveryKey, deliveryUnavailable } from '../../services/commerce'
import { saveDeliveryArea } from '../../services/persistence'
import type { DeliveryRule, Tenant } from '../../types/domain'
import { money } from '../../utils/format'

export function DeliveryZoneDialog({ tenant, current, close }: { tenant: Tenant; current?: DeliveryRule; close: () => void }) {
  const t = useTranslation()
  const fieldId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [choice, setChoice] = useState(current ? deliveryKey(current) : '')
  const [problem, setProblem] = useState('')
  const saved = current && deliveryKey(current)
  const zones = activeDeliveryZones(tenant)
  const terms = query.toLowerCase().split(/[\s,]+/).filter(Boolean)
  const matches = zones.filter(zone => {
    const location = [zone.area, t(zone.area), zone.city, t(zone.city), zone.pin].join(' ').toLowerCase()
    return terms.every(term => location.includes(term))
  })
  const selected = matches.some(zone => deliveryKey(zone) === choice)

  return <Dialog title="Delivery area" close={close}>
    <div className="delivery-picker">
      {zones.length ? <form onSubmit={event => {
        event.preventDefault()
        if (!selected) return
        if (!saveDeliveryArea(tenant.id, choice)) { setProblem('Unable to save your delivery area in this browser.'); return }
        close()
      }}>
        <label className="delivery-search-label" htmlFor={fieldId}>{t('Search by area, city or PIN code')}</label>
        <div className="delivery-search">
          <Search size={19} aria-hidden="true"/>
          <input ref={searchInput} id={fieldId} type="search" autoFocus autoComplete="off" placeholder={t('Enter an area, city or PIN code')}
            value={query} onChange={event => setQuery(event.target.value)}/>
          {query && <button type="button" aria-label={t('Clear search')} onClick={() => {
            setQuery('')
            searchInput.current?.focus()
          }}><X size={18} aria-hidden="true"/></button>}
        </div>
        {matches.length > 0 ? <fieldset className="delivery-zone-list">
          <legend>{t('Delivery zones')}</legend>
          {matches.map(zone => {
            const key = deliveryKey(zone)
            return <label className="delivery-zone" key={key}>
              <input type="radio" name={fieldId} checked={choice === key} onChange={() => { setChoice(key); setProblem('') }}/>
              <MapPin className="delivery-zone-pin" size={19} aria-hidden="true"/>
              <span className="delivery-zone-info">
                <span className="delivery-zone-title">{t(zone.area)}
                  {saved === key && <span className="delivery-zone-current"><Check size={13} aria-hidden="true"/>{t('Current location')}</span>}
                </span>
                <span className="delivery-zone-address">{t(zone.city)}, {zone.pin}</span>
                <span className="delivery-zone-prices">
                  <span>{t('Delivery')} <strong>{zone.delivery ? money(zone.delivery) : t('Free')}</strong></span>
                  <span>{t('Minimum order')} <strong>{money(zone.minimum)}</strong></span>
                </span>
              </span>
            </label>
          })}
        </fieldset> : <p className="delivery-zone-empty" role="status">{t('This store has no delivery zone matching your search. Try another area, city or PIN code.')}</p>}
        <Problem>{problem}</Problem>
        <div className="delivery-picker-footer"><button className="btn primary" type="submit" disabled={!selected}>{t('Save delivery area')}</button></div>
      </form> : <p className="delivery-zone-empty" role="status">{t(deliveryUnavailable)}</p>}
    </div>
  </Dialog>
}
