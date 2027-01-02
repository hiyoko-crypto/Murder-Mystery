import { useNavigate } from 'react-router-dom'
import { BookOpen, DoorOpen, Menu, MessageSquare, NotebookPen, Search } from 'lucide-react'
import { BG_LIBRARY } from '../utils/backgroundMatch'
import { AppHeader, GoldButton, OrnamentDivider, Panel, PaperCard, SectionTitle, Stamp } from '../components/ui/Noir'
import CaseFileCard from '../components/CaseFileCard'
import MapView from '../components/MapView'
import mapsData from '../data/maps.json'
import { bakedBriefing, type BriefingResult } from '../api/examine'
import EndingScreen from '../components/EndingScreen'
import IndictFeedbackPanel from '../components/interrogation/IndictFeedbackPanel'
import { portraitUrl } from '../utils/portraits'
import { useLanguage } from '../contexts/languageCtx'
import CaseNotebookModal from '../components/notebook/CaseNotebookModal'
import './StyleGuidePage.css'
import Atmosphere from '../components/Atmosphere'
import type { AtmosphereMood } from '../utils/atmosphereMood'
import SoundBoard from '../components/SoundBoard'
import ImageBoard from '../components/ImageBoard'

// Dev-only preview of the noir theme's building blocks (/style-guide).
const theatre = BG_LIBRARY.find(b => b.keywords.includes('theatre'))?.url ?? BG_LIBRARY[0].url
const dressing = BG_LIBRARY.find(b => b.keywords.includes('dressing room'))?.url ?? BG_LIBRARY[0].url

// The shipped briefing for The Final Act, so the preview shows the real card.
const sampleBriefing: BriefingResult = bakedBriefing('the_final_act', 'ja') ?? {
  title: 'The Final Act', setting: '', victim: '', time_of_murder: '', time_discovered: '', weapon: '', scene: '', suspects: [],
}

const sampleClues = ['真鍮の燭台', '破られた手紙', '銀のコンパクトミラー', '換気口の格子']

// Japanese names for /style-guide?map=<scenarioId>, which shows a map with every place unlocked
const MAP_NAMES: Record<string, Record<string, string>> = {
  the_final_act: {
    n_stage: '舞台', n_stalls: '客席', n_backstage: '舞台裏', n_corridor: '廊下',
    n_dressing_room: 'マーカスの楽屋', n_elena_room: 'エレナの楽屋', n_vent_shaft: '換気ダクト',
    n_lobby: 'ロビー', n_bar: 'バー',
  },
  The_Four_Pillars_of_Murder: {
    n_loc_vance_office: 'ヴァンス博士の書斎', n_loc_monitoring_station: 'モニタリング室',
    n_loc_sector2_sandbox: 'デジタル空間', n_loc_server_room: 'サーバー室',
  },
}

