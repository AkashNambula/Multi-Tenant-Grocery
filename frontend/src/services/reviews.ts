import { z } from 'zod'

export const reviewPhotoLimit = 3
export const reviewTextLimit = 1000

export const reviewSchema = z.object({
  rating: z.number().int().min(1, 'Choose a star rating.').max(5, 'Choose a star rating.'),
  text: z.string().trim().min(1, 'Write a review before submitting.').max(reviewTextLimit),
  images: z.array(z.string().regex(/^idb:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i, 'Choose photos using the upload field.')).max(reviewPhotoLimit),
})

export type ReviewInput = z.input<typeof reviewSchema>
