/**
 * Sound effects: a few recorded CC0 samples (src/assets/sfx, credits in CREDITS.md) played with
 * Howler. Sparse on purpose: footsteps when moving, paper when something is opened, a stamp.
 * Buttons and typing stay silent. A missing file just means that sound is skipped.
 */
import { useSyncExternalStore } from 'react'
import { Howl, Howler } from 'howler'

export type SoundName = 'steps' | 'paper' | 'stamp'

const files = import.meta.glob('../assets/sfx/*.{wav,ogg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const music = import.meta.glob('../assets/bgm/*.ogg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

/** How loud each sound is relative to the player's master volume. */
const RELATIVE: Record<SoundName, number> = { steps: 0.7, paper: 0.55, stamp: 0.8 }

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
const DEFAULTS: Settings = { on: true, volume: 0.4 }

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
  else if (musicWanted) startMusic(musicWanted) // sound switched back on while a track is wanted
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

/** Plays one of the samples for `name` (picked at random). `lastsMs` cuts it off with a short fade. */
export function playSound(name: SoundName, opts: { rate?: number; lastsMs?: number } = {}): void {
  if (!settings.on) return
  const urls = urlsFor(name)
  if (urls.length === 0) return
  const h = howl(urls[Math.floor(Math.random() * urls.length)])
  const id = h.play()
  const level = RELATIVE[name]
  h.volume(level, id)
  if (opts.rate) h.rate(opts.rate, id)
  if (opts.lastsMs) {
    setTimeout(() => h.fade(level, 0, 200, id), Math.max(0, opts.lastsMs - 200))
    setTimeout(() => h.stop(id), opts.lastsMs)
  }
}

// ── background music (title screen only) ──

const MUSIC_LEVEL = 0.45 // relative to the master volume: well under the effects
let musicWanted: string | null = null
let musicHowl: Howl | null = null

/** Starts the looping track `name` (src/assets/bgm/<name>.ogg) with a slow fade-in. If the browser
 *  has not been clicked yet, Howler holds it back until the first click. */
export function startMusic(name: string): void {
  musicWanted = name
  if (!settings.on) return
  const url = Object.entries(music).find(([path]) => path.endsWith(`/${name}.ogg`))?.[1]
  if (!url || musicHowl?.playing()) return
  musicHowl?.unload()
  const h = new Howl({ src: [url], loop: true, volume: 0 })
  musicHowl = h
  h.once('play', () => h.fade(0, MUSIC_LEVEL, 2500))
  h.play()
}

/** Fades the music out and stops it. */
export function stopMusic(fadeMs = 1200): void {
  musicWanted = null
  const h = musicHowl
  if (!h) return
  musicHowl = null
  h.fade(h.volume(), 0, fadeMs)
  setTimeout(() => h.unload(), fadeMs + 100)
}
