// Stands in for the weather service in browser checks, which would otherwise use up its free calls.

/** Answer each place in turn with `day(place, date)`. Like the service, begin three days before `from`. */
export const weather =
  ({ from = Date.now(), day = () => ({}), asked = [] } = {}) =>
  (route) => {
    const query = new URL(route.request().url()).searchParams
    asked.push(query)
    const time = Array.from({ length: 11 }, (_, i) =>
      new Date(from + (i - 3) * 864e5).toISOString().slice(0, 10),
    )
    const json = query
      .get('latitude')
      .split(',')
      .map((_, place) => {
        const values = {
          weather_code: 0,
          temperature_2m_max: 55,
          temperature_2m_min: 40,
          precipitation_probability_max: 0,
          precipitation_sum: 0,
          wind_speed_10m_max: 4,
        }
        const days = time.map((date) => ({ ...values, ...day(place, date) }))
        const daily = Object.keys(values).map((key) => [key, days.map((d) => d[key])])
        return { utc_offset_seconds: 0, daily: { time, ...Object.fromEntries(daily) } }
      })
    return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
  }
export const service = 'https://api.open-meteo.com/**'
