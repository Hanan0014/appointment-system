import { useEffect, useState } from 'react'
import { api, ApiError } from '../api'
import type { Patient } from '../types'

const WAIT_FOR_TYPING_MS = 250

/** Search as the user types. Change reload to search again. */
export default function usePatientSearch(query: string, reload = 0) {
  const [results, setResults] = useState<Patient[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api<Patient[]>(`/patients?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((found) => {
          setResults(found)
          setError('')
        })
        .catch((e) => e instanceof ApiError && setError(e.message))
    }, WAIT_FOR_TYPING_MS)
    // Typing again cancels the old search, so a slow reply cannot replace a newer one.
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, reload])

  return { results, error }
}
