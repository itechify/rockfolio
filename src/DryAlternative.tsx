import { useContext, useMemo } from 'react'
import { ArrowRight, CloudSun } from 'lucide-react'
import { address } from './address'
import { alternatives } from './alternatives'
import { climbs } from './catalog'
import type { useForecast } from './forecast'
import { distanceLabel } from './geo'
import { metric } from './here'
import { follow } from './share'
import { Shortlist } from './ShortlistTray'
import { GradeSources } from './ui'
import { gradeLabel, type View } from './view'

/** A dry place within a day's drive of a wet one. */
export function DryAlternative({
  area,
  weather,
}: {
  area: string
  weather: ReturnType<typeof useForecast>
}) {
  const { areas, filters, visit } = useContext(Shortlist)
  const pick = useMemo(
    () => alternatives(climbs, filters, areas, weather).get(area),
    [area, areas, weather.reading, filters.grade, filters.q, filters.type, filters.rating],
  )
  if (!pick) return null
  const next: View = { ...filters, scope: { kind: 'area', label: pick.area } }
  const grades = [filters.grade, filters.q].filter(Boolean).map(gradeLabel).join(' & ')
  const count = pick.items.length + (pick.items.length === 1 ? ' climb' : ' climbs')
  return (
    <a className="dry-alternative" href={address(next)} onClick={follow(() => visit(next))}>
      <CloudSun size={16} />
      <span>
        <strong>{pick.area}</strong> · Dry forecast {pick.dates}
      </span>
      <ArrowRight size={16} />
      {/* What backs the suggestion runs on as one quiet paragraph. */}
      <small>
        {count} {grades ? 'at ' + grades : 'with similar grades'} · {distanceLabel(pick.meters, metric)}{' '}
        in a straight line{pick.advice && ' · ' + pick.advice}
        {grades && <GradeSources items={pick.items} />}
      </small>
    </a>
  )
}
