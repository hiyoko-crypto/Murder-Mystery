import type { ReactNode } from 'react'
import './Polaroid.css'

/** A photo pinned to the page: white border, a strip of tape, a slight tilt. */
export default function Polaroid({
  children,
  caption,
  tilt = -2,
  size = 'md',
}: {
  children: ReactNode
  caption?: string
  tilt?: number
  size?: 'sm' | 'md' | 'lg'
}) {
  return (
    <figure className={`polaroid polaroid--${size}`} style={{ transform: `rotate(${tilt}deg)` }}>
      <span className="polaroid__tape" aria-hidden />
      <div className="polaroid__photo">{children}</div>
      {caption && <figcaption className="polaroid__caption">{caption}</figcaption>}
    </figure>
  )
}
