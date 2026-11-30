import type { CSSProperties } from 'react'

/** The page is cut into this many vertical strips; each hangs off the one before it and turns a
 *  little behind it, which is what makes the page bend while it is being turned. */
const STRIPS = 10

function Strip({ i }: { i: number }) {
  return (
    <div className={`tl-strip${i === 0 ? ' tl-strip--root' : ''}`} style={{ '--i': i } as CSSProperties}>
      <b className="tl-face tl-face--front" />
      <b className="tl-face tl-face--back" />
      {i < STRIPS - 1 && <Strip i={i + 1} />}
    </div>
  )
}

/** One blank page of the notebook that turns over from the right-hand pile to the left. `k` (1, 2, 3)
 *  is its place in the pile: it sets when it turns and its depth in the stack (see TitlePage.css). */
export default function NotebookLeaf({ k }: { k: number }) {
  return (
    <i className={`tnb__leaf tnb__leaf--${k}`} aria-hidden="true">
      <Strip i={0} />
    </i>
  )
}
