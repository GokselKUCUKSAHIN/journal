export function createEntryId(now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-').replace('T', 'T')
  const suffix = Math.random().toString(36).slice(2, 6)
  return `${stamp}_${suffix}`
}

export function toDateKey(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function audioPathFor(id: string): string {
  return `audio/${id}.webm`
}
