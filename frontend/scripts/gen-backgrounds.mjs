/**
 * Generates a background illustration for every location of every scenario
 * (scenarios/*.json) with Cloudflare Workers AI (FLUX.1 schnell, free tier).
 *
 *   node scripts/gen-backgrounds.mjs                 # only what is missing
 *   node scripts/gen-backgrounds.mjs --force         # regenerate everything
 *   node scripts/gen-backgrounds.mjs --scenario the_final_act --only n_stage
 *   node scripts/gen-backgrounds.mjs --dry           # print prompts, no API calls
 *   --no-llm (skip prompt writing)  --no-judge (skip the picture check)
 *
 * Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in frontend/.env
 * (never committed). Output: src/assets/backgrounds/<scenarioId>/<locationId>.jpg
 * The game picks these up automatically and falls back to the Unsplash match
 * for any location without a generated image.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const frontendDir = resolve(here, '..')
const scenariosDir = resolve(frontendDir, '..', 'scenarios')
const outRoot = join(frontendDir, 'src', 'assets', 'backgrounds')
const MODEL = '@cf/black-forest-labs/flux-1-schnell'

// Same visual language for every scene so the generated set looks like one game.
const STYLE =
  'dark moody noir illustration, painterly 2D digital art, deep shadows, ' +
  'warm gold accent lighting, aged paper tones, cinematic wide establishing shot, ' +
  'empty unoccupied room, no people, no signs, no text, no letters, no watermark'

function loadEnv() {
  const file = join(frontendDir, '.env')
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? null : (process.argv[i + 1] ?? true)
}

// The room text mixes plot (alibis, names, events) with looks. A local LLM boils it
// down to what could be seen in an empty room; results are cached so reruns are
// stable and need no Ollama. Without Ollama the prompt falls back to name + setting.
const OLLAMA = 'http://127.0.0.1:11434/api/generate'
const OLLAMA_MODEL = 'qwen2.5:7b'
const cacheFile = join(here, 'bg-visuals.json')
const visualCache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {}

async function visualsOf(sid, loc, setting, name) {
  const key = `${sid}/${loc.id}`
  if (visualCache[key]) return visualCache[key]
  const text = String(loc.properties?.room_description ?? loc.properties?.description ?? '').trim()
  if (!text || process.argv.includes('--no-llm')) return ''
  const instruction =
    `Write an image-generation prompt (max 35 words, English, comma-separated) for an EMPTY room.\n` +
    `Place: ${name}. Setting: ${setting}\nNotes: ${text}\n` +
    `Describe only what is physically visible: the kind of room, furniture, objects, materials, lighting, mood. ` +
    `Never mention people, names, times, alibis, events, signs or writing. Output the prompt only.`
  try {
    const res = await fetch(OLLAMA, {
      method: 'POST',
      body: JSON.stringify({ model: OLLAMA_MODEL, prompt: instruction, stream: false, options: { temperature: 0.4 } }),
    })
    const out = String((await res.json()).response ?? '').trim().replace(/^["']|["']$/g, '')
    if (out) {
      visualCache[key] = out
      writeFileSync(cacheFile, JSON.stringify(visualCache, null, 2))
    }
    return out
  } catch {
    return '' // Ollama not running
  }
}

async function buildPrompt(scenario, loc, sid) {
  // First sentence = era/place. Proper names ("The Meridian Theatre") are dropped:
  // the image model would paint them onto signs and marquees.
  const setting = String(scenario.setting ?? '')
    .split(/(?<=[.。])\s/)[0]
    .replace(/The [A-Z][\w']+ /g, 'an old ')
  const name = String(loc.properties?.name ?? '').replace(/^[A-Z][\w]*'s /, '') // "Marcus's X" -> "X"
  const visuals = await visualsOf(sid, loc, setting, name)
  return `${name}. ${visuals} Setting: ${setting} ${STYLE}`
}

async function generate(prompt) {
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token } = process.env
  const url = `https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${MODEL}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 4 }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.result?.image) {
    const msg = body.errors?.map(e => e.message).join('; ') || res.statusText
    throw new Error(`${res.status} ${msg}`)
  }
  return Buffer.from(body.result.image, 'base64')
}

// A local vision model checks each picture; failures are regenerated (max tries).
const JUDGE_MODEL = 'qwen3.5:9b'
const MAX_TRIES = 3

/** Returns the list of problems found (empty = pass), or null if no judge is available. */
async function judge(img, name) {
  const instruction =
    `This is a background picture for a mystery game location called "${name}". ` +
    `Answer with JSON only: {"has_people": bool (any person or figure visible), ` +
    `"has_text": bool (a clearly readable word, sign, banner or logo that stands out; ignore tiny marks, tiny labels on small objects and decorative patterns), ` +
    `"has_white_border": bool (white or paper-like edge/border along the sides), ` +
    `"matches_place": bool (it clearly looks like "${name}" and nothing else)}`
  try {
    const res = await fetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: JUDGE_MODEL,
        stream: false,
        think: false,
        format: 'json',
        options: { temperature: 0 },
        messages: [{ role: 'user', content: instruction, images: [img.toString('base64')] }],
      }),
    })
    const v = JSON.parse((await res.json()).message?.content ?? '{}')
    const problems = []
    if (v.has_people) problems.push('people')
    if (v.has_text) problems.push('text')
    if (v.has_white_border) problems.push('white border')
    if (v.matches_place === false) problems.push('wrong place')
    return problems
  } catch {
    return null
  }
}

