import { useEffect, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { readImage } from '../../services/images'

type ImageProps = Omit<ComponentPropsWithoutRef<'img'>, 'src'> & { reference: string; fallback?: ReactNode }
export function StoredImage({ reference, fallback = null, ...props }: ImageProps) {
  const [loaded, setLoaded] = useState<{ reference: string; url: string }>()
  useEffect(() => {
    if (!reference.startsWith('idb:')) return
    let disposed = false
    let url = ''
    void readImage(reference).then(blob => {
      if (disposed || !blob) return
      url = URL.createObjectURL(blob)
      setLoaded({ reference, url })
    }).catch(() => {})
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [reference])
  const src = reference.startsWith('idb:') ? loaded?.reference === reference ? loaded.url : '' : reference
  return src ? <img {...props} src={src}/> : fallback
}
