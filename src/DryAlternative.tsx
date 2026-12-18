import { useContext } from 'react'
import { ArrowRight, CloudSun } from 'lucide-react'
import { address } from './address'
import { distanceLabel } from './geo'
import { metric } from './here'
import { follow } from './share'
import { Shortlist } from './ShortlistTray'
import { GradeSources } from './ui'
import { gradeLabel, type View } from './view'

export function DryAlternative({ area }: { area: string }) {
  const { picks, filters, visit } = useContext(Shortlist)
  const pick = picks.get(area)
  if (!pick) return null
  const next: View = { ...filters, scope: { kind: 'area', label: pick.area } }
  const grades = [filters.grade, filters.q].filter(Boolean).map(gradeLabel).join(' & ')
  return (
    <a className="dry-alternative" href={address(next)} onClick={follow(() => visit(next))}>
      <CloudSun size={16} />
      <span>
        <strong>{pick.area}</strong> · Dry forecast {pick.dates}
      </span>
      <ArrowRight size={16} />
      {/* What backs the suggestion runs on as one quiet paragraph. */}
      <small>
        {pick.items.length} {pick.items.length === 1 ? 'climb' : 'climbs'}{' '}
        {grades ? 'at ' + grades : 'with similar grades'} · {distanceLabel(pick.meters, metric)} in a
        straight line{pick.advice && ' · ' + pick.advice}
        {grades && <GradeSources items={pick.items} />}
      </small>
    </a>
  )
}
