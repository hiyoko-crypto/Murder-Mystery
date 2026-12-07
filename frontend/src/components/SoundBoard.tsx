import { Play } from 'lucide-react'
import { playSound, soundFiles, type SoundName } from '../utils/sound'
import { Panel, SectionTitle, GoldButton } from './ui/Noir'
import './SoundBoard.css'

/** Where each sound plays in the game, and how (the same options as there). */
const USES: { name: SoundName; where: string; opts?: { rate?: number; lastsMs?: number; variant?: number } }[] = [
  { name: 'paper', where: 'タイトルのノート・事件の一覧（3種からランダム）' },
  { name: 'paper', where: '捜査ノートのページめくり（paper-1 だけ）・開くときは少しゆっくり', opts: { variant: 0, rate: 0.8 } },
  { name: 'found', where: '「調べる」で手がかりを見つけた' },
  { name: 'walk', where: '地図で別の場所へ移動する' },
  { name: 'steps', where: '容疑者に近づく・尋問から戻る', opts: { rate: 1.25, lastsMs: 400 } },
]

/** /style-guide?sounds: every sound, each sample on its own button, played as in the game. */
export default function SoundBoard() {
  return (
    <Panel className="sb">
      <SectionTitle ja="効果音の一覧" en="Sounds" />
      <p className="sb__note">ゲームと同じ音量・鳴らし方で再生します。音量は右上のスピーカーで変えられます。</p>
      {USES.map(({ name, where, opts }) => (
        <div key={where} className="sb__row">
          <div className="sb__where">
            <strong>{where}</strong>
            <span>{name}</span>
          </div>
          <div className="sb__files">
            {soundFiles(name).map(({ file, url }) => (
              <GoldButton
                key={file}
                size="sm"
                icon={<Play size={14} />}
                label={file}
                onClick={() => playSound(name, { ...opts, url })}
              />
            ))}
          </div>
        </div>
      ))}
    </Panel>
  )
}