export default function StyleGuidePage() {
  const navigate = useNavigate()
  const { tt } = useLanguage()
  const truth = tt(
    'エレナは、休憩中に換気ダクトを通ってマーカスの楽屋に入り、真鍮の燭台で彼を殴った。内側から鍵がかかった部屋の謎は、ダクトが唯一の侵入経路だったことで解ける。ダクトの中から見つかった、E.R. と刻まれた銀のコンパクトが、動かぬ証拠だった。',
    'During the interval Elena crawled through the ventilation duct into Marcus’s dressing room and struck him with the brass candlestick. The duct was the only way into the room locked from inside, and the silver compact engraved E.R., found in the duct, gave her away.',
  )
  const mapId = new URLSearchParams(window.location.search).get('map')
  if (mapId && MAP_NAMES[mapId]) {
    const names = MAP_NAMES[mapId]
    const ids = Object.keys((mapsData as Record<string, object>)[mapId] ?? {})
    const locations = ids.map(id => ({ id, name: names[id] ?? id, description: '', suspects: [] }))
    return (
      <div className="noir">
        <div className="nr-scene" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ width: 'min(100%, calc((100vh - 170px) * 16 / 9))' }}>
          <MapView
            scenarioId={mapId}
            locations={locations}
            unlocked={ids}
            currentId={ids[0]}
            locationBg={() => ''}
            onGo={() => {}}
          />
          </div>
        </div>
      </div>
    )
  }
  // /style-guide?mood=cold|dusty|tense|room|calm|case previews one atmosphere mood on the desk (for screenshots).
  const moodParam = new URLSearchParams(window.location.search).get('mood')
  if (moodParam) {
    return (
      <div className="noir">
        <div className="nr-scene nr-desk" style={{ minHeight: '100vh' }}>
          <Atmosphere mood={moodParam as AtmosphereMood} />
        </div>
      </div>
    )
  }
  // /style-guide?ending previews the ending screen (for screenshots).
  if (new URLSearchParams(window.location.search).has('ending')) {
    return (
      <EndingScreen
        suspectName="エレナ・ロストヴァ"
        portrait={portraitUrl('n_elena', 'resigned')}
        confession="……もう、ごまかせないみたいね。……私が、やりました。"
        message={truth}
      />
    )
  }
  // /style-guide?defeat previews the unsolved ending; ?failure the sheet shown when an indictment is turned down.
  if (new URLSearchParams(window.location.search).has('defeat')) {
    return (
      <EndingScreen
        suspectName="エレナ・ロストヴァ"
        defeat={{ feedback: {
          failure_reasons: ['wrong_culprit', 'contradiction', 'missing_required_evidence'],
          summary: '',
          wrong_points: [
            { type: 'wrong_culprit', detail: tt('ジュリアン・ワイルド博士は殺人者ではありません。関連する時間帯にロビーには目撃者がいました。', 'Dr. Julian Wilde is not the killer: there were witnesses in the lobby at the time.') },
            { type: 'contradiction', detail: tt('「ジュリアンが楽屋でマーカスを燭台で殴った」という発言は、確立された事実と矛盾する。', 'The claim "Julian struck Marcus with the candlestick" contradicts the established facts.') },
          ],
          passed_points: [{ group_id: 'g1', detail: tt('楽屋のドアは内部から施錠されており、押し入りの痕跡はない。', 'The dressing-room door was locked from inside, with no sign of forced entry.') }],
          missing_points: [
            {
              importance: 'required',
              detail: tt('銀のコンパクトミラーが、犯人と換気ダクトを結びつける。', 'The silver compact ties the killer to the ventilation duct.'),
              missing_facts: [
                tt('銀のコンパクトミラーは換気ダクトで見つかった。', 'The silver compact mirror was found in the duct.'),
                tt('銀のコンパクトミラーには E.R. と刻まれている。', 'The silver compact mirror is engraved with E.R.'),
              ],
              undiscovered_items: [tt('銀のコンパクトミラー', 'Silver compact mirror')],
            },
            {
              importance: 'supporting',
              detail: tt('換気ダクトはマーカスの楽屋とエレナの楽屋をつないでいる。', 'The ventilation duct connects Marcus’s and Elena’s dressing rooms.'),
              missing_facts: [tt('換気口の格子は外されていた。', 'The ventilation grate had been removed.')],
              undiscovered_items: [tt('換気口の格子', 'Vent grille'), tt('銀のコンパクトミラー', 'Silver compact mirror')],
            },
          ],
        } }}
        message={truth}
      />
    )
  }
  if (new URLSearchParams(window.location.search).has('failure')) {
    return (
      <div className="noir">
        <div className="nr-scene" style={{ backgroundImage: `url(${dressing})` }}>
          <IndictFeedbackPanel
            max={3}
            remaining={2}
            onClose={() => undefined}
            feedback={{
              failure_reasons: ['wrong_culprit', 'contradiction', 'missing_required_evidence'],
              summary: '',
              passed_points: [{ detail: tt('あなたの主張（「楽屋は内側から鍵がかかっていた」）には、事件の事実と合う点があります。', 'Your statement (‘the room was locked from inside’) contains a fact supported by the case.') }],
              wrong_points: [
                { type: 'wrong_culprit', detail: tt('ジュリアン・ワイルド博士は殺人者ではありません。', 'Dr. Julian Wilde is not the murderer.') },
                { type: 'contradiction', detail: tt('あなたの主張（「幕間に楽屋へ行き」）は、事件の事実と矛盾します。', 'Your statement (‘he went to the dressing room’) contradicts the case facts.') },
              ],
              missing_points: [
                { importance: 'required', detail: tt('事件を立証するための決定的な根拠が、推理に不足しています。', 'Decisive grounds needed to establish the case are insufficient in your reasoning.') },
                { importance: 'supporting', detail: tt('推理には、さらに裏付けとなる根拠が必要です。', 'Your reasoning needs additional supporting grounds.') },
              ],
            }}
          />
        </div>
      </div>
    )
  }
  // /style-guide?images: every picture, by the scene that uses it
  if (new URLSearchParams(window.location.search).has('images')) {
    return (
      <div className="noir">
        <div className="nr-scene sg-scene">
          <AppHeader
            sectionJa="使っている画像"
            sectionEn="Images"
            right={<GoldButton size="sm" label="メニュー" icon={<Menu size={16} />} onClick={() => navigate('/')} />}
          />
          <ImageBoard />
        </div>
      </div>
    )
  }
  // /style-guide?sounds: every sound effect, to listen to and check
  if (new URLSearchParams(window.location.search).has('sounds')) {
    return (
      <div className="noir">
        <div className="nr-scene sg-scene" style={{ backgroundImage: `url(${theatre})` }}>
          <AppHeader
            sectionJa="効果音"
            sectionEn="Sounds"
            right={<GoldButton size="sm" label="メニュー" icon={<Menu size={16} />} onClick={() => navigate('/')} />}
          />
          <SoundBoard />
        </div>
      </div>
    )
  }
  // /style-guide?notebook opens the notebook modal on load (for screenshots).
  const showNotebook = new URLSearchParams(window.location.search).has('notebook')

  return (
    <div className="noir">
      <div className="nr-scene sg-scene" style={{ backgroundImage: `url(${theatre})` }}>
        <AppHeader
          sectionJa="スタイルガイド"
          sectionEn="Style Guide"
          right={<GoldButton size="sm" label="メニュー" icon={<Menu size={16} />} onClick={() => navigate('/')} />}
        />

        <main className="sg-main">
          <section className="sg-hero">
            <h1 className="sg-hero__ja nr-gold-text">事件解決</h1>
            <div className="sg-hero__en">— CASE SOLVED —</div>
            <OrnamentDivider style={{ width: 360, margin: '12px auto 0' }} />
          </section>

          <div className="sg-grid">
            <div className="sg-casefile">
              <CaseFileCard briefing={sampleBriefing} photoUrl={dressing} photoCaption="Marcus’s Dressing Room" />
              <Stamp>証拠に追加済み</Stamp>
            </div>

            <Panel className="sg-clues">
              <SectionTitle ja="手がかり一覧" en="Evidence" />
              <ul>
                {sampleClues.map(name => (
                  <li key={name}>
                    <span className="sg-clues__thumb" />
                    {name}
                  </li>
                ))}
              </ul>
              <GoldButton size="sm" label="詳細を見る" icon={<Search size={16} />} style={{ width: '100%' }} />
            </Panel>
          </div>

          <Panel className="sg-actions">
            <GoldButton label="調べる" sub="Investigate" icon={<Search size={22} />} />
            <GoldButton label="話す（3人）" sub="Talk" icon={<MessageSquare size={22} />} />
            <GoldButton label="移動" sub="Move" icon={<DoorOpen size={22} />} />
            <span className="sg-actions__sep" />
            <GoldButton label="事件概要" icon={<BookOpen size={20} />} />
            <GoldButton label="捜査ノート" icon={<NotebookPen size={20} />} />
          </Panel>

          <div className="sg-row">
            <GoldButton size="lg" variant="primary" label="ゲーム開始" sub="Start Game" chevron />
            <GoldButton label="推理を突きつける" chevron variant="primary" />
            <GoldButton label="推理を提出する" variant="danger" />
            <GoldButton label="無効" disabled />
          </div>

          <PaperCard className="sg-newspaper">
            <div className="sg-newspaper__masthead">The Daily Chronicle</div>
            <div className="sg-newspaper__headline">MURDER CASE SOLVED</div>
            <OrnamentDivider />
            <p>劇場で発生した殺人事件は、探偵の推理によって解決へと至った。</p>
          </PaperCard>

          <Panel className="sg-fonts">
            <SectionTitle ja="フォント" en="Typography" />
            <p style={{ fontWeight: 400 }}>400 — あの時間、どこにいましたか？ Where were you at 9 PM?</p>
            <p style={{ fontWeight: 700 }}>700 — 犯人はあなただ</p>
            <p style={{ fontWeight: 400, fontSize: '1.4rem', letterSpacing: '0.28em' }}>POIROT</p>
            <p><span className="nr-section-title__en">Case File · Interrogation · Evidence</span></p>
          </Panel>
        </main>
        {showNotebook && <CaseNotebookModal onClose={() => navigate('/style-guide')} />}
      </div>
    </div>
  )
}