async function generateChecked(prompt, name, noJudge) {
  let best = null
  for (let n = 1; n <= MAX_TRIES; n++) {
    const img = await generate(prompt)
    const problems = noJudge ? [] : await judge(img, name)
    if (problems === null || problems.length === 0) return { img, problems: [], tries: n }
    console.log(`     try ${n}: ${problems.join(', ')}`)
    if (!best || problems.length < best.problems.length) best = { img, problems }
  }
  return { ...best, tries: MAX_TRIES }
}

async function main() {
  loadEnv()
  const dry = process.argv.includes('--dry')
  const force = process.argv.includes('--force')
  const onlyScenario = arg('scenario')
  const onlyLoc = arg('only')
  if (!dry && !(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN)) {
    console.error('CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN are missing in frontend/.env')
    process.exit(1)
  }

  let made = 0, skipped = 0, failed = 0
  for (const file of readdirSync(scenariosDir).filter(f => f.endsWith('.json'))) {
    const scenario = JSON.parse(readFileSync(join(scenariosDir, file), 'utf8'))
    const sid = scenario.scenario_id
    if (!sid || (onlyScenario && onlyScenario !== sid)) continue
    const locs = (scenario.knowledge_graph?.nodes ?? []).filter(n => n.labels?.includes('Location'))
    for (const loc of locs) {
      if (onlyLoc && onlyLoc !== loc.id) continue
      const dest = join(outRoot, sid, `${loc.id}.jpg`)
      if (existsSync(dest) && !force) { skipped++; continue }
      const prompt = await buildPrompt(scenario, loc, sid)
      if (dry) { console.log(`[${sid}/${loc.id}]\n  ${prompt}\n`); continue }
      try {
        const { img, problems, tries } = await generateChecked(prompt, loc.properties?.name, process.argv.includes('--no-judge'))
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, img)
        const flag = problems.length ? `  NEEDS REVIEW (${problems.join(', ')})` : ''
        console.log(`ok   ${sid}/${loc.id}  (${Math.round(img.length / 1024)} KB, ${tries} tries)${flag}`)
        made++
      } catch (e) {
        console.error(`FAIL ${sid}/${loc.id}: ${e.message}`)
        failed++
      }
    }
  }
  console.log(`done: ${made} generated, ${skipped} skipped, ${failed} failed`)
}

main()
