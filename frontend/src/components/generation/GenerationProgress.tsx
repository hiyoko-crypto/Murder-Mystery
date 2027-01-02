import { useEffect, useState } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { STAGES } from './stages'
import type { ScenarioGeneration } from './useScenarioGeneration'

function useElapsed(since: number, running: boolean): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** The steps of the generation, with the one under way (or the one that failed) marked. */
export default function GenerationProgress({ generation }: { generation: ScenarioGeneration }) {
  const { tt } = useLanguage()
  const { job, phase, startedAt, joined, offline } = generation
  const running = phase === 'running'
  const elapsed = useElapsed(startedAt, running)
  const done = job?.completed_steps ?? 0
  const total = job?.total_steps ?? STAGES.length

  return (
    <div className="gen__progress">
      <div
        className="gen__bar"
        role="progressbar"
        aria-label={tt('生成の進み具合', 'Generation progress')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ol className="gen__steps">
        {STAGES.map((stage, i) => {
          const state = i < done ? 'done' : i > done ? 'waiting' : running ? 'now' : 'failed'
          return (
            <li key={stage.id} className={`is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="gen__step-mark" aria-hidden="true">
                {state === 'done' && <Check size={16} />}
                {state === 'now' && <Loader2 size={16} className="nr-spin" />}
                {state === 'failed' && <X size={16} />}
              </span>
              {tt(stage.ja, stage.en)}
            </li>
          )
        })}
      </ol>
      {running && (
        <div className="gen__status">
          {startedAt > 0 && !joined && <p>{tt(`経過時間 ${elapsed}`, `Elapsed ${elapsed}`)}</p>}
          {joined && <p>{tt('先に始まっていた別の生成の進み具合です。入力した内容は、これが終わってから生成できます。', 'This is another generation that had already started. Yours can be started once it ends.')}</p>}
          {offline && <p className="is-error" role="status">{tt('進み具合を確認できません。つながり次第、表示を再開します…', 'Cannot check the progress. It will resume once the connection is back…')}</p>}
          <p>{tt('数分以上かかることがあります。この紙を閉じても生成は続きます。', 'This can take several minutes or more. It goes on even if you close this sheet.')}</p>
        </div>
      )}
    </div>
  )
}
