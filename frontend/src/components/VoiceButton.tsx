import { LoaderCircle, Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'

const MAX_SECONDS = 30

type Props = {
  disabled: boolean
  onText: (text: string) => void
  onError: (message: string) => void
}

/** Record a short spoken request. The server turns it into text with a speech model. */
export default function VoiceButton({ disabled, onText, onError }: Props) {
  const [state, setState] = useState<'idle' | 'recording' | 'sending'>('idle')
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)

  // Stop the microphone if the page changes while recording.
  useEffect(() => () => stopMicrophone(recorder.current), [])

  useEffect(() => {
    if (state !== 'recording') return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [state])

  useEffect(() => {
    if (seconds >= MAX_SECONDS) recorder.current?.stop()
  }, [seconds])

  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null // this browser cannot record, so typing is the only way
  }

  async function start() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      const blocked = e instanceof DOMException && e.name === 'NotAllowedError'
      onError(
        blocked
          ? 'Microphone access is blocked. Allow it in the browser, or type the request.'
          : 'No microphone was found. Please type the request.',
      )
      return
    }
    const chunks: Blob[] = []
    const media = new MediaRecorder(stream)
    media.ondataavailable = (event) => chunks.push(event.data)
    media.onstop = () => {
      stopMicrophone(media)
      send(new Blob(chunks, { type: media.mimeType || 'audio/webm' }))
    }
    recorder.current = media
    setSeconds(0)
    setState('recording')
    onError('')
    media.start()
  }

  async function send(recording: Blob) {
    setState('sending')
    try {
      const form = new FormData()
      form.append('audio', recording, 'speech')
      const reply = await api<{ text: string }>('/assistant/transcribe', { method: 'POST', form })
      if (reply.text) onText(reply.text)
      else onError('Nothing was heard. Please try again, or type the request.')
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
    setState('idle')
  }

  if (state === 'recording') {
    return (
      <button type="button" className="button-danger" onClick={() => recorder.current?.stop()}>
        <Square aria-hidden className="size-4 fill-current" />
        Stop ({MAX_SECONDS - seconds}s)
      </button>
    )
  }
  return (
    <button
      type="button"
      className="button-plain"
      disabled={disabled || state === 'sending'}
      onClick={start}
    >
      {state === 'sending' ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin" />
      ) : (
        <Mic aria-hidden className="size-4 text-brand" />
      )}
      {state === 'sending' ? 'Writing it down...' : 'Speak'}
    </button>
  )
}

function stopMicrophone(media: MediaRecorder | null) {
  media?.stream.getTracks().forEach((track) => track.stop())
}
