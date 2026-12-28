import { useEffect, useRef, type CSSProperties } from 'react'
import type { AtmosphereMood } from '../utils/atmosphereMood'
import './Atmosphere.css'

/** A small soft glow, drawn once and stamped for every mote. */
function makeGlow(size: number, [r, g0, b]: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, `rgba(${r}, ${g0}, ${b}, 1)`)
  grad.addColorStop(0.35, `rgba(${r}, ${g0}, ${b}, 0.45)`)
  grad.addColorStop(1, `rgba(${r}, ${g0}, ${b}, 0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

/** What each kind of scene feels like. `light`/`flicker`/`vignette` are read by the CSS. */
interface MoodConfig {
  /** dust motes: how many (1 = a normal room), how fast they rise, their colour and brightness */
  count: number
  rise: number
  color: [number, number, number]
  alpha: number
  flicker: 'lamp' | 'cold' | 'tense' | 'none'
  vignette: number // 0..1, how dark the edges are
  grain: number // film grain strength
}

const MOODS: Record<AtmosphereMood, MoodConfig> = {
  // the title: the lamp-lit desk, dust drifting up in its light
  desk: { count: 1, rise: 1, color: [255, 236, 200], alpha: 1, flicker: 'lamp', vignette: 0.38, grain: 0.1 },
  // the case file on the desk: the same lamp, but still: you are reading
  case: { count: 0.55, rise: 0.6, color: [255, 236, 200], alpha: 0.8, flicker: 'none', vignette: 0.32, grain: 0.07 },
  // a room you are searching: a little dust, a steady-ish old bulb
  room: { count: 0.8, rise: 0.8, color: [255, 232, 190], alpha: 0.9, flicker: 'lamp', vignette: 0.42, grain: 0.1 },
  // a shaft or a back corridor: lots of coarse dust, a weak flicker
  dusty: { count: 1.9, rise: 0.5, color: [235, 215, 175], alpha: 1.1, flicker: 'lamp', vignette: 0.5, grain: 0.12 },
  // machines and screens: sparse cool specks, a cold nervous flicker, no warmth
  cold: { count: 0.45, rise: 0.4, color: [170, 205, 255], alpha: 0.8, flicker: 'cold', vignette: 0.46, grain: 0.09 },
  // an interrogation: almost no dust, a hard, uneasy light and heavy edges
  tense: { count: 0.25, rise: 0.35, color: [255, 215, 175], alpha: 0.7, flicker: 'tense', vignette: 0.6, grain: 0.14 },
  // the ending: slow golden motes, no flicker, nothing uneasy
  calm: { count: 0.7, rise: 0.45, color: [255, 228, 170], alpha: 0.9, flicker: 'none', vignette: 0.3, grain: 0.05 },
}

interface Mote {
  x: number
  y: number
  r: number // radius in px
  rise: number // px per second, upward
  drift: number // sideways sway, px per second
  speed: number // sway / twinkle speed
  phase: number
  alpha: number
}

/**
 * A thin layer between a scene's background and its contents that makes the room feel lit by a lamp, in dusty air: drifting dust
 * motes, a warm light that flickers now and then, film grain and a breathing vignette. It never
 * takes a click. Motion is off when the player has asked their system for reduced motion.
 */
export default function Atmosphere({ mood = 'desk' }: { mood?: AtmosphereMood }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cfg = MOODS[mood]

  useEffect(() => {
    const el = canvas.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = el.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const glow = makeGlow(64, cfg.color)
    let w = 0
    let h = 0
    let motes: Mote[] = []
    let raf = 0
    let last = performance.now()

    const seed = () => {
      const count = Math.round(Math.min(110, ((w * h) / 26000) * cfg.count))
      motes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.8 + Math.random() * 2.4,
        rise: (3 + Math.random() * 11) * cfg.rise,
        drift: 4 + Math.random() * 10,
        speed: 0.25 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        alpha: (0.12 + Math.random() * 0.4) * cfg.alpha,
      }))
    }

    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      seed()
    }

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const t = now / 1000
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (const m of motes) {
        m.y -= m.rise * dt
        m.x += Math.sin(t * m.speed + m.phase) * m.drift * dt
        if (m.y < -10) { m.y = h + 10; m.x = Math.random() * w }
        if (m.x < -10) m.x = w + 10
        if (m.x > w + 10) m.x = -10
        // each mote slowly brightens and fades, as if turning in and out of the light
        ctx.globalAlpha = m.alpha * (0.5 + 0.5 * Math.sin(t * m.speed * 1.7 + m.phase * 2))
        const d = m.r * 6
        ctx.drawImage(glow, m.x - d / 2, m.y - d / 2, d, d)
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(tick)
    }

    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) {
        last = performance.now()
        raf = requestAnimationFrame(tick)
      }
    }

    resize()
    raf = requestAnimationFrame(tick)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [cfg])

  return (
    <div
      className="atmo"
      data-flicker={cfg.flicker}
      style={{ '--atmo-vignette': cfg.vignette, '--atmo-grain': cfg.grain, '--atmo-warm': mood === 'cold' ? '150, 190, 255' : '255, 214, 150' } as CSSProperties}
      aria-hidden="true"
    >
      <div className="atmo__light" />
      <canvas ref={canvas} className="atmo__dust" />
      <div className="atmo__vignette" />
      <div className="atmo__grain" />
    </div>
  )
}
