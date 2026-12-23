/** A hand-drawn pen line: a cubic Bezier path turned into a filled shape whose thickness changes along it
 *  (the pen lands, presses, and lifts off in a thin tail). SVG strokes have one thickness, so the outline is computed. */

type Pt = [number, number]
export interface PenSegment { c1: Pt; c2: Pt; to: Pt }

function bezier(p0: Pt, s: PenSegment, t: number): Pt {
  const u = 1 - t
  return [
    u * u * u * p0[0] + 3 * u * u * t * s.c1[0] + 3 * u * t * t * s.c2[0] + t * t * t * s.to[0],
    u * u * u * p0[1] + 3 * u * u * t * s.c1[1] + 3 * u * t * t * s.c2[1] + t * t * t * s.to[1],
  ]
}

/** Thickness along the line, t from 0 (pen down) to 1 (pen up): quick press at the start, long thin tail at the end. */
function width(t: number, max: number): number {
  const press = Math.min(1, 0.55 + t / 0.1 * 0.45)
  const lift = t > 0.6 ? Math.max(0.06, 1 - ((t - 0.6) / 0.4) ** 1.4) : 1
  return max * press * lift
}

export function penOutline(start: Pt, segments: PenSegment[], maxWidth: number, steps = 24): string {
  const pts: Pt[] = []
  let p0 = start
  for (const s of segments) {
    for (let i = 0; i < steps; i++) pts.push(bezier(p0, s, i / steps))
    p0 = s.to
  }
  pts.push(p0)
  const left: Pt[] = []
  const right: Pt[] = []
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const nx = -(b[1] - a[1]) / len
    const ny = (b[0] - a[0]) / len
    const h = width(i / (pts.length - 1), maxWidth) / 2
    left.push([p[0] + nx * h, p[1] + ny * h])
    right.push([p[0] - nx * h, p[1] - ny * h])
  })
  const all = [...left, ...right.reverse()]
  return 'M' + all.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L') + ' Z'
}

/** The same centre line as an SVG path (used to reveal the shape as if it were being drawn). */
export function penCenterline(start: Pt, segments: PenSegment[]): string {
  return `M${start[0]} ${start[1]} ` + segments.map(s => `C${s.c1.join(' ')} ${s.c2.join(' ')} ${s.to.join(' ')}`).join(' ')
}
