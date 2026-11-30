/**
 * Sound effects: recorded CC0 samples (src/assets/sfx, credits in CREDITS.md) played with Howler.
 * In play only footsteps (when moving between places) sound, on purpose; the title notebook and the case
 * list keep their paper sounds. Everything else is silent.
 * To add a sound, drop `<name>.ogg` (or `<name>-1.wav`, ...) into src/assets/sfx and add the name to SoundName. A missing file just means that sound is skipped.
 */
import { useSyncExternalStore } from 'react'
import { Howl, Howler } from 'howler'

export type SoundName = 'steps' | 'paper'

const files = import.meta.glob('../assets/sfx/*.{wav,ogg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

/** How loud each sound is relative to the player's master volume. */
const RELATIVE: Record<SoundName, number> = { steps: 1, paper: 0.55 }

function urlsFor(name: SoundName): string[] {
  return Object.entries(files)
    .filter(([path]) => (path.split('/').pop() ?? '').startsWith(name))
    .map(([, url]) => url)
}

// ── player settings (kept in this browser) ──

interface Settings {
  on: boolean
  volume: number
}

const KEY = 'poirot_sound'
const DEFAULTS: Settings = { on: true, volume: 0.7 }

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null
    if (raw && typeof raw.on === 'boolean' && typeof raw.volume === 'number') {
      return { on: raw.on, volume: Math.min(1, Math.max(0, raw.volume)) }
    }
  } catch {
    // unreadable: use the defaults
  }
  return DEFAULTS
}

let settings = load()
const listeners = new Set<() => void>()
Howler.volume(settings.volume)

export function setSound(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // the setting just won't persist
  }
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
 *  in time for a short sound like a 0.75 s walk, and the first move would be silent. */
function preloadSounds(): void {
  for (const name of ['steps', 'paper'] as SoundName[]) urlsFor(name).forEach(howl)
}

preloadSounds()

/** Plays one of the samples for `name` (picked at random). `lastsMs` cuts it off with a short fade. */
export function playSound(name: SoundName, opts: { rate?: number; lastsMs?: number } = {}): void {
  if (!settings.on) return
  const urls = urlsFor(name)
  if (urls.length === 0) return
  const h = howl(urls[Math.floor(Math.random() * urls.length)])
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
