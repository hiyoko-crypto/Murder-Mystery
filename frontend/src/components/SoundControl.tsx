import { Volume2, VolumeX } from 'lucide-react'
import { setSound, useSoundSettings } from '../utils/sound'
import { useLanguage } from '../contexts/LanguageContext'
import './SoundControl.css'

/** Speaker button (on/off) with a volume slider that opens on hover or keyboard focus. */
export default function SoundControl({ className = '' }: { className?: string }) {
  const { on, volume } = useSoundSettings()
  const { tt } = useLanguage()
  const label = on ? tt('音を消す', 'Mute sound') : tt('音を出す', 'Turn sound on')

  return (
    <div className={`sound-ctl ${className}`}>
      <input
        className="sound-ctl__range"
        type="range"
        min={0}
        max={100}
        value={Math.round(volume * 100)}
        onChange={(e) => setSound({ volume: Number(e.target.value) / 100, on: true })}
        aria-label={tt('音量', 'Volume')}
      />
      <button className="nr-close" onClick={() => setSound({ on: !on })} aria-label={label} title={label}>
        {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    </div>
  )
}
