import { ShoppingBasket } from 'lucide-react'
import type { Tenant } from '../../types/domain'
import { useCatalogText } from './Language'
import { StoredImage } from './StoredImage'

export function StoreBrand({ tenant, nameClassName }: { tenant: Tenant; nameClassName?: string }) {
  const { name } = useCatalogText()
  return <>
    <StoredImage className="store-logo" reference={tenant.logo} alt="" fallback={<span className="mark"><ShoppingBasket size={21}/></span>}/>
    <span className={nameClassName}>{name(tenant)}</span>
  </>
}
