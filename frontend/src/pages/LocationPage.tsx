import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { BookOpen, DoorOpen, Loader2, Menu, MapPin, MessageSquare, Search } from 'lucide-react'
import { useGame } from '../contexts/gameCtx'
import { useLanguage } from '../contexts/languageCtx'
import { useScenario } from '../contexts/scenarioCtx'
import { hasSeenOnMap, hasVisited, hasVisitedAny, markSeenOnMap, markVisited } from '../utils/gameProgress'
import ConfirmResetDialog from '../components/ConfirmResetDialog'
import NotebookLauncher from '../components/notebook/NotebookLauncher'
import BgCredit from '../components/BgCredit'
import PoirotBox from '../components/PoirotBox'
import ThoughtBubble from '../components/ThoughtBubble'
import Atmosphere from '../components/Atmosphere'
import { AppHeader, GoldButton, Panel } from '../components/ui/Noir'
import { useExamine } from '../components/location/useExamine'
import ClueShowcase from '../components/location/ClueShowcase'
import TalkPanel from '../components/location/TalkPanel'
import MapOverlay from '../components/location/MapOverlay'
import CaseFileOverlay from '../components/location/CaseFileOverlay'
import { moodForLocation } from '../utils/atmosphereMood'
import './LocationPage.css'

/** What is open over the scene. */
type Overlay = 'none' | 'talk' | 'move' | 'casefile'

// Keyed by location id so all local state (open panel, discoveries, overlays)
// resets when moving to another location.
export default function LocationPage() {
  const { id } = useParams<{ id: string }>()
  return <LocationView key={id} id={id ?? ''} />
}

/** The place is not in the selected case (yet): still loading, or a reload / an old link. */
function LocationNotFound({ loading }: { loading: boolean }) {
  const navigate = useNavigate()
  const { tt } = useLanguage()
  return (
    <div className="noir">
      <div className="nr-scene nr-desk loc-lost">
        {loading ? (
          <p className="loc-lost__msg"><Loader2 size={22} className="nr-spin" /> {tt('読み込み中…', 'Loading…')}</p>
        ) : (
          <Panel className="loc-lost__panel">
            <p className="loc-lost__msg">{tt('この場所は、いま選んでいる事件の中に見つかりませんでした。', 'This place is not part of the case you have selected.')}</p>
            <GoldButton variant="primary" label={tt('事件を選び直す', 'Choose a case')} onClick={() => navigate('/scenario-select')} />
          </Panel>
        )}
      </div>
    </div>
  )
}

function LocationView({ id }: { id: string }) {
  const navigate = useNavigate()
  const { unlockedLocations, resetGame } = useGame()
  const { lang, t, tt } = useLanguage()
  const { loading: scenarioLoading, locations: getLocations, suspects: getSuspects, locationBg } = useScenario()

  const location = getLocations(lang).find((l) => l.id === id)
  const [overlay, setOverlay] = useState<Overlay>('none')
  const toggle = (o: Overlay) => setOverlay(cur => (cur === o ? 'none' : o))
  const [mapNew, setMapNew] = useState<string[]>([])

  // Poirot (the player) comments on what he sees; the first line depends on whether
  // this is the first place he has walked into (the crime scene) or a later one.
  const [poirot, setPoirot] = useState(() => {
    if (hasVisited(id)) return tt('さて、次はどうしようか。', 'Now, what next?')
    return hasVisitedAny()
      ? tt(`ここは${location?.name ?? ''}か。何か手がかりがあるだろうか。`, `So this is ${location?.name ?? ''}. Let us see what it holds.`)
      : tt('ここが殺人の現場か……。空気が重いな。', 'So this is where it happened… The air is heavy.')
  })
  // Small green system line under Poirot's words, e.g. when a clue opens a new place
  const [note, setNote] = useState<string | null>(null)
  const say = (line: string) => {
    setNote(null)
    setPoirot(line)
  }

  const { examining, examine, shown, hideClue, thought, dismissThought } = useExamine(id, location?.name ?? '', say, setNote)

  // Main menu confirm
  const [showMenuConfirm, setShowMenuConfirm] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    markVisited(id)
  }, [id])

  if (!location) return <LocationNotFound loading={scenarioLoading} />

  const suspectsHere = getSuspects(lang).filter((s) => location.suspects.includes(s.id))

  const handleExamine = () => {
    setOverlay('none')
    void examine()
  }

  const openMap = () => {
    if (overlay !== 'move') {
      hideClue()
      // Places that became reachable since the map was last opened get a NEW badge, once
      setMapNew(unlockedLocations.filter(l => l !== id && !hasSeenOnMap(l)))
      markSeenOnMap(unlockedLocations)
    }
    toggle('move')
  }

  const handleConfirmReturn = async () => {
    setResetting(true)
    await resetGame()
    navigate('/')
  }

  return (
    <div className="noir">
      <div className="nr-scene loc" style={{ backgroundImage: `url(${locationBg(location.id)})` }}>
        <Atmosphere mood={moodForLocation(location.id)} />
        <AppHeader
          right={
            <GoldButton size="sm" label={tt('メインメニューに戻る', 'Back to Main Menu')} icon={<Menu size={16} />} onClick={() => setShowMenuConfirm(true)} />
          }
        />

        {thought && <ThoughtBubble key={thought} text={thought} onTap={dismissThought} />}
        {shown && <ClueShowcase key={shown.itemId} clue={shown} onClose={hideClue} />}

        <div className="loc__body">
          <div className="loc__title">
            <h1 className="loc__name">
              <MapPin size={26} className="loc__pin" />
              {location.name}
            </h1>
            {/* Descriptions are not translated yet, so only show them in English mode. */}
            {lang === 'en' && location.description && <p className="loc__desc">{location.description}</p>}
          </div>
          {overlay === 'talk' && <TalkPanel suspects={suspectsHere} onClose={() => setOverlay('none')} />}
        </div>

        <PoirotBox key={poirot} text={poirot} note={note} />

        <Panel className="loc__actions">
          <GoldButton
            label={t('loc.examine')}
            icon={examining ? <Loader2 size={28} className="nr-spin" /> : <Search size={28} />}
            onClick={handleExamine}
            disabled={examining}
          />
          <GoldButton
            label={t('loc.talk')}
            icon={<MessageSquare size={28} />}
            onClick={() => {
              hideClue()
              toggle('talk')
            }}
            disabled={suspectsHere.length === 0}
          />
          <GoldButton label={tt('移動', 'Move')} icon={<DoorOpen size={28} />} onClick={openMap} />
          <span className="loc__actions-sep" />
          <GoldButton variant="paper" label={tt('事件概要', 'Case File')} icon={<BookOpen size={24} />} onClick={() => setOverlay('casefile')} />
          <NotebookLauncher className="nr-btn--teal" />
        </Panel>

        {overlay === 'move' && (
          <MapOverlay currentId={id} unlocked={unlockedLocations} newIds={mapNew} onClose={() => setOverlay('none')} />
        )}
        {overlay === 'casefile' && <CaseFileOverlay onClose={() => setOverlay('none')} />}

        <ConfirmResetDialog
          open={showMenuConfirm}
          resetting={resetting}
          onCancel={() => setShowMenuConfirm(false)}
          onConfirm={handleConfirmReturn}
        />

        {overlay !== 'casefile' && <BgCredit locationId={location.id} className="loc-credit" />}
      </div>
    </div>
  )
}
