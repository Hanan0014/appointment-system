const COLOURS = [
  'bg-[#e8f1fa] text-[#003087]',
  'bg-[#e6f3ec] text-[#00401e]',
  'bg-[#fff4d6] text-[#6b4500]',
  'bg-[#f3e8f3] text-[#5c1a5c]',
  'bg-[#e3f2f2] text-[#004747]',
]

/** Initials in a circle. The colour comes from the name, so it stays the same. */
export default function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const words = name.replace(/^Dr\.? /, '').split(/\s+/).filter(Boolean)
  const initials = words.slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'
  const colour = COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLOURS.length]
  const dimensions = size === 'sm' ? 'size-8 text-xs' : 'size-10 text-sm'
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold ${dimensions} ${colour}`}>
      {initials}
    </span>
  )
}
