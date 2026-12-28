/**
 * Reads a time of day out of free text, as players write it in the timeline
 * and as scenarios state it: "20:15", "8:15 PM", "approximately 9:05 PM",
 * "21時5分", "午後9時". Returns minutes after midnight, or null.
 */
export function parseClock(text: string): number | null {
  const s = text.normalize('NFKC').trim()
  if (!s) return null
  const m = s.match(/(\d{1,2})\s*(?::|時)\s*(\d{1,2})?/) ?? s.match(/^(\d{1,2})\s*(am|pm)/i)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] && /^\d+$/.test(m[2]) ? Number(m[2]) : 0
  if (/pm|午後|夜/i.test(s) && h < 12) h += 12
  if (/am|午前/i.test(s) && h === 12) h = 0
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
