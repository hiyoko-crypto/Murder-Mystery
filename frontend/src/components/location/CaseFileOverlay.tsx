import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { fetchBriefing, type BriefingResult } from '../../api/examine'
import CaseFileOnDesk from '../CaseFileOnDesk'
import './CaseFileOverlay.css'

/** 「事件概要」 from the location screen: the same case file as after picking the case. */
export default function CaseFileOverlay({ onClose }: { onClose: () => void }) {
  const { lang, tt } = useLanguage()
  const { scenario } = useScenario()
  const scenarioId = scenario?.scenarioId ?? ''
  const [briefing, setBriefing] = useState<BriefingResult | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchBriefing(scenarioId, lang)
      .then(b => { if (!cancelled) setBriefing(b) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [scenarioId, lang])

  return (
    <div className="nr-scrim" onClick={onClose}>
      <div className="loc-casefile" onClick={e => e.stopPropagation()}>
        {!briefing && !failed && <p className="loc__stage-msg">{tt('読み込み中…', 'Loading…')}</p>}
        {failed && <p className="loc__stage-msg">{tt('事件概要を読み込めませんでした。', 'Could not load the case file.')}</p>}
        {briefing && <CaseFileOnDesk briefing={briefing} />}
        <button className="nr-close nr-close--paper loc-casefile__close" onClick={onClose} aria-label={tt('閉じる', 'Close')}>
          <X size={18} />
        </button>
      </div>
    </div>
  )
}
