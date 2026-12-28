import { useEffect, useRef, useState } from 'react'
import { useGame } from '../../contexts/gameCtx'
import { useLanguage } from '../../contexts/languageCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { useCaseNotes } from '../../contexts/caseNotesCtx'
import { examineItem } from '../../api/examine'
import { allClues, getExamine, isRevealed } from '../../utils/gameProgress'
import { playCue } from '../../utils/sound'

export interface Discovery {
  itemId: string
  text: string
  emoji: string
  name: string
}

/**
 * 「調べる」 on the location screen. One press = one step: the first press searches the
 * room, each press after that shows the next clue, and the last one says there is
 * nothing more. Poirot's words go through `say`, the small green line through `setNote`.
 */
export function useExamine(
  id: string,
  locationName: string,
  say: (line: string) => void,
  setNote: (note: string | null) => void,
) {
  const { refetchState, holdItems, releaseItem } = useGame()
  const { lang, tt } = useLanguage()
  const { scenario, locations: getLocations, items: getItems } = useScenario()
  const { appendHistory } = useCaseNotes()
  const placeName = (locId: string) => getLocations(lang).find(l => l.id === locId)?.name ?? locId

  /** Search a place now and keep its clues hidden until they are shown on screen. */
  const prefetch = (locId: string, isCancelled = () => false) =>
    getExamine(locId, lang).then(r => {
      if (r && !isCancelled()) holdItems(allClues(r).map(i => i.id))
    })

  const [examining, setExamining] = useState(false)
  const cluesRef = useRef<Discovery[] | null>(null)
  const cursorRef = useRef(0)
  // The clue Poirot is looking at
  const [shown, setShown] = useState<Discovery | null>(null)
  // What Poirot is thinking while he waits for the search to finish
  const [thought, setThought] = useState<string | null>(null)

  // Start examining in the background as soon as Poirot arrives: the first Japanese
  // examine can take a while (the backend translates each clue), and what it finds
  // stays hidden until the player actually presses Examine.
  useEffect(() => {
    let cancelled = false
    void prefetch(id, () => cancelled)
    return () => { cancelled = true }
    // prefetch only closes over id, lang and holdItems
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lang, holdItems])

  // Looking at a clue also "examines" it on the backend, which can open a new place.
  // Only clues that open a place need it (the call also makes the local LLM translate the
  // clue: slow, and it queues up the next Examine behind it).
  const examineClueInBackground = async (d: Discovery) => {
    try {
      const res = await examineItem(d.itemId, lang)
      if (!res.unlocked_location) return
      const locName = placeName(res.unlocked_location)
      appendHistory({
        type: 'unlock_location',
        locationId: res.unlocked_location,
        itemIds: [d.itemId],
        summary: lang === 'ja'
          ? `${d.name}を調べ、${locName}が解放された`
          : `Examining ${d.name} unlocked ${locName}`,
      })
      await refetchState()
    } catch {
      // the clue still counts as found
    }
  }

  const examine = async () => {
    if (examining) return

    if (!cluesRef.current) {
      setExamining(true)
      say(tt('……さて、調べてみよう。', 'Now then… let us have a look.'))
      const musings = lang === 'ja'
        ? ['机の上、床の下……何か見落としていないか。', '小さな違和感こそが、真実への入り口だ。', 'ふむ……もう少し、じっくり見てみよう。']
        : ['The desk, the floor… is there something I have missed?', 'A small oddity is the doorway to the truth.', 'Hm… let me look a little more closely.']
      let next = 0
      setThought(musings[next++])
      const ticker = setInterval(() => setThought(musings[next++ % musings.length]), 3800)
      try {
        const result = await getExamine(id, lang)
        if (!result) throw new Error('examine failed')
        const items = getItems(lang)
        cluesRef.current = allClues(result).map(b => ({
          itemId: b.id,
          text: b.description,
          emoji: items.find(i => i.id === b.id)?.emoji ?? '📦',
          name: b.name,
        }))
      } catch {
        say(tt('……うまくいかないな。もう一度調べてみよう。', 'Hm, that did not work. Let us try again.'))
        return
      } finally {
        clearInterval(ticker)
        setThought(null)
        setExamining(false)
      }
    }

    const clues = cluesRef.current
    if (cursorRef.current >= clues.length) {
      setShown(null)
      say(clues.length === 0 ? tt('なにもないな。', 'Nothing here.') : tt('もう何も出てこないようだ。', 'Nothing more, it seems.'))
      return
    }
    const d = clues[cursorRef.current++]
    // "New" means this play-through has not shown it yet. The backend's newly/already-found split is
    // not used: after a reload it remembers items the screen never showed.
    const fresh = !isRevealed(d.itemId)
    releaseItem(d.itemId)
    setShown(d)
    playCue('found')
    say(tt(`${d.name}を発見した。`, `Found it: ${d.name}.`))
    // The backend reports an unlock only on its first call (not after a reload), so the
    // announcement comes from the scenario's own clue -> place link, the moment the clue shows.
    const opens = scenario?.reveals[d.itemId]
    if (fresh) {
      if (opens) {
        const name = placeName(opens)
        setNote(tt(`${name}が開放されました`, `${name} is now open`))
        // Start searching that place now, so it is ready by the time Poirot walks there.
        void prefetch(opens)
      }
      appendHistory({
        type: 'examine_location',
        locationId: id,
        itemIds: [d.itemId],
        summary: lang === 'ja' ? `${locationName}を調べ、${d.name}を発見` : `Examined ${locationName}, found ${d.name}`,
      })
    }
    if (opens) void examineClueInBackground(d)
    if (cursorRef.current < clues.length) return
    await refetchState()
  }

  return {
    examining,
    examine,
    shown,
    hideClue: () => setShown(null),
    thought,
    dismissThought: () => setThought(null),
  }
}
