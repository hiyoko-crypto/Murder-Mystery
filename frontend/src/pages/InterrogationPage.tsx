import { useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Lock, Search, Send } from 'lucide-react'
import { useGame } from '../contexts/gameCtx'
import { useLanguage } from '../contexts/languageCtx'
import { useScenario } from '../contexts/scenarioCtx'
import { useCaseNotes } from '../contexts/caseNotesCtx'
import { useSceneTransition } from '../contexts/sceneTransitionContext'
import { sendChat } from '../api/chat'
import { callIndict, CaseClosedError, type IndictFeedback } from '../api/examine'
import NotebookLauncher from '../components/notebook/NotebookLauncher'
import { AppHeader, GoldButton, Panel } from '../components/ui/Noir'
import EndingScreen from '../components/EndingScreen'
import Atmosphere from '../components/Atmosphere'
import SuspectPortrait from '../components/interrogation/SuspectPortrait'
import DialogueBox from '../components/interrogation/DialogueBox'
import ConversationLog from '../components/interrogation/ConversationLog'
import EvidencePicker from '../components/interrogation/EvidencePicker'
import AttemptsMark from '../components/interrogation/AttemptsMark'
import IndictFeedbackPanel from '../components/interrogation/IndictFeedbackPanel'
import { useTypewriter } from '../components/interrogation/useTypewriter'
import { useEndingSequence } from '../components/interrogation/useEndingSequence'
import { useIndictFlash } from '../components/interrogation/useIndictFlash'
import { voiceLinesFor } from '../components/interrogation/voiceLines'
import type { Expression } from '../utils/portraits'
import type { Item, Message } from '../types'
import './InterrogationPage.css'

