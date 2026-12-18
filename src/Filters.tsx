import type { RefObject } from 'react'
import { Check, Search, SlidersHorizontal, X } from 'lucide-react'
import { allBeta, channel, channels, climbs, otherBeta, rated, ratingName, type Climb } from './catalog'
import { GradeFilter } from './GradeFilter'
import { Dropdown, Options, Rating } from './ui'
import { gradeOrder, isFiltered, type View } from './view'

export const grades = gradeOrder(climbs)
const types = [...new Set(climbs.map((c) => c.type))].sort()
const allRatings = [-1, 4, 3, 2, 1, 0, null].filter(
  (n) => n === -1 || climbs.some((c) => c.rating === n),
)
const matches = climbs.filter(otherBeta)
const partners = channels.filter((p) => matches.some((c) => allBeta(c).some((b) => b.channel === p)))

export function SearchScope({ global, change }: { global: boolean; change: () => void }) {
  return (
    <div className="search-scope" role="group" aria-label="Search in">
      <button aria-pressed={!global} onClick={global ? change : undefined}>
        This channel
      </button>
      <button
        aria-pressed={global}
        aria-haspopup={global ? undefined : 'dialog'}
        onClick={global ? undefined : change}
      >
        All channels
      </button>
    </div>
  )
}

/** The search field and the filters below it. */
export function Filters({
  view,
  update,
  reset,
  toResults,
  expand,
  input,
  anyGrade,
  searchAll,
}: {
  view: View
  update: (patch: Partial<View>) => void
  reset: () => void
  /** Move focus on when the control that had it is about to disappear. */
  toResults: () => void
  /** Make room for the list on a phone. */
  expand: () => void
  input: RefObject<HTMLInputElement | null>
  /** What the other filters leave, to count each grade. */
  anyGrade: Climb[]
  searchAll: () => void
}) {
  const { page, q, grade, rating, type, scope } = view
  const paired = page === 'Compare'
  const ownSaves = page === 'Saved' && !view.list
  const showType = !paired || new Set(matches.map((c) => c.type)).size > 1
  const applied = [rating !== -1 && ratingName(rating), type].filter(Boolean).join(' · ')
  return (
    <div className="filters">
      {paired && (
        <div className="duo">
          <span>
            {[channel, ...partners].map((profile) => (
              <img key={profile.key} src={profile.avatar} alt="" />
            ))}
          </span>
          <p>
            {channel.name} and {partners.length === 1 ? partners[0].name : 'others'} on the same climb
          </p>
        </div>
      )}
      <div className="search">
        <Search size={20} />
        {/* The place sits where its name is searched, so that it needs no row above the list. */}
        {scope && (
          <button
            className="within"
            aria-label={scope.label + ', leave this place'}
            title="Leave this place"
            onClick={() => {
              // Out of one boulder is back to its area.
              update({ scope: scope.kind === 'spot' ? { kind: 'area', label: scope.area } : null })
              toResults()
            }}
          >
            <span>
              <span>{scope.label}</span>
              <X size={14} />
            </span>
          </button>
        )}
        <input
          type="search"
          placeholder={
            scope && scope.kind !== 'climb'
              ? 'Search here'
              : 'Search ' + (ownSaves ? 'saved climbs' : channel.name)
          }
          aria-label={
            'Search ' + (ownSaves ? 'saved climbs' : 'climbs or areas') + ' on ' + channel.name
          }
          value={q}
          ref={input}
          onChange={(e) => {
            // One climb is not a place to search in. Leave any other scope to the view on its way in.
            update({ q: e.target.value, ...(scope?.kind === 'climb' && { scope: null }) })
          }}
          onFocus={expand}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              update({ q: '' })
              toResults()
            }
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) toResults()
          }}
        />
        {q ? (
          <button
            aria-label="Clear search"
            onClick={() => {
              update({ q: '' })
              input.current?.focus()
            }}
          >
            <X size={16} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>
      {page !== 'Saved' && <SearchScope global={false} change={searchAll} />}
      <div className="buttons">
        <GradeFilter
          grades={grades}
          items={anyGrade}
          grade={grade}
          choose={(next) => update({ grade: next })}
        />
        {(rated || showType) && (
          <Dropdown
            active={!!applied}
            kind="more-filters"
            name={applied && 'More filters, ' + applied}
            label={
              <>
                <SlidersHorizontal />
                <span>{applied || 'More filters'}</span>
              </>
            }
          >
            {rated && (
              <div role="group" aria-label="Rating">
                <strong>Rating</strong>
                {allRatings
                  .filter((n) => n === -1 || !paired || matches.some((c) => c.rating === n))
                  .map((n) => (
                    <button
                      key={String(n)}
                      aria-label={n === -1 ? 'All ratings' : ratingName(n)}
                      aria-pressed={rating === n}
                      onClick={() => update({ rating: n })}
                    >
                      {n === -1 ? 'All ratings' : <Rating value={n} />}
                      {n === rating && <Check size={16} />}
                    </button>
                  ))}
              </div>
            )}
            {showType && (
              <div role="group" aria-label="Type">
                <strong>Type</strong>
                <Options
                  values={[
                    'All types',
                    ...types.filter((t) => !paired || matches.some((c) => c.type === t)),
                  ]}
                  selected={type || 'All types'}
                  choose={(next) => update({ type: next })}
                />
              </div>
            )}
          </Dropdown>
        )}
        {isFiltered({ ...view, q: '' }) && (
          <button className="reset" aria-label="Clear filters" onClick={reset}>
            Clear
          </button>
        )}
      </div>
    </div>
  )
}
