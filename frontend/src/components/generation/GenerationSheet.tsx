import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import GenerationForm from './GenerationForm'
import GenerationProgress from './GenerationProgress'
import type { GenerationFailure, ScenarioGeneration } from './useScenarioGeneration'
import './GenerationSheet.css'

/** What went wrong, and what the player can do about it. */
function failureText(failure: GenerationFailure, tt: (ja: string, en: string) => string): string {
  switch (failure.code) {
    case 'validation_failed':
      return tt('できあがった事件が、推理で解けるかの確認を通りませんでした。もう一度試すと通ることがあります。', 'The case did not pass the check that it can be solved. Trying again may work.')
    case 'registration_failed':
      return tt('事件を保存できませんでした。バックエンドのログを確認してください。', 'The case could not be saved. Check the backend log.')
    case 'rejected':
      return tt('この内容では生成を始められませんでした。', 'The generation could not be started with these conditions.')
    case 'job_lost':
      return tt('生成の記録が見つかりません。途中でバックエンドが再起動したようです。', 'The generation is no longer on record. The backend seems to have been restarted.')
    case 'unreachable':
      return tt('バックエンドに接続できませんでした。起動しているか確認してください。', 'Could not reach the backend. Check that it is running.')
    default:
      return tt('AIが事件を作れませんでした。選んだAIが起動しているか、モデル名が正しいかを確認してください。', 'The AI could not make a case. Check that it is running and that the model name is right.')
  }
}

/** The sheet for having a new case made: the conditions, then the progress, then how it ended. */
export default function GenerationSheet({ generation, newTitle, onClose }: {
  generation: ScenarioGeneration
  /** The finished case's title, once the case list has it */
  newTitle?: string
  onClose: () => void
}) {
  const { tt } = useLanguage()
  const { phase, failure, request, start, dismiss } = generation

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const heading = {
    idle: tt('新しい事件を作る', 'A New Case'),
    running: tt('事件を作っています', 'Writing the Case'),
    succeeded: tt('新しい事件ができました', 'A New Case Is Ready'),
    failed: tt('事件を作れませんでした', 'The Case Was Not Made'),
  }[phase]

  // In a portal: inside the notebook, the 3D transform would capture `position: fixed`
  return createPortal(
    <div className="nr-scrim gen-scrim" role="dialog" aria-modal="true" aria-label={heading}>
      <article className="gen">
        <header className="gen__head">
          <h2>{heading}</h2>
          <button className="nr-close nr-close--paper" onClick={onClose} aria-label={tt('閉じる', 'Close')} autoFocus><X size={16} /></button>
        </header>

        {phase === 'idle' && <GenerationForm initial={request} onSubmit={start} />}

        {phase === 'running' && (
          <>
            <GenerationProgress generation={generation} />
            <footer className="gen__foot">
              <button className="nr-sheet-btn nr-sheet-btn--plain" onClick={onClose}>{tt('閉じて待つ', 'Close and wait')}</button>
            </footer>
          </>
        )}

        {phase === 'succeeded' && (
          <>
            <div className="gen__result">
              {newTitle && <p className="gen__newtitle">{newTitle}</p>}
              <p>{tt('事件ファイルの一覧に加わりました。一覧から選ぶと遊べます。', 'It has been added to the case files. Pick it there to play.')}</p>
            </div>
            <footer className="gen__foot">
              <button className="nr-sheet-btn" onClick={onClose}>{tt('一覧で見る', 'See it in the list')}</button>
            </footer>
          </>
        )}

        {phase === 'failed' && failure && (
          <>
            {generation.job && <GenerationProgress generation={generation} />}
            <div className="gen__error" role="alert">
              <p>{failureText(failure, tt)}</p>
              {failure.detail && <p className="gen__error-detail">{failure.detail}</p>}
            </div>
            <footer className="gen__foot">
              <button className="nr-sheet-btn nr-sheet-btn--plain" onClick={dismiss}>{tt('条件を変える', 'Change the conditions')}</button>
              {request && <button className="nr-sheet-btn" onClick={() => start(request)}>{tt('同じ条件で再試行', 'Try again')}</button>}
            </footer>
          </>
        )}
      </article>
    </div>,
    document.body,
  )
}
