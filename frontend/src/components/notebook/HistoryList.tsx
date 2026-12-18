import { useEffect, useRef, useState } from 'react'
import { MessageCircle, Search, KeyRound, Gavel } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useCaseNotes, type HistoryEntry, type HistoryEventType } from '../../contexts/caseNotesCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { portraitUrl } from '../../utils/portraits'
import ItemIcon from '../ItemIcon'
import Polaroid from './Polaroid'
import EmptySpread from './EmptySpread'
import './HistoryList.css'

const HISTORY_ICON: Record<HistoryEventType, typeof Search> = {
  chat: MessageCircle,
  unlock_location: KeyRound,
  examine_location: Search,
  indict: Gavel,
}

const HISTORY_LABEL: Record<HistoryEventType, { ja: string; en: string }> = {
  chat: { ja: '聞き込み', en: 'Questioned' },
  unlock_location: { ja: '新しい場所', en: 'New place' },
  examine_location: { ja: '現場の調査', en: 'Examined' },
  indict: { ja: '追及', en: 'Confronted' },
}

/** 記録: the log of what the detective did. List on the left page, the chosen entry on the right. */
export default function HistoryList() {
  const { lang, tt } = useLanguage()
  const { history } = useCaseNotes()
  const { suspects, locations, items, locationBg } = useScenario()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const activeRef = useRef<HTMLButtonElement | null>(null)

  // Open on the newest entry: scroll the list so the selection is in view.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  if (history.length === 0) return <EmptySpread text={tt('まだ記録がありません。', 'No activity yet.')} />

  const selected: HistoryEntry = history.find(e => e.id === selectedId) ?? history[history.length - 1]
  const suspect = selected.suspectId ? suspects(lang).find(s => s.id === selected.suspectId) : undefined
  const location = selected.locationId ? locations(lang).find(l => l.id === selected.locationId) : undefined
  const allItems = items(lang)
  const entryItems = (selected.itemIds ?? []).map(id => allItems.find(i => i.id === id)).filter((i): i is NonNullable<typeof i> => !!i)

  // The photo: where it happened, otherwise who was there, otherwise the clue.
  let photo: React.ReactNode = null
  let caption = ''
  if (selected.type === 'chat' || selected.type === 'indict') {
    const src = selected.suspectId ? portraitUrl(selected.suspectId, 'neutral') : undefined
    if (src) photo = <img src={src} alt="" />
    caption = suspect?.name ?? ''
  } else if (selected.locationId) {
    photo = <img src={locationBg(selected.locationId)} alt="" />
    caption = location?.name ?? ''
  }

  return (
    <>
      <div className="nb-leaf nb-leaf--left">
        <h3 className="nb-leaf__title">{tt('捜査の記録', 'Case log')}</h3>
        <ol className="hist-list">
          {history.map((entry, i) => {
            const Icon = HISTORY_ICON[entry.type]
            const active = entry.id === selected.id
            return (
              <li key={entry.id}>
                <button
                  ref={active ? activeRef : undefined}
                  className={`hist-row${active ? ' is-active' : ''}`}
                  onClick={() => setSelectedId(entry.id)}
                >
                  <span className="hist-row__no">{String(i + 1).padStart(2, '0')}</span>
                  <Icon size={15} className="hist-row__icon" />
                  <span className="hist-row__text">{entry.summary}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="nb-leaf nb-leaf--right">
        <div className="hist-detail">
          <div className="hist-detail__photo">
            <Polaroid caption={caption} size="lg">{photo}</Polaroid>
          </div>
          <p className="hist-detail__kind">
            <span>No.{String(history.indexOf(selected) + 1).padStart(2, '0')}</span>
            {tt(HISTORY_LABEL[selected.type].ja, HISTORY_LABEL[selected.type].en)}
          </p>
          <p className="hist-detail__summary">{selected.summary}</p>
          {entryItems.length > 0 && (
            <ul className="hist-detail__items">
              {entryItems.map(item => (
                <li key={item.id}>
                  <span className="hist-detail__thumb"><ItemIcon itemId={item.id} emoji={item.emoji} /></span>
                  {item.name}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}
