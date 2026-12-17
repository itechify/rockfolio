export function selectArea(current: string[], area: string, selected: boolean) {
  if (current.includes(area) === selected) return current
  return selected ? [...current, area] : current.filter((a) => a !== area)
}

export function mergeAreas(local: string[], incoming: string[], skipped: string[]) {
  return [...new Set([...local, ...incoming.filter((area) => !skipped.includes(area))])]
}

export function sameAreas(a: string[], b: string[]) {
  return a.length === b.length && a.every((area, i) => area === b[i])
}
