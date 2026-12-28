import { Play } from 'lucide-react'
import { CUES, playCue, soundFiles, type CueName } from '../utils/sound'
import { Panel, SectionTitle, GoldButton } from './ui/Noir'
import './SoundBoard.css'

/** /style-guide?sounds: every sound the game plays, each sample on its own button, played as in the game. */
export default function SoundBoard() {
  return (
    <Panel className="sb">
      <SectionTitle ja="効果音の一覧" en="Sounds" />
      <p className="sb__note">ゲームと同じ音量・鳴らし方で再生します。音量は右上のスピーカーで変えられます。</p>
      {(Object.keys(CUES) as CueName[]).map(cue => {
        const { sound, where } = CUES[cue]
        return (
          <div key={cue} className="sb__row">
            <div className="sb__where">
              <strong>{where}</strong>
              <span>{sound}</span>
            </div>
            <div className="sb__files">
              {soundFiles(sound).map(({ file }, i) => (
                <GoldButton key={file} size="sm" icon={<Play size={14} />} label={file} onClick={() => playCue(cue, i)} />
              ))}
            </div>
          </div>
        )
      })}
    </Panel>
  )
}
