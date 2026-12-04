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
    else if (/^Book \d+:\d\d [ap]m (with|on) /.test(name)) name = '(free time on the schedule)'
    else if (/^\d+:\d\d [ap]m .+, (Booked|Completed|Cancelled)$/.test(name)) name = '(appointment)'
    else if (/^Stop \(\d+s\)$/.test(name)) name = 'Stop (seconds left)'
    else if (/^Edit ./.test(name)) name = 'Edit (patient)'
    // The same control on each weekday counts once, such as "Monday start 1".
    name = name.replace(/\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/g, '(day)').replace(/ \d+$/, ' n')
    const area = element.closest('dialog')
      ? 'dialog'
      : element.closest('header')
        ? 'header'
        : (element.closest('section[aria-label="Booking assistant"]') && 'assistant') || 'page'
    const path = location.pathname.replace(/\/\d+$/, '/(id)')
    return `${path} | ${area} | ${tag} | ${name}`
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
    // The router changes the address before it swaps the page, so wait for the page to settle.
    let timer = 0
    const lookSoon = () => {
      clearTimeout(timer)
      timer = window.setTimeout(look, 250)
    }
    new MutationObserver(lookSoon).observe(document.body, {
      childList: true, subtree: true, attributes: true,
    })
    look()
  })
  Object.assign(window, {
    // Waits like lookSoon, in case a test ends just as the address changes.
    __controls: () =>
      new Promise((done) =>
        setTimeout(() => {
          look()
          done({ seen: [...seen], used: [...used] })
        }, 300),
      ),
  })
}
