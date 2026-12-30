import type { Intent } from '../../types/domain'

export type CheckoutDraft = {
  fields: Record<string, string | number | boolean>
  appliedCode: string
}

export type CheckoutAuthState = {
  returnTo: string
  checkoutDraft?: CheckoutDraft
  intent?: Intent & { actionId: string }
}
