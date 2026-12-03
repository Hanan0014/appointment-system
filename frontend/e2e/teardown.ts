import { readFileSync } from 'node:fs'

/** Fail the run if any control appeared on screen but was never used by a test. */
export default function teardown() {
  // A partial run cannot use everything, so only check the full one.
  if (process.argv.slice(2).some((arg) => !arg.startsWith('-') && arg !== 'test')) return
  if (process.argv.some((arg) => arg === '-g' || arg.startsWith('--grep'))) return

  const seen = new Set<string>()
  const used = new Set<string>()
  const file = `${import.meta.dirname}/../node_modules/.e2e/controls.jsonl`
  for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
    const found = JSON.parse(line)
    found.seen.forEach((key: string) => seen.add(key))
    found.used.forEach((key: string) => used.add(key))
  }
  const unused = [...seen].filter((key) => !used.has(key)).sort()
  console.log(`\nControls seen: ${seen.size}, used: ${[...seen].length - unused.length}`)
  if (unused.length > 0) throw new Error(`Controls never used:\n  ${unused.join('\n  ')}`)
}
