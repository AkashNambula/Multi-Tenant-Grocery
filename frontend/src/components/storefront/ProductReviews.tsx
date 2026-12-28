import { useState } from 'react'
import { Star } from 'lucide-react'
import type { ProductReview } from '../../types/domain'
import { dateLabel } from '../../utils/format'
import { useLanguage, useTranslation } from '../common/Language'
import { StoredImage } from '../common/StoredImage'
import { Badge, Dialog, Pager } from '../common/ui'

export function RatingStars({ rating }: { rating: number }) {
  const t = useTranslation()
  return <span className="review-stars" role="img" aria-label={t('{rating} out of 5 stars', { rating })}>
    {[1, 2, 3, 4, 5].map(value => <Star key={value} size={17} aria-hidden="true" fill={value <= Math.round(rating) ? 'currentColor' : 'none'}/>)}
  </span>
}

export function ProductReviews({ reviews, sample }: { reviews: ProductReview[]; sample?: { rating: number; text: string } }) {
  const t = useTranslation()
  const locale = useLanguage() === 'te' ? 'te-IN' : 'en-IN'
  const [page, setPage] = useState(1)
  const [photo, setPhoto] = useState<{ reference: string; label: string }>()
  const size = 6
  const current = Math.min(page, Math.max(1, Math.ceil(reviews.length / size)))
  const visible = [...reviews].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice((current - 1) * size, current * size)
  return <section id="product-reviews" className="panel product-reviews" aria-labelledby="product-reviews-title">
    <h2 id="product-reviews-title">{t('Ratings and reviews')}</h2>
    {!visible.length && (sample ? <div className="sample-review">
      <div className="row"><Badge tone="gray">{t('Demo review')}</Badge><RatingStars rating={sample.rating}/></div>
      <p>{sample.text}</p>
    </div> : <p className="muted">{t('No reviews yet.')}</p>)}
    {visible.map(review => <article className="product-review" key={review.id}>
      <div className="row">
        <strong>{review.authorName}</strong>
        <Badge>{t('Verified purchase')}</Badge>
        <time className="muted" dateTime={review.updatedAt}>{dateLabel(review.updatedAt, locale)}</time>
      </div>
      <RatingStars rating={review.rating}/>
      <p className="review-text">{review.text}</p>
      {review.images.length > 0 && <div className="row review-photos">
        {review.images.map((reference, index) => {
          const label = t('Review photo {number}', { number: index + 1 })
          return <button key={reference} type="button" className="review-photo" onClick={() => setPhoto({ reference, label })}>
            <StoredImage reference={reference} alt={label} loading="lazy"/>
          </button>
        })}
      </div>}
    </article>)}
    <Pager page={current} size={size} count={reviews.length} setPage={setPage}/>
    {photo && <Dialog title={t('Review photo')} close={() => setPhoto(undefined)}>
      <StoredImage className="review-photo-large" reference={photo.reference} alt={photo.label}/>
    </Dialog>}
  </section>
}
