const BASE = import.meta.env.VITE_API_URL ?? ''

export async function resetSession(maxIndictAttempts?: number): Promise<void> {
  await fetch(`${BASE}/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ max_indict_attempts: maxIndictAttempts }),
  })
}
