import { useState, type RefObject } from 'react'
import { Columns2 } from 'lucide-react'
import { channel, channels, catalogInfo, type Climb } from './catalog'
import { overlaps, type Crux } from './crux'
import type { useMarks } from './marks'
import { connect } from './players'
import { useScout } from './scout'

export function useAngles(
  c: Climb,
  cruxes: Crux[],
  keep: ReturnType<typeof useMarks>['keep'],
  frame: RefObject<HTMLIFrameElement | null>,
) {
  const scout = useScout()
  const partners = scout.partners(c)
  const [open, setOpen] = useState<{
    c: Climb
    id: string
    Dialog: typeof import('./AnotherAngle').default
  }>()
  const [failed, setFailed] = useState('')
  function eligible(item: Crux) {
    if (!c.timed || !overlaps(c, item) || scout.still.has(c.videoId)) return false
    const link = item.angle
    if (!link) return partners.length > 0
    // A chapter may overlap the cue but the link belongs to the chapter it was made on.
    return (
      link.owner === c.id &&
      !scout.still.has(link.climb.split('~')[0]) &&
      channels.some(
        (p) => p !== channel && p.key === link.channel && catalogInfo[p.key].ids.includes(link.climb),
      )
    )
  }
  async function show(id: string) {
    setFailed('')
    try {
      const { default: Dialog } = await import('./AnotherAngle')
      if (frame.current)
        void connect(frame.current)
          .then((player) => player.pauseVideo())
          .catch(() => {})
      setOpen({ c, id, Dialog })
    } catch {
      setFailed(id)
    }
  }
  function angle(item: Crux) {
    if (!eligible(item)) return null
    return (
      <>
        <button className="tertiary cue-angle" onClick={() => show(item.id)}>
          <Columns2 size={16} />
          {item.angle ? '2 angles' : 'Pair with another angle'}
        </button>
        {failed === item.id && <p role="alert">Comparison unavailable. Reconnect and try again.</p>}
      </>
    )
  }
  const move = open?.c === c && cruxes.find((item) => item.id === open.id)
  const dialog = open && move && eligible(move) && (
    <open.Dialog {...{ c, move, partners, keep }} close={() => setOpen(undefined)} />
  )
  return { angle, dialog }
}
