import { useState } from 'react'
import { Star } from 'lucide-react'
import { useCatalogText, useTranslation } from '../../components/common/Language'
import { Badge, Dialog, Problem } from '../../components/common/ui'
import { ImagePicker } from '../../components/forms/Fields'
import { toast, useDb } from '../../hooks/useApp'
import { groceryApi } from '../../services/groceryApi'
import { reviewPhotoLimit, reviewTextLimit } from '../../services/reviews'
import type { Order, OrderItem, ProductReview } from '../../types/domain'

export function OrderReviews({ order }: { order: Order }) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const db = useDb()
  const [editing, setEditing] = useState<OrderItem>()
  const products = [...new Map(order.items.map(item => [item.productId, item])).values()]
  const reviews = db.reviews?.filter(item => item.tenantId === order.tenantId && item.customerId === order.customerId) ?? []
  return <section className="panel order-reviews">
    <h2>{t('Review your items')}</h2>
    <div className="list-lines">{products.map(item => {
      const review = reviews.find(candidate => candidate.productId === item.productId)
      return <div className="row between" key={item.productId}>
        <div className="row"><strong>{name(item)}</strong>{review && <Badge>{t('Reviewed')}</Badge>}</div>
        <button type="button" className="btn secondary" onClick={() => setEditing(item)}>
          {t(review ? 'Edit review' : 'Write review')}
        </button>
      </div>
    })}</div>
    {editing && <ReviewEditor key={editing.productId} item={editing} order={order} existing={reviews.find(item => item.productId === editing.productId)}
      close={() => setEditing(undefined)}/>}
  </section>
}

function ReviewEditor({ item, order, existing, close }: {
  item: OrderItem; order: Order; existing?: ProductReview; close: () => void
}) {
  const t = useTranslation()
  const { name } = useCatalogText()
  const [rating, setRating] = useState(existing?.rating ?? 0)
  const [text, setText] = useState(existing?.text ?? '')
  const [images, setImages] = useState<string[]>(existing?.images ?? [])
  const [problem, setProblem] = useState('')
  return <Dialog title={t(existing ? 'Edit review' : 'Write review')} close={close}>
    <p><strong>{name(item)}</strong></p>
    <form className="review-form" onSubmit={async event => {
      event.preventDefault()
      if (event.currentTarget.querySelector('[aria-busy="true"]')) {
        setProblem('Wait for the image upload to finish before saving.')
        return
      }
      const error = await groceryApi.saveProductReview(order.tenantId, order.id, item.productId, { rating, text, images })
      if (error) { setProblem(error); return }
      toast('Review saved')
      close()
    }}>
      <fieldset className="review-rating">
        <legend>{t('Your rating')}</legend>
        <div className="row">{[1, 2, 3, 4, 5].map(value =>
          <label key={value} className="review-rating-option">
            <input className="sr-only" type="radio" name="rating" value={value} checked={rating === value}
              aria-label={t(value === 1 ? '1 star' : '{count} stars', { count: value })} onChange={() => setRating(value)}/>
            <Star size={28} aria-hidden="true" fill={value <= rating ? 'currentColor' : 'none'}/>
          </label>)}</div>
      </fieldset>
      <label className="field"><span>{t('Your review')}</span><textarea rows={4} value={text} maxLength={reviewTextLimit} onChange={event => setText(event.target.value)}/></label>
      <ImagePicker target={{ tenantId: order.tenantId, purpose: "review" }} label="Review photos (optional)" multiple maxImages={reviewPhotoLimit} values={images} change={setImages}/>
      <p className="muted">{t('Your name, review and photos are shown on the product page.')}</p>
      <Problem>{problem}</Problem>
      <button type="submit" className="btn primary">{t('Save review')}</button>
    </form>
  </Dialog>
}
