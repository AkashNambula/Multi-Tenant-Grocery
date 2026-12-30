import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { storedImageUrl } from '../../services/images'

type ImageProps = Omit<ComponentPropsWithoutRef<'img'>, 'src'> & { reference: string; fallback?: ReactNode }
export function StoredImage({ reference, fallback = null, ...props }: ImageProps) {
  return reference ? <img {...props} src={storedImageUrl(reference)}/> : fallback
}
