/**
 * Generates a background illustration for every location of every scenario
 * (scenarios/*.json) with Cloudflare Workers AI (FLUX.1 schnell, free tier).
 *
 *   node scripts/gen-backgrounds.mjs                 # only what is missing
 *   node scripts/gen-backgrounds.mjs --force         # regenerate everything
 *   node scripts/gen-backgrounds.mjs --scenario the_final_act --only n_stage
 *   node scripts/gen-backgrounds.mjs --dry           # print prompts, no API calls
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

function buildPrompt(scenario, loc) {
  // First sentence = era/place. Proper names ("The Meridian Theatre") are dropped:
  // the image model would paint them onto signs and marquees.
  const setting = String(scenario.setting ?? '')
    .split(/(?<=[.。])\s/)[0]
    .replace(/The [A-Z][\w']+ /g, 'an old ')
  // The room text mixes in plot (alibis, names) that the image model would try
  // to draw, so the prompt uses only the place name and the setting.
  const name = String(loc.properties?.name ?? '').replace(/^[A-Z][\w]*'s /, '') // "Marcus's X" -> "X"
  return `${name}. Setting: ${setting} ${STYLE}`
}

async function generate(prompt) {
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token } = process.env
  const url = `https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${MODEL}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 6 }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.result?.image) {
    const msg = body.errors?.map(e => e.message).join('; ') || res.statusText
    throw new Error(`${res.status} ${msg}`)
  }
  return Buffer.from(body.result.image, 'base64')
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
      const prompt = buildPrompt(scenario, loc)
      if (dry) { console.log(`[${sid}/${loc.id}]\n  ${prompt}\n`); continue }
      try {
        const img = await generate(prompt)
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, img)
        console.log(`ok   ${sid}/${loc.id}  (${Math.round(img.length / 1024)} KB)`)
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
