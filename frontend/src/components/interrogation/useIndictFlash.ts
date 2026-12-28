import { useEffect, useRef, useState } from 'react'

/** The brief 犯人はあなただ stamp shown when accusing starts. */
export function useIndictFlash(ms = 1100) {
  const [showing, setShowing] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const flash = () => {
    setShowing(true)
    timer.current = setTimeout(() => setShowing(false), ms)
  }
  return { showing, flash }
}
