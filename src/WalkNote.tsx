import { CarFront, Footprints } from 'lucide-react'
import type { Point } from './catalog'
import { distanceLabel, type Leg, type Walk } from './geo'
import { metric } from './here'
import { directions } from './share'

const Parking = ({ at, park, name }: { at: Point; park?: Point; name: string }) => (
  <a href={directions(park ?? at)} target="_blank" rel="noreferrer">
    {name || 'the closest mapped parking'}
  </a>
)
/** Where a list in walking order begins, and how far it goes. */
export function WalkNote({ walk: { start, onFoot, drives } }: { walk: Walk }) {
  const ways = [
    onFoot > 160 && distanceLabel(onFoot, metric) + ' on foot in straight lines',
    drives > 0 && drives + (drives === 1 ? ' drive' : ' drives'),
  ].filter(Boolean)
  if (!start?.parking && !ways.length) return null
  return (
    <p className="walk-note">
      <Footprints size={16} />
      <span>
        {start?.parking && (
          <>
            From <Parking {...start} />.{' '}
          </>
        )}
        {ways.length > 0 && ways.join(' and ') + '.'}
      </span>
    </p>
  )
}
/** The way by car between two parts of a walk, above the climb it leads to. */
export function Drive({ leg: { drive } }: { leg: Leg }) {
  if (!drive) return null
  const { from, to, meters, lot } = drive
  return (
    <p className="walk-note drive">
      <CarFront size={16} />
      <span>
        {from ? 'Drive to ' : 'Park at '}
        {lot ? <Parking {...lot} /> : <Parking at={to} name="this climb" />}
        {from && <small>{distanceLabel(meters, metric)} in a straight line</small>}
        {!lot && <small>No parking mapped nearby</small>}
      </span>
    </p>
  )
}
