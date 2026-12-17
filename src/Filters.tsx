import type { RefObject } from 'react'
import { Check, Mountain, Search, Star, X } from 'lucide-react'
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

/** The search field and the filters below it. */
export function Filters({
  view,
  update,
  reset,
  toResults,
  expand,
  input,
  anyGrade,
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
}) {
  const { page, q, grade, rating, type, scope } = view
  const paired = page === 'Compare'
  return (
    <div className="filters">
      {paired && (
        <div className="duo">
          <div>
            {[channel, ...partners].map((profile) => (
              <img key={profile.key} src={profile.avatar} alt="" />
            ))}
          </div>
          <div>
            <strong>Compare beta</strong>
            <p>
              {channel.name} and {partners.length === 1 ? partners[0].name : 'other channels'} on the
              same climb
            </p>
          </div>
        </div>
      )}
      <div className="search">
        <Search size={20} />
        <input
          type="search"
          placeholder={
            scope?.kind === 'map'
              ? 'Search this part of the map'
              : scope && scope.kind !== 'climb'
                ? 'Search ' + scope.label
                : 'Search ' + channel.name
          }
          aria-label={'Search climbs or areas on ' + channel.name}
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
      <div className="buttons">
        <GradeFilter
          grades={grades}
          items={anyGrade}
          grade={grade}
          bucket={view.bucket}
          choose={(next) => update({ grade: next, bucket: false })}
        />
        {rated && (
          <Dropdown
            active={rating !== -1}
            kind="rating-filter"
            name={rating === -1 ? '' : 'Rating: ' + ratingName(rating)}
            label={
              <>
                <Star />
                {rating === -1 ? 'Rating' : ratingName(rating)}
              </>
            }
          >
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
          </Dropdown>
        )}
        {(!paired || new Set(matches.map((c) => c.type)).size > 1) && (
          <Dropdown
            active={!!type}
            kind="type-filter"
            name={type && 'Type: ' + type}
            label={
              <>
                <Mountain />
                {type || 'Type'}
              </>
            }
          >
            <Options
              values={[
                'All types',
                ...types.filter((t) => !paired || matches.some((c) => c.type === t)),
              ]}
              selected={type || 'All types'}
              choose={(next) => update({ type: next })}
            />
          </Dropdown>
        )}
      </div>
      {isFiltered(view) && (
        <div className="reset">
          {scope && (
            <button
              aria-label={scope.label + ', leave this place'}
              title="Leave this place"
              onClick={() => {
                update({ scope: null })
                toResults()
              }}
            >
              {scope.label}
              <X size={14} />
            </button>
          )}
          <button onClick={reset}>Clear filters</button>
        </div>
      )}
    </div>
  )
}
