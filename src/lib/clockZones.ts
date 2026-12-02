// Home 시계 (2026-12-02): the date and time now in one of the team's places, chosen per person (preferences).
export const CLOCK_ZONES = [
  { id: 'Australia/Melbourne', label: '멜버른' },
  { id: 'Asia/Seoul', label: '한국' },
  { id: 'America/New_York', label: '노스캐롤라이나' },
] as const
export type ClockZone = (typeof CLOCK_ZONES)[number]['id']
export const DEFAULT_CLOCK_ZONE: ClockZone = 'Asia/Seoul'
export const isClockZone = (v: unknown): v is ClockZone => CLOCK_ZONES.some((z) => z.id === v)

/** "12월 2일 (수)" and "14:35" for `now` in that place */
export function zonedClock(now: Date, zone: ClockZone): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: zone, month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('month')}월 ${get('day')}일 (${get('weekday')})`, time: `${get('hour')}:${get('minute')}` }
}
