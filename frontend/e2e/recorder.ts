/**
 * Runs inside the page. Notes every control that appears and every control that is used,
 * so the suite can fail if something clickable was never tried.
 */
export function recordControls() {
  const seen = new Set<string>()
  const used = new Set<string>()
  const CONTROLS = 'button, a[href], input, select, textarea, [role=button]'

  function nameOf(element: Element): string {
    const label = element.closest('label')
    const text =
      element.getAttribute('aria-label') ??
      (label ? (label.firstChild?.textContent ?? '') || label.textContent : element.textContent) ??
      ''
    return text.trim()
  }

  // Many controls differ only in data. Group them, such as all free-time buttons.
  function keyOf(element: Element): string {
    const tag = element.tagName.toLowerCase()
    let name = nameOf(element)
    if (/^\d+:\d\d [ap]m$/.test(name)) name = '(free time)'
    else if (/^\d+:\d\d [ap]m, /.test(name)) name = '(suggested time)'
    else if (element.closest('[aria-label="Matching patients"]')) name = '(patient result)'
    else if (/^Book \d+:\d\d [ap]m with /.test(name)) name = '(free time on the schedule)'
    else if (/^\d+:\d\d [ap]m .+, (Booked|Completed|Cancelled)$/.test(name)) name = '(appointment)'
    else if (/^Stop \(\d+s\)$/.test(name)) name = 'Stop (seconds left)'
    else if (/^Edit ./.test(name)) name = 'Edit (patient)'
    const area = element.closest('dialog')
      ? 'dialog'
      : element.closest('header')
        ? 'header'
        : (element.closest('section[aria-label="Booking assistant"]') && 'assistant') || 'page'
    return `${location.pathname} | ${area} | ${tag} | ${name}`
  }

  function look() {
    for (const element of document.querySelectorAll(CONTROLS)) {
      // A disabled control cannot be used, so it counts only once it is enabled.
      if (element.checkVisibility() && !element.matches(':disabled')) seen.add(keyOf(element))
    }
  }

  function use(event: Event) {
    const element = (event.target as Element | null)?.closest?.(CONTROLS)
    if (!element) return
    const field = /^(INPUT|SELECT|TEXTAREA)$/.test(element.tagName)
    // Clicking into a field is not enough. Its value must change.
    if (field === (event.type !== 'click')) used.add(keyOf(element))
  }

  for (const type of ['click', 'input', 'change']) document.addEventListener(type, use, true)
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(look).observe(document.body, {
      childList: true, subtree: true, attributes: true,
    })
    look()
  })
  Object.assign(window, {
    __controls: () => {
      look()
      return { seen: [...seen], used: [...used] }
    },
  })
}
