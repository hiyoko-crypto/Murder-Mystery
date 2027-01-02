/**
 * Sound effects: recorded samples (src/assets/sfx, credits in CREDITS.md) played with Howler.
 * The game plays them only through the cues in CUES (paper, footsteps, the "found" chime); everything
 * else is silent on purpose. To add a sound, drop `<name>.mp3` (or `<name>-1.mp3`, ...) into
 * src/assets/sfx, add the name to SoundName and RELATIVE, and add a cue. A missing file is skipped.
 */
import { useSyncExternalStore } from 'react'
import { Howl, Howler } from 'howler'
import { loadJson, saveJson } from './storage'

export type SoundName = 'steps' | 'walk' | 'paper' | 'found'

const files = import.meta.glob('../assets/sfx/*.{mp3,wav,ogg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

/** How loud each sound is relative to the player's master volume. */
const RELATIVE: Record<SoundName, number> = { steps: 1, walk: 0.9, paper: 0.55, found: 0.18 }

/** Every sample file of a sound, in file-name order (`paper-1`, `paper-2`, ...). */
export function soundFiles(name: SoundName): { file: string; url: string }[] {
  return Object.entries(files)
    .map(([path, url]) => ({ file: path.split('/').pop() ?? path, url }))
    .filter(({ file }) => file.startsWith(name))
    .sort((a, b) => a.file.localeCompare(b.file))
}

const URLS = Object.fromEntries(
  (Object.keys(RELATIVE) as SoundName[]).map(name => [name, soundFiles(name).map(f => f.url)]),
) as Record<SoundName, string[]>

// ── player settings (kept in this browser) ──

interface Settings {
  on: boolean
  volume: number
}

const KEY = 'poirot_sound'
const DEFAULTS: Settings = { on: true, volume: 0.7 }

function load(): Settings {
  const raw = loadJson<Partial<Settings> | null>(KEY, null)
  if (raw && typeof raw.on === 'boolean' && typeof raw.volume === 'number') {
    return { on: raw.on, volume: Math.min(1, Math.max(0, raw.volume)) }
  }
  return DEFAULTS
}

let settings = load()
const listeners = new Set<() => void>()
Howler.volume(settings.volume)

export function setSound(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch }
  saveJson(KEY, settings)
  Howler.volume(settings.volume)
  if (!settings.on) Howler.stop()
  listeners.forEach(l => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSoundSettings(): Settings {
  return useSyncExternalStore(subscribe, () => settings)
}

// ── playback ──

const howls = new Map<string, Howl>()

function howl(url: string): Howl {
  let h = howls.get(url)
  if (!h) {
    h = new Howl({ src: [url], preload: true })
    howls.set(url, h)
  }
  return h
}

/** Loads every sample now. A sample that is only fetched when it is first played would not be ready
 *  in time for a short sound like the footsteps of a move, and the first move would be silent. */
Object.values(URLS).flat().forEach(howl)

interface PlayOptions {
  /** Playback speed (1 = as recorded) */
  rate?: number
  /** Cut off after this long, with a short fade */
  lastsMs?: number
  /** Always this sample (0 = first) instead of a random one */
  variant?: number
}

/** Every sound the game plays: which sound, how, and where (shown on /style-guide?sounds). */
export const CUES = {
  bookPaper: { sound: 'paper', where: 'タイトルのノートをめくる・一覧で事件を選ぶ（3種からランダム）' },
  notebookOpen: { sound: 'paper', opts: { variant: 0, rate: 0.8 }, where: '捜査ノートを開く（paper-1・少しゆっくり）' },
  notebookPage: { sound: 'paper', opts: { variant: 0 }, where: '捜査ノートのページめくり（paper-1）' },
  found: { sound: 'found', where: '「調べる」で手がかりを見つけた' },
  walk: { sound: 'walk', where: '地図で別の場所へ移動する（暗転の間ずっと）' },
  approach: { sound: 'steps', opts: { rate: 1.25, lastsMs: 400 }, where: '容疑者に近づく・尋問から戻る' },
} satisfies Record<string, { sound: SoundName; opts?: PlayOptions; where: string }>

export type CueName = keyof typeof CUES

/** Plays a cue as the game does; `variant` picks one sample instead (the sound check page). */
export function playCue(cue: CueName, variant?: number): void {
  const { sound, opts } = CUES[cue] as { sound: SoundName; opts?: PlayOptions }
  playSound(sound, variant === undefined ? opts : { ...opts, variant })
}

function playSound(name: SoundName, opts: PlayOptions = {}): void {
  if (!settings.on) return
  const urls = URLS[name]
  if (urls.length === 0) return
  const url = urls[opts.variant ?? Math.floor(Math.random() * urls.length)] ?? urls[0]
  const h = howl(url)
  if (h.state() !== 'loaded') return
  const id = h.play()
  const level = RELATIVE[name]
  h.volume(level, id)
  if (opts.rate) h.rate(opts.rate, id)
  if (opts.lastsMs) {
    setTimeout(() => h.fade(level, 0, 200, id), Math.max(0, opts.lastsMs - 200))
    setTimeout(() => h.stop(id), opts.lastsMs)
  }
}
