import { CheckCircle2, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

const SHOW_FOR_MS = 6000

const ToastContext = createContext<(message: string) => void>(() => {})

/** Confirms that something was saved, then fades away on its own. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const [shown, setShown] = useState(0) // a new number restarts the timer

  const show = useCallback((text: string) => {
    setMessage(text)
    setShown((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), SHOW_FOR_MS)
    return () => clearTimeout(timer)
  }, [message, shown])

  return (
    <ToastContext value={show}>
      {children}
      {/* Always present, so screen readers announce each new message. */}
      {/* Bottom left, away from the Edit and Book buttons on the right of each page. */}
      <div role="status" aria-live="polite" className="fixed inset-x-4 bottom-4 z-50 flex justify-center sm:inset-x-auto sm:left-6">
        {message && (
          <div className="flex max-w-md items-start gap-3 rounded-xl bg-ink px-4 py-3 text-white shadow-lg">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-[#78be20]" />
            <p className="text-sm">{message}</p>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setMessage('')}
              className="-m-1 cursor-pointer rounded p-1 text-white/80 hover:text-white"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext>
  )
}

export function useToast(): (message: string) => void {
  return useContext(ToastContext)
}
