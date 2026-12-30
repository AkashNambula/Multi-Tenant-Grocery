import { z } from 'zod'
import { validStock } from '../services/commerce'
import { units } from '../types/domain'
import { amount, required } from './forms'

export const variantSchema = z.object({ size: required.refine(value => /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0, 'Enter a positive numeric pack size.'), unit: z.enum(units), mrp: amount, price: amount, stock: z.number() })
  .refine(item => ['Kg', 'Gram', 'Litre', 'Millilitre'].includes(item.unit) || Number.isInteger(Number(item.size)),
    { path: ['size'], message: 'Use a whole number for count-based packs.' })
  .refine(item => item.price <= item.mrp, { path: ['price'], message: 'Selling price cannot exceed MRP.' })
  .refine(item => validStock(item, item.stock), { path: ['stock'], message: 'Use whole packs, or up to three decimal places for a 1 Kg pack.' })
