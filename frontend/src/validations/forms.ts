import { z } from 'zod'
export const required = z.string().trim().min(1, 'This field is required.')
export const email = z.email('Enter a valid email address.').trim()
export const customerEmail = required.pipe(email)
export const mobile = z.string().trim().regex(/^\d{10}$/, 'Enter a 10-digit mobile number.')
export const pin = z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code.')
export const password = z.string().min(8, 'Use at least 8 characters.')
export const whole = z.number('Enter a whole number.').int().min(0, 'Use a nonnegative number.')
export const amount = z.number('Enter an amount.').min(0, 'Use a nonnegative amount.').max(1000000)
export const deliveryZoneSchema = z.object({ area: required, city: required, pin, delivery: amount, minimum: amount, active: z.boolean() })
export const addressSchema = z.object({ house: required, street: required, landmark: z.string().trim(), area: required, city: required, state: required, pin })
export const addressFields = [
  { name: 'house', label: 'House or flat number' }, { name: 'street', label: 'Street' }, { name: 'landmark', label: 'Landmark (optional)' },
  { name: 'area', label: 'Area' }, { name: 'city', label: 'City' }, { name: 'state', label: 'State' }, { name: 'pin', label: 'PIN code' },
]
export const blankAddress = { house: '', street: '', landmark: '', area: '', city: '', state: '', pin: '' }
