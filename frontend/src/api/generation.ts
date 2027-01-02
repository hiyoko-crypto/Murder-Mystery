// Making a new scenario with an LLM: plan/scenario_generation_api.md
const BASE = import.meta.env.VITE_API_URL ?? ''
const TIMEOUT_MS = 15000

export interface GenerationModel {
  id: string
  label: string
  default_model: string | null
  /** No default on the server: a model name has to be typed in */
  model_required: boolean
  /** The server has what it needs to call it (an API key, the CLI). Not a check that it is running. */
  configured: boolean
}

export type GenerationDifficulty = 'easy' | 'normal' | 'hard'

export interface GenerationRequest {
  provider: string
  model: string | null
  seed: string
  setting: string
  suspect_count: number | null
  generation_difficulty: GenerationDifficulty | null
}

export interface GenerationJob {
  job_id: string
  provider: string
  model: string | null
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  stage: string
  completed_steps: number
  total_steps: number
  scenario_id: string | null
  error: { code: string; message: string } | null
}

/** Another scenario is already being made (HTTP 409): its job can be followed instead. */
export class GenerationBusyError extends Error {
  readonly jobId: string
  constructor(jobId: string) {
    super('a scenario is already being generated')
    this.jobId = jobId
  }
}

/** The server turned the request down (HTTP 400 / 422), with its reason as the message. */
export class GenerationRejectedError extends Error {}

/** The server no longer knows the job (HTTP 404): it was restarted in the meantime. */
export class GenerationJobLostError extends Error {}

export async function fetchGenerationModels(): Promise<GenerationModel[]> {
  const res = await fetch(`${BASE}/scenario_generation/models`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`generation models ${res.status}`)
  return res.json()
}

export async function startGeneration(request: GenerationRequest): Promise<GenerationJob> {
  const res = await fetch(`${BASE}/scenario_generation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (res.ok) return res.json()
  const detail: unknown = await res.json().then(body => body?.detail).catch(() => undefined)
  if (res.status === 409) {
    const jobId = (detail as { job_id?: string } | undefined)?.job_id
    if (jobId) throw new GenerationBusyError(jobId)
  }
  if (res.status === 400 || res.status === 422) {
    // 400 sends a sentence, 422 a list of { msg }
    const reason = Array.isArray(detail) ? detail.map(d => d?.msg).filter(Boolean).join(' / ') : detail
    throw new GenerationRejectedError(typeof reason === 'string' ? reason : '')
  }
  throw new Error(`scenario generation ${res.status}`)
}

export async function fetchGenerationJob(jobId: string): Promise<GenerationJob> {
  const res = await fetch(`${BASE}/scenario_generation/${encodeURIComponent(jobId)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (res.status === 404) throw new GenerationJobLostError('generation job not found')
  if (!res.ok) throw new Error(`generation job ${res.status}`)
  return res.json()
}
