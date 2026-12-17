import { useState, type ComponentProps } from 'react'
import { ImageOff } from 'lucide-react'

/** Keep the original image mounted so watchPhotos can retry it when the signal returns. */
export function Photo({
  fallback,
  alt = '',
  onLoad,
  ...props
}: ComponentProps<'img'> & { fallback?: string }) {
  const [missing, setMissing] = useState(false)
  return (
    <>
      <img
        {...props}
        alt={alt}
        onError={({ currentTarget: img }) => {
          if (fallback && img.getAttribute('src') !== fallback) img.src = fallback
          else setMissing(true)
        }}
        onLoad={(event) => {
          setMissing(false)
          onLoad?.(event)
        }}
        hidden={missing}
      />
      {missing && (
        <span className="missing-photo" aria-hidden="true">
          <ImageOff size={20} />
        </span>
      )}
    </>
  )
}
