import { useState, type ComponentProps } from 'react'
import { ImageOff } from 'lucide-react'

/** Keep the original image mounted so watchPhotos can retry it when the signal returns. */
export function Photo(props: ComponentProps<'img'>) {
  const [missing, setMissing] = useState(false)
  return (
    <>
      <img
        {...props}
        alt=""
        onError={() => setMissing(true)}
        onLoad={() => setMissing(false)}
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
