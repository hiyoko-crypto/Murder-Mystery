import { BG_LIBRARY } from '../utils/backgroundMatch'
import { Panel, SectionTitle } from './ui/Noir'
import './ImageBoard.css'

// Every picture under assets/, by path (e.g. "notebook/cover.webp")
const files = import.meta.glob('../assets/**/*.{webp,jpg,png}', { eager: true, import: 'default' }) as Record<string, string>
const ALL = Object.entries(files)
  .map(([path, url]) => ({ path: path.replace('../assets/', ''), url }))
  .sort((a, b) => a.path.localeCompare(b.path))

const pick = (...prefixes: string[]) => ALL.filter(f => prefixes.some(p => f.path.startsWith(p)))

/** Which pictures each scene of the game uses, as the code has them now. */
const SCENES: { title: string; note: string; images: { path: string; url: string }[] }[] = [
  {
    title: 'タイトル・事件一覧',
    note: '机の上の革のノート。表紙・表紙の内側・ページ。事件一覧の小さな写真は現場の背景から選んでいます（劇場 = n_stage、AI = n_loc_server_room。data/scenarioCards.json の photo）。',
    images: pick('desk.webp', 'notebook/'),
  },
  {
    title: '事件ファイル',
    note: '机の上に、紙・封筒・メモを重ねて置いています。被害者の顔写真は人物の icon です。',
    images: pick('desk.webp', 'paper/paper.webp', 'paper/envelope.webp', 'paper/note.webp', 'portraits/n_marcus/icon', 'portraits/n_vance/icon'),
  },
  {
    title: '現場（劇場の事件）',
    note: '場所ごとの背景。生成した画像です（scripts/gen-backgrounds.mjs）。',
    images: pick('backgrounds/the_final_act/'),
  },
  {
    title: '現場（AI の事件）',
    note: '場所ごとの背景。生成した画像です。',
    images: pick('backgrounds/sc_bletchley_001/'),
  },
  {
    title: '手がかり（調べる・証拠）',
    note: '調べて見つけた物の写真。捜査ノートの証拠タブと、尋問の「証拠を提示する」でも使います。',
    images: pick('items/'),
  },
  {
    title: '地図（移動）',
    note: '事件ごとの見取り図。',
    images: pick('maps/'),
  },
  {
    title: '尋問・推理の提出',
    note: '容疑者ごとの立ち絵。neutral（普段）・nervous（推理の提出中）・resigned（自白）。icon は会話ログ・捜査ノート・タイムラインの丸い顔写真。generic-* は専用の画像がない事件（自動生成した事件など）の汎用の人物です。背景はその容疑者がいる現場の背景です。',
    images: pick('portraits/'),
  },
  {
    title: '捜査ノート',
    note: 'タイトルと同じノートの画像（表紙の内側・ページ）に、人物の icon と手がかりの写真を貼っています。',
    images: pick('notebook/inside.webp', 'notebook/page.webp'),
  },
  {
    title: '結末（新聞）',
    note: '机の上の新聞。紙の画像に、被害者の icon と犯人の resigned（自白）の立ち絵を載せています。',
    images: pick('desk.webp', 'paper/paper.webp'),
  },
]

const used = new Set(SCENES.flatMap(s => s.images.map(i => i.path)))
const UNUSED = ALL.filter(f => !used.has(f.path))

export default function ImageBoard() {
  return (
    <div className="ib">
      {SCENES.map(scene => (
        <Panel key={scene.title} className="ib__scene">
          <SectionTitle ja={scene.title} />
          <p className="ib__note">{scene.note}</p>
          <div className="ib__grid">
            {scene.images.map(img => <Thumb key={img.path} label={img.path} url={img.url} />)}
          </div>
        </Panel>
      ))}

      <Panel className="ib__scene">
        <SectionTitle ja="予備の背景（Unsplash）" />
        <p className="ib__note">生成した背景がない場所では、場所の名前の言葉から、この中の写真を選んで使います。今の 2 つの事件では使われません。</p>
        <div className="ib__grid">
          {BG_LIBRARY.map(bg => <Thumb key={bg.url} label={`${bg.keywords[0]}（${bg.credit.name}）`} url={bg.url} />)}
        </div>
      </Panel>

      {UNUSED.length > 0 && (
        <Panel className="ib__scene">
          <SectionTitle ja="どこでも使っていない画像" />
          <div className="ib__grid">
            {UNUSED.map(img => <Thumb key={img.path} label={img.path} url={img.url} />)}
          </div>
        </Panel>
      )}
    </div>
  )
}

function Thumb({ label, url }: { label: string; url: string }) {
  return (
    <a className="ib__item" href={url} target="_blank" rel="noreferrer">
      <span className="ib__img"><img src={url} alt="" loading="lazy" /></span>
      <span className="ib__label">{label}</span>
    </a>
  )
}
