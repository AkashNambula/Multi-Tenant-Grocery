import { z } from 'zod'

export const reviewPhotoLimit = 3
export const reviewTextLimit = 1000

export const reviewSchema = z.object({
  rating: z.number().int().min(1, 'Choose a star rating.').max(5, 'Choose a star rating.'),
  text: z.string().trim().min(1, 'Write a review before submitting.').max(reviewTextLimit),
  images: z.array(z.string().regex(/^\/api\/media\/[a-zA-Z0-9_-]{1,80}\/[a-f0-9]{32}$/i, 'Choose photos using the upload field.')).max(reviewPhotoLimit),
})

export type ReviewInput = z.input<typeof reviewSchema>
