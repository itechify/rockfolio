// European grades for climbs graded in the American ones: Fontainebleau's for boulders and the French
// for routes. The scales don't line up exactly. This is the usual table, and it agrees with the titles
// that have both, such as "6B+ / V4".
const font = [
  ...[['4'], ['5'], ['5+'], ['6A', '6A+'], ['6B', '6B+'], ['6C', '6C+'], ['7A'], ['7A+']],
  ...[['7B', '7B+'], ['7C'], ['7C+'], ['8A'], ['8A+'], ['8B'], ['8B+'], ['8C'], ['8C+'], ['9A']],
]
const french: Record<string, string> = {
  ...{ 4: '4a', 5: '4b', 6: '4c', 7: '5a', 8: '5b', 9: '5c' },
  ...{ '10a': '6a', '10b': '6a+', '10c': '6b', '10d': '6b+' },
  ...{ '11a': '6c', '11b': '6c', '11c': '6c+', '11d': '7a' },
  ...{ '12a': '7a+', '12b': '7b', '12c': '7b+', '12d': '7c' },
}
function frenchGrades(grade: string) {
  const route = grade.match(/^5\.(\d+)([a-d])?(?:\/([a-d]))?/)
  if (!route) return []
  const [, number, from = '', to] = route
  const ends = [from, to ?? from].map((letter) => french[number + letter])
  return [...new Set(ends)].filter(Boolean)
}
/** "V5" is "6C/6C+" and "V3–V5" is "6A–6C+". Empty for a grade that has one already or no equal. */
export function european(grade: string) {
  if (grade.startsWith('5.')) return frenchGrades(grade).join('–')
  if (/\d[abc]/i.test(grade)) return ''
  const numbers = [...grade.matchAll(/V(\d+)(?:[-/](\d+))?/g)]
    .flatMap(([, from, to]) => [from, to ?? from])
    .map(Number)
  if (/^V-easy/i.test(grade)) numbers.push(-1)
  if (!numbers.length) return ''
  const easiest = Math.min(...numbers)
  const hardest = Math.max(...numbers)
  const [low, high] = [easiest, hardest].map((n) => font[n] ?? ['3'])
  if (easiest < hardest) return low[0] + '–' + high.at(-1)
  return /\d\+/.test(grade) ? low.at(-1)! : /\d-$/.test(grade) ? low[0] : low.join('/')
}
/**
 * The V grade for one from Fontainebleau, such as "7a+" or "7a/+", which channels use in their
 * titles. Empty for any other grade.
 */
export function american(grade: string) {
  const [, number, letter = '', plus, either] = grade.match(/^([3-9])([abc])?(\+)?(\/\+)?$/i) ?? []
  if (!number || (Number(number) > 5 && !letter)) return ''
  // Easier ones are "4b" in some places and "4" in others, and only "5+" has a grade of its own.
  const name = number + (Number(number) > 5 ? letter.toUpperCase() : '')
  const own = plus || (number === '5' && /c/i.test(letter)) ? '+' : ''
  const found = [name + own, ...(either ? [name + '+'] : [])].map((n) =>
    font.findIndex((names) => names.includes(n) || (n === '4+' && names[0] === '4')),
  )
  return found[0] < 0 ? 'V-Easy' : 'V' + [...new Set(found)].join('/')
}
/** Search the two scales separately. A title's own Font grade is more precise than its V grade. */
export function europeanTest(word: string) {
  if (!/^[3-9][abc]\+?$/.test(word)) return null
  const v = font.findIndex((names) => names.includes(word.toUpperCase()))
  return ({ grade, type, filters }: { grade: string; type: string; filters: string[] }) => {
    if (type === 'Route') return frenchGrades(grade).includes(word)
    const own = grade.match(/^(\d[abc]\+?)(\/\+)?/i)
    if (own) return own[1].toLowerCase() === word || (!!own[2] && own[1].toLowerCase() + '+' === word)
    if (v < 0 || !filters.includes('V' + v)) return false
    // A split V grade includes both ends. A single V grade with a sign narrows the choice.
    return !/[+-]$/.test(grade) || european(grade).toLowerCase() === word
  }
}
