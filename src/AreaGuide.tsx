import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, Droplets, Landmark, Users } from 'lucide-react'
import { DepartureButton } from './DepartureButton'
import { areas, regions, sandstone, type Climb } from './catalog'
import { land, years } from './season'
import { heightLabel } from './heights'
import { dayOf, soaked } from './forecast'
import { ShortlistToggle } from './ShortlistTray'
import './area.css'

/** The area whose guide is open, also after a look at its group circuit. */
let opened = ''
/** One line above an area's climbs. It opens what helps to plan a trip there. */
export function AreaGuide({
  area,
  items,
  outing,
  recovery,
  compact,
  previewTrip,
  planGroup,
  children,
  fell,
  last,
}: {
  area: string
  /** Every climb here, or none on Saved, which has actions of its own. */
  items: Climb[]
  outing: Climb[]
  recovery: ReactNode
  /** Share a row with the actions of a saved list. */
  compact: boolean
  previewTrip: boolean
  planGroup: () => void
  children: ReactNode
  fell: number
  /** The day it last rained, if that is known. */
  last?: string
}) {
  const [open, setOpen] = useState(opened === area)
  function toggle() {
    opened = open ? '' : area
    setOpen(!open)
  }
  // The preview opens the checklist, which can't show from inside a closed guide.
  useEffect(() => {
    if (previewTrip) setOpen(true)
  }, [previewTrip])
  const region = (items[0] ?? outing[0])?.region
  const elevation = years[area]?.elevation
  const need = land[area]?.need
  const facts = [
    region && (regions[region] || region),
    areas[area]?.rock,
    elevation > 0 && heightLabel(elevation),
  ]
  return (
    <section className="area-guide" aria-label={area + ' guide'}>
      {/* The count above is the page heading. This one names the place it counts. */}
      <h2 className="guide-heading">
        <button
          className="guide-toggle"
          aria-expanded={open}
          aria-controls="guide-details"
          onClick={toggle}
        >
          <span className={compact ? 'sr' : 'guide-info'}>
            <strong>{area}</strong> <small>{facts.filter(Boolean).join(' · ')}</small>
          </span>{' '}
          <span className="guide-label">
            Guide <ChevronDown size={18} />
          </span>
        </button>
      </h2>
      {/* Closures, permits and wet rock stay in sight while the guide is closed. */}
      {sandstone(area) && soaked(fell) && (
        <p className="guide-notice wet">
          <Droplets size={15} /> {last ? 'Rain on sandstone ' + dayOf(last) : 'Recent rain on sandstone'}
          . Wait at least 72 hours.
        </p>
      )}
      {need && (
        <p className="guide-notice">
          <Landmark size={15} /> {need}
        </p>
      )}
      {recovery}
      <div id="guide-details" hidden={!open}>
        {items.length > 0 && (
          <>
            <div className="trip-launch guide-actions">
              <ShortlistToggle area={area} />
              <button className="tertiary" aria-label="Plan for a group" onClick={planGroup}>
                <Users size={18} /> Group
              </button>
            </div>
            <DepartureButton items={outing} entire={items} preview={previewTrip} />
          </>
        )}
        {children}
      </div>
    </section>
  )
}
