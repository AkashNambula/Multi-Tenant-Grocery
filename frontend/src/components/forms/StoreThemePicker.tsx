import { useId, type ReactNode } from 'react'
import { Boxes, ClipboardList, LayoutDashboard, ShoppingBasket, Undo2 } from 'lucide-react'
import { storeThemes, storeThemeStyle, type StoreThemeId } from '../../constants/storeThemes'

export function StoreThemePicker({ value, change, children }: { value: StoreThemeId; change: (value: StoreThemeId) => void; children?: ReactNode }) {
  const group = useId()
  return <fieldset className="theme-picker">
    <legend>Color palette</legend>
    <div className="theme-options">
      {(Object.keys(storeThemes) as StoreThemeId[]).map(id => {
        const palette = storeThemes[id]
        return <label className="theme-option" key={id}>
          <span className="theme-swatches" aria-hidden="true">
            {[palette.ink, palette.accent, palette.tint, palette.soft, palette.surface].map(color =>
              <span key={color} style={{ backgroundColor: color }}/>,
            )}
          </span>
          <span className="theme-option-label"><span>{palette.name}</span>
            <input type="radio" name={group} checked={value === id} onChange={() => change(id)}/>
          </span>
        </label>
      })}
    </div>
    {children}
    <div className="theme-previews" style={storeThemeStyle(value)}>
      <figure><figcaption>Storefront preview</figcaption><div className="theme-sample">
        <div className="sample-header"><ShoppingBasket size={16} aria-hidden="true"/> Your grocery store</div>
        <div className="sample-nav">Home <span>Products</span><span>Offers</span></div>
        <div className="sample-store">
          <div><strong>Fresh groceries</strong><span className="sample-cta">Shop now</span></div>
          <img src="/demo-products/grains-0.webp" alt="" width="96" height="96"/>
        </div>
      </div></figure>
      <figure><figcaption>Shop Admin preview</figcaption><div className="theme-sample sample-admin">
        <div className="sample-sidebar">
          <span><LayoutDashboard size={14} aria-hidden="true"/> Dashboard</span>
          <span><ClipboardList size={14} aria-hidden="true"/> Orders</span>
          <span><Boxes size={14} aria-hidden="true"/> Inventory</span>
        </div>
        <div className="sample-dashboard"><strong>Store operations</strong><div className="sample-tiles"><span>Open orders</span><span>Stock alerts</span></div></div>
      </div></figure>
    </div>
  </fieldset>
}

export function ThemeActions({ current, draft, previous, save, cancel, undo }: {
  current: StoreThemeId; draft: StoreThemeId; previous?: StoreThemeId
  save: () => void; cancel: () => void; undo: () => void
}) {
  const dirty = draft !== current
  return <div className="theme-actions">
    <div className="row">
      <button type="button" className="btn primary" disabled={!dirty} onClick={save}>Save theme</button>
      <button type="button" className="btn secondary" disabled={!dirty} onClick={cancel}>Cancel</button>
      <button type="button" className="btn secondary" disabled={!previous || dirty} onClick={undo}>
        <Undo2 size={16} aria-hidden="true"/> Undo last change
      </button>
    </div>
    <p className="muted" aria-live="polite">{dirty ? 'Previewing' : 'Selected theme'} <strong>{storeThemes[draft].name}</strong>
      {dirty && ' · Save theme to keep this choice.'}</p>
  </div>
}