export default function InterrogationPage() {
  const { id } = useParams<{ id: string }>()
  const { go } = useSceneTransition()
  const { foundItems, refetchState, getConversation, setConversation, attempts, setAttempts } = useGame()
  const { lang, t, tt } = useLanguage()
  const { suspects: getSuspects, items: getItems, locations: getLocations, locationBg, portrait, ownArt } = useScenario()
  const { appendHistory } = useCaseNotes()

  const suspects     = getSuspects(lang)
  const items        = getItems(lang)
  const allLocations = getLocations(lang)

  const [messages, setMessagesLocal] = useState<Message[]>(() => getConversation(id ?? ''))

  const setMessages = (updater: Message[] | ((prev: Message[]) => Message[])) => {
    setMessagesLocal(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      setConversation(id ?? '', next)
      return next
    })
  }
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [showEvidencePanel, setShowEvidencePanel] = useState(false)
  const [selectedEvidence, setSelectedEvidence] = useState<Item | null>(null)
  const { currentMsg: currentSuspectMsg, displayedText, isTyping, startTyping, skipTyping } = useTypewriter()
  const [lastPlayerText, setLastPlayerText] = useState('')
  const [unlockNotice, setUnlockNotice] = useState<{ id: string; name: string } | null>(null)
  const [interrogating, setInterrogating] = useState(false)
  const { confessing, blackout, result: indictResult, confess } = useEndingSequence()
  const { showing: showIndictFlash, flash: flashIndict } = useIndictFlash()
  // Bumped on every send and on cancel — fetchReply checks this after its
  // await to tell whether the player bailed out while waiting, since the
  // backend call itself can't actually be aborted mid-flight (it's already
  // running server-side by the time the response would arrive).
  const requestIdRef = useRef(0)
  // What to restore into the input/evidence chip if the player cancels
  // before the reply comes back, so a mistaken send doesn't lose their text.
  const pendingInputRef = useRef('')
  const pendingEvidenceRef = useRef<Item | null>(null)
  const prevLastPlayerTextRef = useRef('')
  const [indicting, setIndicting] = useState(false)
  // Why the last indictment was turned down (shown while the case goes on)
  const [rejection, setRejection] = useState<{ feedback: IndictFeedback; max: number; remaining: number } | null>(null)
  // Out of indictments: the newspaper reports the case as unsolved
  const [defeat, setDefeat] = useState<{ message: string; feedback: IndictFeedback | null } | null>(null)

  const suspect = suspects.find((s) => s.id === id)

  if (!suspect) return <div>{t('not.found')}</div>

  const suspectLocation = allLocations.find(l => l.suspects.includes(id ?? ''))
  const bgLocationId = suspectLocation?.id ?? id ?? ''
  const bgUrl = locationBg(bgLocationId)

  // Face shown in the portrait slot: calm while questioned, shaken while
  // accused, resigned once the confession starts.
  const expression: Expression = confessing ? 'resigned' : interrogating ? 'nervous' : 'neutral'
  const resignedPortrait = portrait(suspect.id, 'resigned')

  if (defeat) {
    return <EndingScreen suspectName={suspect.name} message={defeat.message} defeat={{ feedback: defeat.feedback }} />
  }

  if (indictResult) {
    return <EndingScreen suspectName={suspect.name} portrait={resignedPortrait} confession={indictResult.confession} message={indictResult.message} />
  }

  const foundEvidenceItems = items.filter((item) => foundItems.includes(item.id))

  const deliverReply = (msg: Message, onComplete?: () => void) => {
    setMessages((prev) => [...prev, msg])
    startTyping(msg, onComplete)
    setLoading(false)
  }

  const voice = voiceLinesFor(suspect.id, lang, ownArt)

  const getErrorReply = (): Message =>
    ({ role: 'suspect', text: tt('…（通信エラー。バックエンドを確認してください）', '…(Connection error. Please check the backend.)') })

  const fetchReply = async (messageText: string, requestId: number) => {
    try {
      const res = await sendChat(suspect.id, messageText, lang)
      // Player hit cancel while this was in flight — the backend has already
      // processed it by now regardless, but there's nothing left to show for
      // it: skip displaying the reply and skip recording it as a statement.
      if (requestIdRef.current !== requestId) return

      const truncated = messageText.length > 40 ? `${messageText.slice(0, 40)}…` : messageText
      appendHistory({
        type: 'chat',
        suspectId: suspect.id,
        summary: tt(`${suspect.name}に「${truncated}」と質問`, `Asked ${suspect.name}: "${truncated}"`),
      })
      const unlocked = res.unlocked_location
      const announceUnlock = async () => {
        if (!unlocked) return
        await refetchState()
        const locName = allLocations.find(l => l.id === unlocked)?.name ?? unlocked
        const text = tt(`🗺️ 新しい場所が解放されました：${locName}`, `🗺️ New area unlocked: ${locName}`)
        setMessages(prev => [...prev, { role: 'system', text }])
        setUnlockNotice({ id: unlocked, name: locName })
        appendHistory({
          type: 'unlock_location',
          locationId: unlocked,
          suspectId: suspect.id,
          summary: tt(`${suspect.name}との会話で${locName}が解放された`, `Talking to ${suspect.name} unlocked ${locName}`),
        })
      }

      await announceUnlock()
      deliverReply({ role: 'suspect', text: res.text })
    } catch (err) {
      if (requestIdRef.current !== requestId) return
      console.warn('API unavailable:', err)
      deliverReply(getErrorReply())
    }
  }

  // 追及モードに入る瞬間だけ一瞬「起訴！」のスタンプを出し、決まり文句の
  // 「犯人はあなただ！」→「なぜそう思うんですか？」を静的に（API を呼ばず）
  // 差し込んで追及の空気を作る。追及中は送信ボタンがなく、入力した推理は
  // 「推理を提出する」で一度だけ判定に回る（fileIndictment参照）。
  const startInterrogating = () => {
    setInterrogating(true)
    setShowEvidencePanel(false)
    flashIndict()

    const openingLine = tt('犯人はあなただ！', `You're the culprit!`)
    const openingReply: Message = { role: 'suspect', text: voice.accused }
    setLastPlayerText(openingLine)
    setMessages(prev => [...prev, { role: 'player', text: openingLine }, openingReply])
    startTyping(openingReply)
  }

  // Backing off an accusation that didn't land: the suspect has something to say about it.
  const stopInterrogating = () => {
    setInterrogating(false)
    if (confessing) return
    const pool = voice.exasperated
    deliverReply({ role: 'suspect', text: pool[Math.floor(Math.random() * pool.length)] })
  }

  // 推理を提出する: the one place the verdict is asked for. An unreadable
  // reasoning (extraction_error) does not use up an indictment: just try again.
  const fileIndictment = async () => {
    const text = input.trim()
    const evidenceItem = selectedEvidence
    if (!interrogating || (!text && !evidenceItem) || loading || isTyping || indicting) return
    const reason = evidenceItem ? `${evidenceItem.name}：${text}` : text
    const displayText = evidenceItem
      ? text
        ? `${t('interro.present.fmt')}${evidenceItem.emoji} ${evidenceItem.name}｜${text}`
        : `${evidenceItem.emoji} ${evidenceItem.name} ${t('interro.present')}`
      : text
    // give the text back if no verdict comes, so it can be filed again
    const restore = () => {
      setInput(text)
      setSelectedEvidence(evidenceItem)
    }
    setInput('')
    setSelectedEvidence(null)
    setLastPlayerText(displayText)
    setMessages(prev => [...prev, { role: 'player', text: displayText, presentedItemId: evidenceItem?.id }])
    setIndicting(true)
    try {
      const res = await callIndict(suspect.id, reason, lang)
      const feedback = res.feedback ?? null
      if (feedback?.failure_reasons?.includes('extraction_error')) {
        restore()
        deliverReply({ role: 'suspect', text: tt('…（推理をうまく読み取れませんでした。もう一度、推理を提出してください）', '…(Your reasoning could not be read. Please submit it again.)') })
        return
      }
      setAttempts({ max: res.max_attempts, remaining: res.remaining_attempts })

      if (res.won) {
        appendHistory({
          type: 'indict',
          suspectId: suspect.id,
          summary: tt(`${suspect.name}を犯人とする推理を提出し、自白させた`, `Submitted the reasoning against ${suspect.name}, who confessed`),
        })
        // res.message is the scenario's own explanation (third person, for the ending screen):
        // a fixed confession line plays as the dialogue instead
        const confessionLine: Message = { role: 'suspect', text: voice.confess }
        deliverReply(confessionLine, confess({ message: res.message, confession: confessionLine.text }))
        return
      }

      // the first sentence of the verdict's summary is enough for the record; cut long ones with an ellipsis
      const first = (feedback?.summary ?? '').split(/(?<=[。.!?！？])\s*/)[0] ?? ''
      const brief = first.length > 60 ? `${first.slice(0, 60)}…` : first
      appendHistory({
        type: 'indict',
        suspectId: suspect.id,
        summary: tt(
          `${suspect.name}を犯人とする推理を提出したが退けられた（残り${res.remaining_attempts}回）${brief ? `：${brief}` : ''}`,
          `Submitted the reasoning against ${suspect.name}, rejected (${res.remaining_attempts} left)${brief ? `: ${brief}` : ''}`,
        ),
      })
      if (res.game_status === 'lost') {
        setDefeat({ message: feedback?.solution_explanation || res.message, feedback })
        return
      }
      // The case goes on
      if (feedback) setRejection({ feedback, max: res.max_attempts, remaining: res.remaining_attempts })
    } catch (err) {
      if (err instanceof CaseClosedError) {
        await refetchState()
      } else {
        console.warn('indict failed:', err)
        restore()
        // The AI can also fail after the verdict (while it is translated), and then the submission is
        // used up: say that none was used only when the count confirms it.
        if (await refetchState() === attempts.remaining) {
          deliverReply({ role: 'suspect', text: tt('…（通信エラー。提出回数は減っていません。もう一度提出してください）', '…(Connection error. You have not used up a submission. Please submit it again.)') })
          return
        }
      }
      deliverReply(getErrorReply())
    } finally {
      setIndicting(false)
    }
  }

  const handleSend = () => {
    const hasText = input.trim().length > 0
    const hasEvidence = selectedEvidence !== null
    if ((!hasText && !hasEvidence) || loading || isTyping) return

    const evidenceItem = selectedEvidence
    const displayText = hasEvidence
      ? hasText
        ? `${t('interro.present.fmt')}${evidenceItem!.emoji} ${evidenceItem!.name}｜${input.trim()}`
        : `${evidenceItem!.emoji} ${evidenceItem!.name} ${t('interro.present')}`
      : input.trim()

    pendingInputRef.current = input.trim()
    pendingEvidenceRef.current = evidenceItem
    prevLastPlayerTextRef.current = lastPlayerText

    setInput('')
    setSelectedEvidence(null)
    setUnlockNotice(null)
    setLastPlayerText(displayText)

    const playerMsg: Message = {
      role: 'player',
      text: displayText,
      presentedItemId: evidenceItem?.id,
    }
    setMessages((prev) => [...prev, playerMsg])
    setLoading(true)
    const requestId = ++requestIdRef.current
    fetchReply(displayText, requestId)
  }

  // Backs out of a send while the reply is still loading — the backend call
  // itself keeps running (see fetchReply's requestId check), but the pending
  // question is pulled back out of the chat and the input/evidence chip are
  // restored so a mistaken send can be corrected without losing it.
  const cancelSend = () => {
    if (!loading) return
    requestIdRef.current++
    setLoading(false)
    setMessages(prev => prev.slice(0, -1))
    setLastPlayerText(prevLastPlayerTextRef.current)
    setInput(pendingInputRef.current)
    setSelectedEvidence(pendingEvidenceRef.current)
  }

  const inputDisabled = loading || isTyping || indicting

  return (
    <div className="noir">
      <div
        className={`nr-scene iv${interrogating ? ' is-accusing' : ''}`}
        style={{ backgroundImage: `url(${bgUrl})` }}
      >
        <Atmosphere mood="tense" />
        <div className={`iv__blackout${blackout ? ' is-on' : ''}`} aria-hidden="true" />
        {showIndictFlash && (
          <div className="iv-flash">
            <span className="nr-gold-text">{tt('犯人はあなただ', "J'accuse!")}</span>
          </div>
        )}

        <AppHeader
          sectionJa={interrogating ? tt('推理の提出', 'Submit Your Reasoning') : tt('尋問', 'Interrogation')}
          sectionEn={lang === 'ja' ? (interrogating ? 'Submit Your Reasoning' : 'Interrogation') : undefined}
          right={
            <>
              <GoldButton size="sm" label={tt('戻る', 'Back')} icon={<ArrowLeft size={16} />} onClick={() => go(-1, 'step')} />
              <NotebookLauncher className="nr-btn--sm" />
            </>
          }
        />

        <div className="iv__body">
          {/* ── Left: character + dialogue ── */}
          <section className="iv__stage">

            <SuspectPortrait suspectId={suspect.id} expression={expression} />

            <div className="iv__nameplate">{suspect.name}</div>

            <DialogueBox
              playerLine={lastPlayerText}
              suspectMsg={currentSuspectMsg}
              displayedText={displayedText}
              isTyping={isTyping}
              loading={loading}
              onSkip={skipTyping}
              onCancel={cancelSend}
            />

            {unlockNotice && !isTyping && (
              <Panel className="iv__unlock">
                <Lock size={20} className="iv__unlock-icon" />
                <span>{tt(`新しい場所が解放されました：${unlockNotice.name}`, `New area unlocked: ${unlockNotice.name}`)}</span>
                <GoldButton size="sm" label={tt('移動する', 'Go there')} chevron onClick={() => go(`/location/${unlockNotice.id}`)} />
              </Panel>
            )}
          </section>

          {/* ── Right: log, evidence, input ── */}
          <Panel className="iv__side">
            <ConversationLog messages={messages} suspectId={suspect.id} suspectName={suspect.name} />

            <EvidencePicker
              items={foundEvidenceItems}
              open={showEvidencePanel}
              onToggle={() => setShowEvidencePanel(v => !v)}
              selected={selectedEvidence}
              onSelect={(item) => {
                setSelectedEvidence(item)
                setShowEvidencePanel(false)
              }}
              onClear={() => setSelectedEvidence(null)}
              disabled={inputDisabled}
            />

            {interrogating && (
              <div className="iv__attempts">
                <AttemptsMark max={attempts.max} remaining={attempts.remaining} />
              </div>
            )}

            <div className="iv__input-row">
              <textarea
                className="iv__input"
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  // Enter sends; Shift+Enter starts a new line (not while a Japanese IME is converting)
                  // while accusing, Enter is only a new line: the button alone files the indictment
                  if (!interrogating && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    handleSend()
                  }
                }}
                placeholder={
                  selectedEvidence
                    ? t('interro.comment')
                    : interrogating
                      ? tt('推理を入力して「推理を提出する」を押してください', 'Write your reasoning, then press "Submit your reasoning".')
                      : t('interro.question')
                }
                disabled={inputDisabled}
                autoFocus
              />
              {!interrogating && (
                <button
                  className="iv__send"
                  onClick={handleSend}
                  disabled={inputDisabled || (!input.trim() && !selectedEvidence)}
                  title={t('interro.send')}
                >
                  <Send size={18} />
                </button>
              )}
            </div>

            {interrogating ? (
              <>
                <GoldButton
                  className="iv__indict"
                  label={indicting ? tt('判定中…', 'Judging…') : tt('推理を提出する', 'Submit your reasoning')}
                  icon={indicting ? <Loader2 size={18} className="nr-spin" /> : undefined}
                  disabled={(!input.trim() && !selectedEvidence) || inputDisabled}
                  onClick={fileIndictment}
                />
                <GoldButton label={tt('尋問に戻る', 'Back to questioning')} icon={<Search size={18} />} onClick={stopInterrogating} disabled={indicting} />
              </>
            ) : (
              <GoldButton
                className="iv__indict"
                label={tt('犯人はあなただ！', "You're the culprit!")}
                onClick={startInterrogating}
              />
            )}
          </Panel>
        </div>

        {rejection && (
          <IndictFeedbackPanel
            feedback={rejection.feedback}
            max={rejection.max}
            remaining={rejection.remaining}
            onClose={() => go(-1, 'step')} // back to the location, to look for what was missing
          />
        )}
      </div>
    </div>
  )
}
