import { useEffect, useRef, useState, type RefObject } from 'react'
import { Columns2 } from 'lucide-react'
import { channel, channels, climbs, idsOf, type Climb } from './catalog'
import { overlaps, type Crux } from './crux'
import { cueHome, shelfOf, toggleSaved, writeCrux, type useMarks } from './marks'
import { detachPeer } from './angles'
import { connect } from './players'
import { useScout } from './scout'

export function useAngles(
  c: Climb,
  cruxes: Crux[],
  saved: boolean,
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
  const [deleteError, setDeleteError] = useState<Climb>()
  function eligible(item: Crux) {
    if (!c.timed || !overlaps(c, item) || scout.still.has(c.videoId)) return false
    const link = item.angle
    if (!link) return partners.length > 0
    // A chapter may overlap the cue but the link belongs to the chapter it was made on.
    return (
      link.owner === c.id &&
      !scout.still.has(link.climb.split('~')[0]) &&
      channels.some((p) => p !== channel && p.key === link.channel && idsOf(p)?.has(link.climb))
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
          {item.angle ? 'View paired move' : 'Pair this move'}
        </button>
        {failed === item.id && <p role="alert">Comparison unavailable. Reconnect and try again.</p>}
      </>
    )
  }
  const move = open?.c === c && cruxes.find((item) => item.id === open.id)
  const dialog = open && move && eligible(move) && (
    <open.Dialog {...{ c, move, partners, keep }} close={() => setOpen(undefined)} />
  )
  /** The crux that saved this climb. Deleting it at once takes the save back, unless more was added. */
  const saver = useRef<{ crux: string; climb: string }>(undefined)
  useEffect(() => {
    if (!saved && saver.current?.climb === c.id) saver.current = undefined
  }, [saved])
  function change(item: Crux, remove = false) {
    setDeleteError(undefined)
    keep((own) => {
      if (remove) {
        const current = own.cruxes?.[c.videoId]?.find((m) => m.id === item.id)
        const link = current?.angle
        const owner =
          link && climbs.find((other) => other.id === link.owner && other.videoId === c.videoId)
        const peer = link && channels.find((p) => p.key === link.channel && idsOf(p)?.has(link.climb))
        if (current && owner && peer) {
          const shelf = shelfOf(peer)
          const other = shelf.read()
          try {
            shelf.writeAngle(other, detachPeer({ channel, climb: owner, move: current }, peer, other))
          } catch {
            setDeleteError(c)
            return own
          }
        }
      }
      const next = writeCrux(own, c, item, remove)
      const home = cueHome(c, item).id
      if (!remove && !own.saved.includes(home)) saver.current = { crux: item.id, climb: home }
      const by = saver.current?.crux === item.id ? saver.current.climb : ''
      const alone = !own.notes[by] && !next.cruxes?.[c.videoId]
      return remove && alone && next.saved.includes(by) ? toggleSaved(next, by) : next
    })
  }
  return { angle, dialog, change, deleteFailed: deleteError === c }
}
