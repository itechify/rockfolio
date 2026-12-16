import { Bookmark, ChevronRight, CircleCheck, ListFilter } from 'lucide-react'
import { channel, channels } from './catalog'
import { pasteLink } from './Devices'
import { isFiltered, type Page, type View } from './view'

/** What to do when nothing is listed. */
export function Empty({
  view,
  none,
  update,
  reset,
  toResults,
  navigate,
  say,
  correction,
  wider,
  elsewhere,
  there,
}: {
  view: View
  /** Nothing is saved at all. */
  none: boolean
  update: (patch: Partial<View>) => void
  reset: () => void
  toResults: () => void
  navigate: (to: Page) => void
  say: (text: string) => void
  /** A search that would find something. */
  correction: string
  /** How many climbs match outside the open place, and on the other channel. */
  wider: number
  elsewhere: number
  /** The same search on the other channel. */
  there: string
}) {
  const { page, show: part, list: shared } = view
  const tracked = page === 'Saved' && !shared
  const here = view.scope ? ' here' : ''
  const other = channels.find((profile) => profile !== channel)!
  return (
    <div className="empty">
      {page === 'Saved' && none && !shared ? (
        <>
          <Bookmark />
          <h2>Save your next climb</h2>
          <p>Use the bookmark beside a climb to keep it here on this device.</p>
          <button onClick={() => navigate('Explore')}>Explore climbs</button>
          <button onClick={() => pasteLink(say)}>Paste a link from another device</button>
        </>
      ) : tracked && part !== 'all' && !isFiltered({ ...view, scope: null }) ? (
        <>
          <CircleCheck />
          <h2>
            {part === 'sent' ? 'Nothing sent' + here + ' yet' : 'Every saved climb' + here + ' is sent'}
          </h2>
          <p>
            {part === 'sent'
              ? 'Choose the check beside a saved climb once you’ve done it.'
              : 'Save another climb to plan what’s next.'}
          </p>
          <button
            onClick={() => {
              update({ show: 'all' })
              toResults()
            }}
          >
            Show all saved climbs{here}
          </button>
        </>
      ) : (
        <>
          <ListFilter />
          <h2>No matching climbs</h2>
          {correction ? (
            <p>
              Did you mean{' '}
              <button
                onClick={() => {
                  update({ q: correction })
                  toResults()
                }}
              >
                {correction}
              </button>
              ?
            </p>
          ) : (
            <p>Try a different area, name or grade.</p>
          )}
          {wider > 0 && (
            <button
              onClick={() => {
                update({ scope: null })
                toResults()
              }}
            >
              Search everywhere
            </button>
          )}
          {elsewhere > 0 && (
            <a className="elsewhere" href={there}>
              <img src={other.avatar} alt="" />
              <span>
                {elsewhere.toLocaleString('en-US')} by {other.name}
              </span>
              <ChevronRight size={16} />
            </a>
          )}
          <button onClick={reset}>Clear filters</button>
        </>
      )}
    </div>
  )
}
