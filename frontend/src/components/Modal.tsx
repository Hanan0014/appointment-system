import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

type Props = {
  title: string
  icon?: ReactNode
  /** Blocks closing while something is being saved. */
  busy?: boolean
  onClose: () => void
  children: ReactNode
}

/** A dialog that traps focus, closes with Escape and returns focus when it closes. */
export default function Modal({ title, icon, busy = false, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(e) => busy && e.preventDefault()}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-0 shadow-xl backdrop:bg-ink/60"
    >
      <div className="flex items-center gap-3 border-b border-line px-6 py-4">
        {icon && <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand">{icon}</span>}
        <h2 id="dialog-title" className="flex-1 text-lg font-semibold">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          disabled={busy}
          onClick={() => dialog.current?.close()}
          className="-mr-2 cursor-pointer rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink disabled:opacity-50"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      {children}
    </dialog>
  )
}

/** Close the nearest dialog, for buttons inside its content. */
export function closeDialog(element: HTMLElement | null) {
  element?.closest('dialog')?.close()
}
