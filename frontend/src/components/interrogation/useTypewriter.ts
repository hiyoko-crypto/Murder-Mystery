import { useCallback, useEffect, useRef, useState } from 'react'
import type { Message } from '../../types'

/** The suspect's line appearing a character at a time; a tap shows the rest at once. */
export function useTypewriter() {
  const [currentMsg, setCurrentMsg] = useState<Message | null>(null)
  const [displayedText, setDisplayedText] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const onCompleteRef = useRef<(() => void) | null>(null)

  const finish = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    setIsTyping(false)
    const cb = onCompleteRef.current
    onCompleteRef.current = null
    cb?.()
  }, [])

  const startTyping = useCallback((msg: Message, onComplete?: () => void) => {
    setCurrentMsg(msg)
    setDisplayedText('')
    setIsTyping(true)
    onCompleteRef.current = onComplete ?? null
    let i = 0
    timerRef.current = setInterval(() => {
      i++
      setDisplayedText(msg.text.slice(0, i))
      if (i >= msg.text.length) finish()
    }, 45)
  }, [finish])

  const skipTyping = () => {
    if (!isTyping || !currentMsg) return
    setDisplayedText(currentMsg.text)
    finish()
  }

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current) }, [])

  return { currentMsg, displayedText, isTyping, startTyping, skipTyping }
}
