import { useEffect, useState, useSyncExternalStore } from 'react'
import { api } from '../../services/apiClient'
import { errorMessage } from '../../services/workspace'

export type Category = { id: string; name: string; image: string }
export type Product = { id: string; name: string; category: string; pack: string; price: number; stock: number; image: string }
export type Catalog = { name: string; categories: Category[]; products: Product[] }
export type Dashboard = Catalog & {
  customers: { id: string; name: string }[]
  orders: { id: string; customerId: string; status: string; total: number }[]
}

export function usePublicData<T>(path: string) {
  const [result, setResult] = useState<{ data?: T; error?: string }>({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setResult({})
    api<T>(path, { credentials: 'omit' }).then(data => {
      if (active) setResult({ data })
    }, error => {
      if (active) setResult({ error: errorMessage(error) })
    })
    return () => { active = false }
  }, [path, attempt])
  return { ...result, retry: () => setAttempt(value => value + 1) }
}

export const demoImage = (path: string) => import.meta.env.BASE_URL + path.slice(1)

type DemoState = { products: Record<string, Product>; cart: Record<string, number>; saved: Set<string> }
const initial: DemoState = { products: {}, cart: {}, saved: new Set() }
let state = initial
const listeners = new Set<() => void>()

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => { listeners.delete(notify) }
}

function update(next: DemoState) {
  state = next
  listeners.forEach(notify => notify())
}

// Shared only by the demo routes in this tab. A reload starts with the published sample data.
export const useDemoState = () => useSyncExternalStore(subscribe, () => state)

export function setQuantity(product: Product, quantity: number) {
  const cart = { ...state.cart }
  const stock = (state.products[product.id] ?? product).stock
  if (quantity > 0 && stock > 0) cart[product.id] = Math.min(quantity, stock)
  else delete cart[product.id]
  update({ ...state, cart })
}

export function toggleSaved(id: string) {
  const saved = new Set(state.saved)
  if (saved.has(id)) saved.delete(id)
  else saved.add(id)
  update({ ...state, saved })
}

export function saveDemoProduct(product: Product) {
  const cart = { ...state.cart }
  if (cart[product.id] && product.stock === 0) delete cart[product.id]
  else if (cart[product.id]) cart[product.id] = Math.min(cart[product.id], product.stock)
  update({ ...state, products: { ...state.products, [product.id]: product }, cart })
}
