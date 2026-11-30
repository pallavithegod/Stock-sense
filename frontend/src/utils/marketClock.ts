/** NSE session from the exchange timetable (IST). Exchange holidays are not known to the app. */

const IST_OFFSET_MINUTES = 330
const OPEN_MINUTE = 9 * 60 + 15
const CLOSE_MINUTE = 15 * 60 + 30
const PRE_OPEN_MINUTE = 9 * 60

export type MarketSession = {
  open: boolean
  status: 'OPEN' | 'CLOSED'
  session: 'Pre-open' | 'Regular' | 'Closed' | 'Weekend'
  nextOpen: string
}

function istParts(now: Date) {
  const ist = new Date(now.getTime() + (IST_OFFSET_MINUTES + now.getTimezoneOffset()) * 60_000)
  return { ist, minute: ist.getHours() * 60 + ist.getMinutes(), day: ist.getDay() }
}

function nextOpenLabel(ist: Date, minute: number): string {
  const next = new Date(ist)
  if (minute >= OPEN_MINUTE || next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1)
  while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1)
  const sameDay = next.toDateString() === ist.toDateString()
  const day = sameDay ? 'Today' : next.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })
  return `${day} 09:15`
}

export function marketSession(now: Date = new Date()): MarketSession {
  const { ist, minute, day } = istParts(now)
  const weekend = day === 0 || day === 6
  const open = !weekend && minute >= OPEN_MINUTE && minute < CLOSE_MINUTE
  const session = weekend
    ? 'Weekend'
    : open
      ? 'Regular'
      : minute >= PRE_OPEN_MINUTE && minute < OPEN_MINUTE
        ? 'Pre-open'
        : 'Closed'
  return { open, status: open ? 'OPEN' : 'CLOSED', session, nextOpen: open ? 'Now' : nextOpenLabel(ist, minute) }
}
