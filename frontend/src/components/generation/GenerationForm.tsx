import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { fetchGenerationModels, type GenerationDifficulty, type GenerationModel, type GenerationRequest } from '../../api/generation'
import { useLanguage } from '../../contexts/languageCtx'

const SUSPECT_COUNTS = [null, 3, 4, 5]
const COMPLEXITIES: { value: GenerationDifficulty | null; ja: string; en: string }[] = [
  { value: null, ja: 'おまかせ', en: 'Any' },
  { value: 'easy', ja: 'やさしい', en: 'Easy' },
  { value: 'normal', ja: 'ふつう', en: 'Normal' },
  { value: 'hard', ja: '難しい', en: 'Hard' },
]

/** The conditions for a new case. `initial` is what was sent last time. */
export default function GenerationForm({ initial, onSubmit }: {
  initial: GenerationRequest | null
  onSubmit: (request: GenerationRequest) => void
}) {
  const { tt } = useLanguage()
  const [models, setModels] = useState<GenerationModel[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState(initial?.provider ?? '')
  const [model, setModel] = useState(initial?.model ?? '')
  const [setting, setSetting] = useState(initial?.setting ?? '')
  const [seed, setSeed] = useState(initial?.seed ?? '')
  const [suspects, setSuspects] = useState(initial?.suspect_count ?? null)
  const [complexity, setComplexity] = useState(initial?.generation_difficulty ?? null)

  useEffect(() => {
    let cancelled = false
    fetchGenerationModels()
      .then(list => { if (!cancelled) setModels(list) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [attempt])

  // Until one is picked (or if last time's is no longer set up), the first that is ready to use
  const usable = models?.filter(m => m.configured) ?? []
  const provider = usable.find(m => m.id === picked) ?? usable.find(m => !m.model_required) ?? usable[0]
  // A model name belongs to the provider it was typed for
  const modelName = provider?.id === picked ? model.trim() : ''
  const modelMissing = !!provider?.model_required && !modelName

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!provider || modelMissing) return
    onSubmit({
      provider: provider.id,
      model: modelName || null,
      seed: seed.trim(),
      setting: setting.trim(),
      suspect_count: suspects,
      generation_difficulty: complexity,
    })
  }

  return (
    <form className="gen__form" onSubmit={submit}>
      <div className="gen__cols">
        <div className="gen__col">
          <fieldset className="gen__field">
            <legend>{tt('使うAI（接続方式）', 'AI to use')}</legend>
            {!models && !failed && (
              <p className="gen__note"><Loader2 size={16} className="nr-spin" /> {tt('読み込み中…', 'Loading…')}</p>
            )}
            {failed && (
              <p className="gen__note is-error">
                {tt('一覧を取得できませんでした。バックエンドが起動しているか確認してください。', 'Could not load the list. Check that the backend is running.')}
                <button type="button" className="gen__link" onClick={() => { setFailed(false); setAttempt(a => a + 1) }}>{tt('再試行', 'Retry')}</button>
              </p>
            )}
            {models && (
              <div className="gen__providers">
                {models.map(m => (
                  <label key={m.id} className={`gen__provider${m.configured ? '' : ' is-off'}`}>
                    <input
                      type="radio"
                      name="provider"
                      checked={provider?.id === m.id}
                      disabled={!m.configured}
                      onChange={() => { setPicked(m.id); setModel('') }}
                    />
                    <span>{m.label}</span>
                    {!m.configured && <small>{tt('未設定', 'Not set up')}</small>}
                  </label>
                ))}
              </div>
            )}
            {models && usable.length === 0 && (
              <p className="gen__note is-error">{tt('使える接続方式がありません。バックエンドの設定が必要です。', 'None is set up. The backend needs configuring.')}</p>
            )}
          </fieldset>

          <label className="gen__field">
            <span className="gen__label">
              {tt('モデル名', 'Model')}
              {provider?.model_required && <em>{tt('必須', 'Required')}</em>}
            </span>
            <input
              className="gen__input"
              value={provider?.id === picked ? model : ''}
              maxLength={200}
              disabled={!provider}
              placeholder={provider?.default_model
                ? tt(`空欄なら ${provider.default_model}`, `Blank: ${provider.default_model}`)
                : provider?.model_required ? tt('モデル名を入力', 'Enter a model name') : tt('空欄なら既定のモデル', 'Blank: the default model')}
              onChange={e => { setPicked(provider?.id ?? ''); setModel(e.target.value) }}
            />
          </label>
        </div>

        <div className="gen__col">
          <label className="gen__field">
            <span className="gen__label">{tt('舞台', 'Setting')}</span>
            <input
              className="gen__input"
              value={setting}
              maxLength={1000}
              placeholder={tt('例：1930年代の英国、雪に閉ざされた山荘', 'e.g. A snowbound lodge, England, 1930s')}
              onChange={e => setSetting(e.target.value)}
            />
          </label>

          <label className="gen__field">
            <span className="gen__label">{tt('事件の設定', 'The case')}</span>
            <textarea
              className="gen__input"
              rows={4}
              value={seed}
              maxLength={8000}
              placeholder={tt('例：嵐の夜、鍵のかかった書斎で主人が殺される。空欄ならAIにおまかせ', 'e.g. On a stormy night the host is killed in a locked study. Blank: left to the AI')}
              onChange={e => setSeed(e.target.value)}
            />
          </label>

          <fieldset className="gen__field">
            <legend>{tt('容疑者の人数', 'Suspects')}</legend>
            <div className="gen__choices">
              {SUSPECT_COUNTS.map(n => (
                <label key={n ?? 'any'}>
                  <input type="radio" name="suspects" checked={suspects === n} onChange={() => setSuspects(n)} />
                  <span>{n === null ? tt('おまかせ', 'Any') : tt(`${n}人`, String(n))}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="gen__field">
            <legend>{tt('推理の複雑さ', 'Complexity')}</legend>
            <div className="gen__choices">
              {COMPLEXITIES.map(c => (
                <label key={c.value ?? 'any'}>
                  <input type="radio" name="complexity" checked={complexity === c.value} onChange={() => setComplexity(c.value)} />
                  <span>{tt(c.ja, c.en)}</span>
                </label>
              ))}
            </div>
            <p className="gen__note">{tt('推理の提出回数は、遊ぶときの「難易度」で選びます。', 'How many times you can submit your reasoning is set by DIFFICULTY when you play.')}</p>
          </fieldset>
        </div>
      </div>

      <footer className="gen__foot">
        <button type="submit" className="nr-sheet-btn" disabled={!provider || modelMissing}>{tt('事件を生成する', 'Generate the case')}</button>
      </footer>
    </form>
  )
}
