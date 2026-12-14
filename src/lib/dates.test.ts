import { describe, it, expect } from 'vitest'
import {
  startOfIsoWeek, sevenDays, formatWeekRange, formatDayHeading, isoDateString,
  localDateKey, localMidnightIso, dayStamp, addDays, todayStamp, formatTime, formatDateline, dcMidnight,
} from './dates'

describe('dates', () => {
  it('startOfIsoWeek returns the Monday for any day of the week', () => {
    expect(isoDateString(startOfIsoWeek(new Date('2026-04-26T12:00:00Z')))).toBe('2026-04-20') // Sunday → Monday before
    expect(isoDateString(startOfIsoWeek(new Date('2026-04-20T00:00:00Z')))).toBe('2026-04-20') // Monday stays
    expect(isoDateString(startOfIsoWeek(new Date('2026-04-23T23:59:59Z')))).toBe('2026-04-20') // Thursday
  })

  it('sevenDays yields Mon..Sun', () => {
    const days = sevenDays(new Date('2026-04-20T00:00:00Z')).map(isoDateString)
    expect(days).toEqual(['2026-04-20','2026-04-21','2026-04-22','2026-04-23','2026-04-24','2026-04-25','2026-04-26'])
  })

  it('formats week ranges and day headings', () => {
    expect(formatWeekRange(new Date('2026-04-20T00:00:00Z'))).toBe('Apr 20 — Apr 26, 2026')
    expect(formatWeekRange(new Date('2026-12-28T00:00:00Z'))).toBe('Dec 28 — Jan 3, 2027')
    expect(formatDayHeading(new Date('2026-04-22T00:00:00Z'))).toBe('WED · APR 22')
  })

  // Instants are written in UTC so these hold whatever timezone the tests run in (try TZ=Asia/Tokyo).
  it('localDateKey files an instant under its DC calendar day', () => {
    expect(localDateKey('2026-04-23T03:30:00Z')).toBe('2026-04-22')   // 11:30pm EDT on Apr 22
    expect(localDateKey('2026-04-23T04:05:00Z')).toBe('2026-04-23')   // 12:05am EDT
    expect(localDateKey('2026-12-13T01:00:00Z')).toBe('2026-12-12')   // 8pm EST
  })

  it('formatTime reads DC clocks', () => {
    expect(formatTime('2026-12-12T17:30:00Z')).toBe('12:30pm')
    expect(formatTime('2026-12-13T01:00:00Z')).toBe('8pm')
    expect(formatTime('2026-07-04T04:00:00Z')).toBe('12am')
    expect(formatTime('2026-07-04T23:05:00Z')).toBe('7:05pm')
  })

  it('formatDateline names the DC day and time', () => {
    expect(formatDateline('2026-12-13T01:00:00Z')).toBe('Saturday, December 12 at 8:00 PM')
  })

  it('localMidnightIso and dcMidnight give DC midnight in winter and in summer', () => {
    expect(localMidnightIso(dayStamp(2026, 11, 7))).toBe('2026-12-07T05:00:00.000Z')
    expect(localMidnightIso(dayStamp(2026, 3, 20))).toBe('2026-04-20T04:00:00.000Z')
    expect(dcMidnight('2026-03-08').toISOString()).toBe('2026-03-08T05:00:00.000Z')   // the morning clocks spring forward
    expect(dcMidnight('2026-11-01').toISOString()).toBe('2026-11-01T04:00:00.000Z')   // the morning they fall back
  })

  it('addDays and todayStamp work on UTC day stamps; today is DC\'s today', () => {
    expect(isoDateString(addDays(dayStamp(2026, 3, 30), 1))).toBe('2026-05-01')
    expect(isoDateString(todayStamp(new Date('2026-04-23T03:59:00Z')))).toBe('2026-04-22')   // 11:59pm in DC, already Apr 23 in UTC
  })
})
