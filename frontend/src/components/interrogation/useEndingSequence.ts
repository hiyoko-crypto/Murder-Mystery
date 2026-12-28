import { useEffect, useRef, useState } from 'react'

export interface EndingResult { message: string; confession: string }

/** The confession → fade to black → newspaper sequence at the end of a pressed interrogation. */
export function useEndingSequence() {
  // True from the moment the verdict check succeeds (drives the resigned face)
  const [confessing, setConfessing] = useState(false)
  const [blackout, setBlackout] = useState(false)
  const [result, setResult] = useState<EndingResult | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  /** Call when the verdict is a win. Returns the callback to run once the confession has been shown. */
  const confess = (result: EndingResult) => {
    setConfessing(true)
    return () => {
      // Let the confession sink in, fade to black, and only then bring up the newspaper
      const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)) }
      later(() => {
        setBlackout(true)
        later(() => setResult(result), 1200)
      }, 1500)
    }
  }

  return { confessing, blackout, result, confess }
}
