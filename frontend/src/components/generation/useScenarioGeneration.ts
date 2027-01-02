import { useCallback, useEffect, useState } from 'react'
import {
  fetchGenerationJob, startGeneration,
  GenerationBusyError, GenerationJobLostError, GenerationRejectedError,
  type GenerationJob, type GenerationRequest,
} from '../../api/generation'
import { loadJson, saveJson } from '../../utils/storage'

const KEY = 'holmes_generation'
const POLL_MS = 2000

/** Kept in localStorage, so a generation can be picked up again after a reload or after playing another case. */
interface Saved {
  /** The last conditions sent: what a retry sends again, and what the form opens with */
  request: GenerationRequest | null
  /** The job being followed; null when there is none */
  jobId: string | null
  startedAt: number
  /** The job was started by someone else (the server makes one at a time) */
  joined: boolean
}

const NOTHING: Saved = { request: null, jobId: null, startedAt: 0, joined: false }

export interface GenerationFailure {
  /** The API's error codes, plus: rejected (400 / 422), job_lost (404), unreachable */
  code: string
  /** The server's own words, when it gave a reason */
  detail?: string
}

export type GenerationPhase = 'idle' | 'running' | 'succeeded' | 'failed'

export interface ScenarioGeneration {
  phase: GenerationPhase
  /** The job as last reported; null until the first report */
  job: GenerationJob | null
  failure: GenerationFailure | null
  request: GenerationRequest | null
  startedAt: number
  joined: boolean
  /** The last progress check did not get through (it goes on trying) */
  offline: boolean
  start: (request: GenerationRequest) => Promise<void>
  /** Puts away the finished or failed job. The conditions are kept. */
  dismiss: () => void
}

export function useScenarioGeneration(): ScenarioGeneration {
  const [saved, setSaved] = useState<Saved>(() => ({ ...NOTHING, ...loadJson<Partial<Saved>>(KEY, {}) }))
  const [job, setJob] = useState<GenerationJob | null>(null)
  const [failure, setFailure] = useState<GenerationFailure | null>(null)
  const [starting, setStarting] = useState(false)
  const [offline, setOffline] = useState(false)
  const { jobId } = saved

  const save = useCallback((next: Saved) => {
    saveJson(KEY, next)
    setSaved(next)
  }, [])

  // Follow the job until it ends. A check that does not get through is simply repeated.
  useEffect(() => {
    if (!jobId) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async () => {
      try {
        const next = await fetchGenerationJob(jobId)
        if (cancelled) return
        setOffline(false)
        setJob(next)
        if (next.status === 'failed') setFailure({ code: next.error?.code ?? 'generation_failed' })
        if (next.status === 'failed' || next.status === 'succeeded') return
      } catch (err) {
        if (cancelled) return
        if (err instanceof GenerationJobLostError) {
          setFailure({ code: 'job_lost' })
          return
        }
        setOffline(true)
      }
      timer = setTimeout(check, POLL_MS)
    }
    void check()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [jobId])

  const start = async (request: GenerationRequest) => {
    setStarting(true)
    setJob(null)
    setFailure(null)
    setOffline(false)
    save({ ...NOTHING, request })
    try {
      const started = await startGeneration(request)
      setJob(started)
      save({ request, jobId: started.job_id, startedAt: Date.now(), joined: false })
    } catch (err) {
      if (err instanceof GenerationBusyError) {
        save({ request, jobId: err.jobId, startedAt: Date.now(), joined: true })
      } else if (err instanceof GenerationRejectedError) {
        setFailure({ code: 'rejected', detail: err.message })
      } else {
        console.warn('scenario generation could not be started:', err)
        setFailure({ code: 'unreachable' })
      }
    } finally {
      setStarting(false)
    }
  }

  const { request } = saved
  const dismiss = useCallback(() => {
    setJob(null)
    setFailure(null)
    setOffline(false)
    save({ ...NOTHING, request })
  }, [request, save])

  const phase: GenerationPhase = failure ? 'failed' : job?.status === 'succeeded' ? 'succeeded' : starting || jobId ? 'running' : 'idle'

  return {
    phase, job, failure, offline, start, dismiss,
    request, startedAt: saved.startedAt, joined: saved.joined,
  }
}
