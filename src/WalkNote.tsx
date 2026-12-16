import { CarFront, Footprints } from 'lucide-react'
import type { Point } from './catalog'
import { distanceLabel, walkTime, type Leg, type Walk } from './geo'
import { heightLabel } from './heights'
import { metric } from './here'
import { directions } from './share'

const Parking = ({ at, park, name }: { at: Point; park?: Point; name: string }) => (
  <a href={directions(park ?? at)} target="_blank" rel="noreferrer">
    {name || 'the closest mapped parking'}
  </a>
)
/** "1 h 40 min", to the nearest ten once there are hours. */
function timeLabel(minutes: number) {
  const step = minutes < 60 ? 5 : 10
  const rounded = Math.max(step, Math.round(minutes / step) * step)
  const [hours, rest] = [Math.floor(rounded / 60), rounded % 60]
  return [hours && hours + ' h', rest && rest + ' min'].filter(Boolean).join(' ')
}
/** Where a list in walking order begins, and how far it goes. */
export function WalkNote({ walk }: { walk: Walk }) {
  const { start, legs, onFoot, onTrail, up, home, drives } = walk
  const share = onTrail / onFoot
  const way = share > 0.75 ? 'along trails' : share > 0.1 ? 'partly along trails' : 'in straight lines'
  const returns = !!home || [...legs.values()].some((leg) => leg.back)
  const rides = drives + (drives === 1 ? ' drive' : ' drives')
  if (!start?.parking && !drives && onFoot <= 160) return null
  return (
    <p className="walk-note">
      <Footprints size={16} />
      <span>
        {start?.parking ? (
          <>
            From <Parking {...start} />
            {drives > 0 && ', with ' + rides}
          </>
        ) : (
          drives > 0 && rides
        )}
        {onFoot > 160 && (
          <small>
            {distanceLabel(onFoot, metric)} on foot {way}
            {up >= 30 && ', ' + heightLabel(up) + ' up'}, about{' '}
            {timeLabel(walkTime({ meters: onFoot, up }))}
            {returns && ' with the way back to the car'}
          </small>
        )}
      </span>
    </p>
  )
}
/** The way by car between two parts of a walk, above the climb it leads to. */
export function Drive({ leg: { drive, back } }: { leg: Leg }) {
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
            {back && back.meters > 160 && distanceLabel(back.meters, metric) + ' back to the car, then '}
            {distanceLabel(meters, metric)} in a straight line
          </small>
        )}
        {!lot && <small>No parking mapped nearby</small>}
      </span>
    </p>
  )
}
/** The last way back, below the last climb. */
export const Home = ({ meters }: { meters: number }) =>
  meters > 160 && (
    <p className="walk-note home">
      <CarFront size={16} />
      <span>{distanceLabel(meters, metric)} back to the car</span>
    </p>
  )
