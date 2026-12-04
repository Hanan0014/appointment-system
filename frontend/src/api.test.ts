import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { api, ApiError, getSession, onSignedOut, setSession } from './api'

const fetchMock = vi.fn()

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  setSession(null)
})

afterEach(() => vi.unstubAllGlobals())

test('sends JSON and the token', async () => {
  setSession({ token: 'abc', name: 'Reception' })
  reply(201, { id: 1 })

  const result = await api('/patients', { method: 'POST', body: { phone: '1' } })

  expect(result).toEqual({ id: 1 })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('http://localhost:8000/patients')
  expect(init.method).toBe('POST')
  expect(init.body).toBe('{"phone":"1"}')
  expect(init.headers).toEqual({
    Authorization: 'Bearer abc',
    'Content-Type': 'application/json',
  })
})

test('sends no token when signed out', async () => {
  reply(200, [])
  await api('/health')
  expect(fetchMock.mock.calls[0][1].headers).toEqual({})
})

test('gives the server message for a booking conflict', async () => {
  reply(409, { detail: 'The doctor already has an appointment at this time.' })
  const error = await failure(api('/appointments'))
  expect(error.status).toBe(409)
  expect(error.message).toBe('The doctor already has an appointment at this time.')
})

test('turns validation errors into readable text', async () => {
  reply(422, {
    detail: [
      { loc: ['body', 'full_name'], msg: 'String should have at least 1 character' },
      { loc: ['body', 0, 'end_time'], msg: 'Value error, End time must be after start time' },
    ],
  })
  const error = await failure(api('/patients'))
  expect(error.message).toBe(
    'full name: String should have at least 1 character. ' +
      'end time: End time must be after start time.',
  )
})

test('an HTML error page still gives a readable message', async () => {
  fetchMock.mockResolvedValueOnce(new Response('<h1>Bad gateway</h1>', { status: 502 }))
  const error = await failure(api('/doctors'))
  expect(error.status).toBe(502)
  expect(error.message).toBe('Something went wrong (502). Please try again.')
})

test('a network failure gives a readable message', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const error = await failure(api('/doctors'))
  expect(error.status).toBe(0)
  expect(error.message).toBe('Cannot reach the server. Check your connection and try again.')
})

test('a cancelled request stays an AbortError, so callers can ignore it', async () => {
  fetchMock.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
  await expect(api('/doctors')).rejects.toMatchObject({ name: 'AbortError' })
})

test('an expired token signs the user out', async () => {
  const signedOut = vi.fn()
  const stop = onSignedOut(signedOut)
  setSession({ token: 'old', name: 'Reception' })
  reply(401, { detail: 'Please log in again.' })

  await failure(api('/doctors'))

  expect(getSession()).toBeNull()
  expect(signedOut).toHaveBeenCalledOnce()
  stop()
})

test('a late 401 for an old token does not end the new session', async () => {
  setSession({ token: 'old', name: 'Reception' })
  fetchMock.mockImplementationOnce(async () => {
    setSession({ token: 'new', name: 'Reception' })
    return new Response('{}', { status: 401 })
  })

  await failure(api('/doctors'))

  expect(getSession()?.token).toBe('new')
})

test('a wrong password does not count as being signed out', async () => {
  const signedOut = vi.fn()
  const stop = onSignedOut(signedOut)
  reply(401, { detail: 'Wrong email or password.' })

  const error = await failure(api('/auth/login', { method: 'POST', body: {} }))

  expect(error.message).toBe('Wrong email or password.')
  expect(signedOut).not.toHaveBeenCalled()
  stop()
})

test('does not name a field when the whole request is wrong', async () => {
  reply(422, {
    detail: [{ loc: ['body'], msg: 'Value error, Working hours on the same day must not overlap' }],
  })
  const error = await failure(api('/doctors/1/working-hours'))
  expect(error.message).toBe('Working hours on the same day must not overlap.')
})

test('a request cancelled while its reply arrives is an AbortError, never empty data', async () => {
  const body = new ReadableStream({
    start: (stream) => stream.error(new DOMException('Aborted', 'AbortError')),
  })
  fetchMock.mockResolvedValueOnce(new Response(body, { status: 200 }))
  await expect(api('/doctors')).rejects.toMatchObject({ name: 'AbortError' })
})

test('a broken successful reply is an error, never empty data', async () => {
  fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }))
  const error = await failure(api('/doctors'))
  expect(error.message).toBe('Something went wrong (200). Please try again.')
})

test('sends a file as form data, letting the browser set its type', async () => {
  setSession({ token: 'abc', name: 'Reception' })
  reply(200, { text: 'hello' })
  const form = new FormData()
  form.append('audio', new Blob(['x'], { type: 'audio/webm' }), 'speech.webm')

  await api('/assistant/transcribe', { method: 'POST', form })

  const init = fetchMock.mock.calls[0][1]
  expect(init.body).toBe(form)
  expect(init.headers).toEqual({ Authorization: 'Bearer abc' })
})
