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
export function WalkNote({ walk: { start, legs, onFoot, onTrail, home, drives } }: { walk: Walk }) {
  const returns = !!home || [...legs.values()].some((leg) => leg.back)
  const share = onTrail / onFoot
  const way = share > 0.75 ? 'along trails' : share > 0.1 ? 'partly along trails' : 'in straight lines'
  const ways = [
    onFoot > 160 &&
      distanceLabel(onFoot, metric) + ' on foot ' + way + (returns ? ', back to the car included' : ''),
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
        {ways.length > 0 && ways.join(returns ? ', and ' : ' and ') + '.'}
      </span>
    </p>
  )
}
/** The way by car between two parts of a walk, above the climb it leads to. */
export function Drive({ leg: { drive, back = 0 } }: { leg: Leg }) {
  if (!drive) return null
  const { from, to, meters, lot } = drive
  return (
    <p className="walk-note drive">
      <CarFront size={16} />
      <span>
        {from ? 'Drive to ' : 'Park at '}
        {lot ? <Parking {...lot} /> : <Parking at={to} name="this climb" />}
        {from && (
          <small>
            {back > 160 && distanceLabel(back, metric) + ' back to the car, then '}
            {distanceLabel(meters, metric)} in a straight line
          </small>
        )}
        {!lot && <small>No parking mapped nearby</small>}
      </span>
    </p>
  )
}
/** The last way back, below the last climb. */
export const Home = ({ meters }: { meters: number }) => (
  <p className="walk-note home">
    <CarFront size={16} />
    <span>{distanceLabel(meters, metric)} back to the car</span>
  </p>
)
