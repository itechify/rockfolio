import { useEffect, useState, type ReactNode } from 'react'

const desktop =
  '(min-width: 781px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

/** Keep the local photo underneath. Only mount the extra images after a deliberate hover. */
export function Flipbook({
  videoId,
  children,
  still,
}: {
  videoId: string
  children: ReactNode
  still: boolean
}) {
  const [hovered, hover] = useState(false)
  return (
    <span
      className="flipbook"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch' && matchMedia(desktop).matches) hover(true)
      }}
      onPointerLeave={() => hover(false)}
      onPointerCancel={() => hover(false)}
    >
      {children}
      {!still && hovered && <Frames key={videoId} videoId={videoId} />}
    </span>
  )
}

function Frames({ videoId }: { videoId: string }) {
  const [loading, start] = useState(false)
  const [loaded, count] = useState(0)
  const [failed, fail] = useState(false)
  useEffect(() => {
    const media = matchMedia(desktop)
    const stop = () => fail(true)
    media.addEventListener('change', stop)
    const timer = setTimeout(() => start(true), 350)
    return () => {
      clearTimeout(timer)
      media.removeEventListener('change', stop)
    }
  }, [])
  if (!loading || failed) return null
  return (
    <span className="frames" aria-hidden="true" hidden={loaded !== 3}>
      {[1, 2, 3].map((n) => (
        <img
          key={n}
          src={`https://i.ytimg.com/vi/${videoId}/${n}.jpg`}
          alt=""
          onLoad={() => count((total) => total + 1)}
          onError={() => fail(true)}
        />
      ))}
    </span>
  )
}
