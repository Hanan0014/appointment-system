const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const STORAGE_KEY = 'session'

export type Session = { token: string; name: string }

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// Kept in memory as well, so login still works if the browser blocks storage.
let session: Session | null = readStoredSession()
const signedOutListeners = new Set<() => void>()

function readStoredSession(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const valid = typeof value?.token === 'string' && typeof value?.name === 'string'
    return valid ? value : null
  } catch {
    return null
  }
}

export function getSession(): Session | null {
  return session
}

export function setSession(value: Session | null): void {
  session = value
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage is blocked. The session lasts until the page is reloaded.
  }
}

/** Run the listener when the server rejects our token. Returns a function to stop. */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener)
  return () => signedOutListeners.delete(listener)
}

type Options = {
  method?: string
  body?: unknown
  /** Files, such as a voice recording. Sent instead of a JSON body. */
  form?: FormData
  signal?: AbortSignal
}

/** Call the backend. Throws ApiError with a message that can be shown to the user. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const token = session?.token
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(API_URL + path, {
      method: options.method ?? 'GET',
      headers,
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      signal: options.signal,
    })
  } catch (error) {
    if (isAbort(error)) throw error
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.')
  }

  let data: unknown = null
  let readable = true
  try {
    data = await response.json()
  } catch (error) {
    if (isAbort(error)) throw error
    readable = false // such as an HTML error page
  }
  if (response.ok && readable) return data as T

  // Ignore a late reply that belongs to an earlier login.
  if (response.status === 401 && token && token === session?.token) {
    setSession(null)
    signedOutListeners.forEach((listener) => listener())
  }
  throw new ApiError(response.status, errorMessage(response.status, data))
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

type ValidationItem = { loc: (string | number)[]; msg: string }

function errorMessage(status: number, data: unknown): string {
  const detail = (data as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return (detail as ValidationItem[])
      .map(({ loc, msg }) => {
        const text = `${msg.replace('Value error, ', '')}.`
        if (loc.length < 2) return text // about the whole request
        return `${String(loc.at(-1)).replaceAll('_', ' ')}: ${text}`
      })
      .join(' ')
  }
  return `Something went wrong (${status}). Please try again.`
}
