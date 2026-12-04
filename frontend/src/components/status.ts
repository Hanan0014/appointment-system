import type { Appointment } from '../types'

/** Each status has a word as well as a colour, so colour is never the only signal. */
export const STATUS: Record<Appointment['status'], { label: string; tag: string; block: string }> = {
  booked: {
    label: 'Booked',
    tag: 'bg-brand-soft text-brand-dark',
    block: 'border-brand bg-brand-soft hover:bg-[#d4e5f6]',
  },
  completed: {
    label: 'Completed',
    tag: 'bg-ok-soft text-[#00401e]',
    block: 'border-ok bg-ok-soft hover:bg-[#d3eadc]',
  },
  cancelled: {
    label: 'Cancelled',
    tag: 'bg-canvas text-muted',
    block: 'border-muted/50 bg-[repeating-linear-gradient(135deg,#f0f4f5_0_6px,#e4e9eb_6px_12px)] text-muted',
  },
}
