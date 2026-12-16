import { Footprints } from 'lucide-react'
import { distanceLabel, type Walk } from './geo'
import { metric } from './here'
import { directions } from './share'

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
            From{' '}
            <a href={directions(start.park ?? start.at)} target="_blank" rel="noreferrer">
              {start.name || 'the closest mapped parking'}
            </a>
            .{' '}
          </>
        )}
        {ways.length > 0 && ways.join(' and ') + ' between climbs.'}
      </span>
    </p>
  )
}
