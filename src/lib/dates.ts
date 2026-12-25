const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const DAYS_SHORT = ['SUN','MON','TUE','WED','THU','FRI','SAT']
const DAYS_LONG = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']

/**
 * Every theater is in the Washington area, so every showtime and calendar day
 * on the site is in DC time, whatever timezone the visitor's device is set to:
 * a visitor in California planning a trip sees the 7:30pm show at 7:30pm, on
 * the evening it happens.
 */
export const DC_TIMEZONE = 'America/New_York'

const DC_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: DC_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const DC_CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })

const DC_STAMP = new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** DC wall-clock hour (0–23) and minute of an instant. */
function dcClock(instant: Date): { h: number; m: number } {
  const parts = DC_CLOCK.formatToParts(instant)
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0)
  return { h: get('hour') % 24, m: get('minute') }
}

/** "7:30pm", "8pm": an instant's time on DC clocks. */
export function formatTime(iso: string): string {
  const { h, m } = dcClock(new Date(iso))
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12 = ((h + 11) % 12) + 1
  return m === 0 ? `${h12}${ampm}` : `${h12}:${m.toString().padStart(2, '0')}${ampm}`
}

/** "Saturday, December 12 at 7:30 PM", on DC clocks: the dateline of a screening's page and modal. */
export function formatDateline(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone: DC_TIMEZONE, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/**
 * Calendar days are represented as Dates at UTC midnight ("day stamps"), e.g.
 * 2026-04-20T00:00:00Z means "April 20" regardless of the viewer's timezone.
 * Event instants are grouped onto day stamps by their DC calendar date, so a
 * 10pm show (02:00 UTC next day) stays on the evening it happens, wherever
 * the viewer is.
 */
export function dayStamp(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d))
}

/** The DC calendar date of an instant, as a day stamp. */
export function localDayStamp(instant: Date): Date {
  return new Date(`${DC_DATE.format(instant)}T00:00:00Z`)
}

/** Today's DC calendar date as a day stamp. */
export function todayStamp(now: Date = new Date()): Date {
  return localDayStamp(now)
}

/** 'YYYY-MM-DD' of an instant on DC's calendar. */
export function localDateKey(iso: string): string {
  return DC_DATE.format(new Date(iso))
}

/** "2026-10-17T19:30:00-04:00": an instant as DC clocks show it, with DC's UTC offset. */
export function dcIso(iso: string): string {
  const t = new Date(iso)
  const p = Object.fromEntries(DC_STAMP.formatToParts(t).map(({ type, value }) => [type, value]))
  const local = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`
  const hours = Math.round((t.getTime() - new Date(`${local}Z`).getTime()) / 3_600_000)
  return `${local}-0${hours}:00`
}

/** The instant DC clocks read midnight at the start of a day stamp (5:00 UTC in winter, 4:00 in summer). */
export function localMidnightIso(stamp: Date): string {
  return dcMidnight(isoDateString(stamp)).toISOString()
}

/** The instant DC clocks read midnight on a YYYY-MM-DD day. */
export function dcMidnight(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  for (const offset of [5, 4]) {
    const t = new Date(Date.UTC(y, m - 1, d, offset))
    const { h, m: min } = dcClock(t)
    if (h === 0 && min === 0) return t
  }
  return new Date(Date.UTC(y, m - 1, d, 5))
}

export function startOfIsoWeek(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = x.getUTCDay() // 0=Sun
  const daysFromMonday = (dow + 6) % 7
  x.setUTCDate(x.getUTCDate() - daysFromMonday)
  return x
}

export function addDays(stamp: Date, days: number): Date {
  const d = new Date(stamp)
  d.setUTCDate(stamp.getUTCDate() + days)
  return d
}

export function sevenDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6)
  return `${MONTHS[monday.getUTCMonth()]} ${monday.getUTCDate()} — ${MONTHS[sunday.getUTCMonth()]} ${sunday.getUTCDate()}, ${sunday.getUTCFullYear()}`
}

export function formatDayHeading(d: Date): string {
  return `${DAYS_SHORT[d.getUTCDay()]} · ${MONTHS[d.getUTCMonth()].toUpperCase()} ${d.getUTCDate()}`
}

export function formatDayLong(d: Date): string {
  return `${DAYS_LONG[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
}

export function isoDateString(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Rows of 7 UTC day stamps covering a month, Monday-first, padded to full weeks. */
export function monthGrid(year: number, month: number): Date[][] {
  const first = startOfIsoWeek(dayStamp(year, month, 1))
  const lastOfMonth = dayStamp(year, month + 1, 0)
  const rows: Date[][] = []
  for (let d = first; d <= lastOfMonth; d = addDays(d, 7)) {
    rows.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)))
  }
  return rows
}

const PAST_GRACE_MS = 60 * 60 * 1000

/** A show that started more than an hour ago is probably not worth rushing to. */
export function isPast(iso: string, now: Date = new Date()): boolean {
  return new Date(iso).getTime() < now.getTime() - PAST_GRACE_MS
}

/** The element id of a day in the week feed, for the phone's day strip to jump to. */
export function dayId(isoDate: string): string {
  return `day-${isoDate}`
}
