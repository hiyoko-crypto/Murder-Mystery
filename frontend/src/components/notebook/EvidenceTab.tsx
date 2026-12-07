import { useState } from 'react'
import { useLanguage } from '../../contexts/languageCtx'
import { useGame } from '../../contexts/gameCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import ItemIcon from '../ItemIcon'
import Polaroid from './Polaroid'
import './EvidenceTab.css'

/** 証拠: found clues as polaroids on the left page, the chosen one large on the right. */
export default function EvidenceTab() {
  const { lang } = useLanguage()
  const ja = lang === 'ja'
  const { foundItems, itemDescriptions, locationItemCatalog } = useGame()
  const { items, locations } = useScenario()
  const found = items(lang).filter(item => foundItems.includes(item.id))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = found.find(item => item.id === selectedId) ?? found[0]

  if (found.length === 0) {
    return (
      <>
        <div className="nb-leaf nb-leaf--left"><p className="nb-empty">{ja ? 'まだ証拠を見つけていません。' : 'No evidence found yet.'}</p></div>
        <div className="nb-leaf nb-leaf--right" />
      </>
    )
  }

  const foundAt = selected
    ? locations(lang).filter(l => (locationItemCatalog[l.id] ?? []).includes(selected.id)).map(l => l.name)
    : []

  return (
    <>
      <div className="nb-leaf nb-leaf--left">
        <h3 className="nb-leaf__title">{ja ? '集めた証拠' : 'Evidence'}</h3>
        <ul className="ev-grid">
          {found.map((item, i) => (
            <li key={item.id}>
              <button
                className={`ev-card${item.id === selected?.id ? ' is-active' : ''}`}
                onClick={() => setSelectedId(item.id)}
              >
                <Polaroid caption={item.name} tilt={[-2, 1.5, -1, 2][i % 4]}>
                  <ItemIcon itemId={item.id} emoji={item.emoji} />
                </Polaroid>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="nb-leaf nb-leaf--right">
        {selected && (
          <div className="ev-detail">
            <div className="ev-detail__photo">
              <Polaroid size="lg" tilt={1.5}>
                <ItemIcon itemId={selected.id} emoji={selected.emoji} />
              </Polaroid>
            </div>
            <h3 className="ev-detail__name">{selected.name}</h3>
            {foundAt.length > 0 && (
              <p className="ev-detail__where">{ja ? '見つけた場所' : 'Found at'}：{foundAt.join('、')}</p>
            )}
            <p className="ev-detail__text">{itemDescriptions[selected.id] || selected.detail || selected.discoveryText}</p>
          </div>
        )}
      </div>
    </>
  )
}
