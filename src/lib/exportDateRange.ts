import type { Entry } from '../types'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function formatDayTag(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}

export function buildDateRangeExport(entries: Entry[]): string {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const list = groups.get(entry.date) ?? []
    list.push(entry)
    groups.set(entry.date, list)
  }

  const blocks: string[] = []
  for (const [date, dayEntries] of groups) {
    const body = dayEntries.map((entry) => entry.rawTranscript).join('\n\n')
    blocks.push(`${formatDayTag(date)}:\n${body}`)
  }
  return blocks.join('\n\n')
}

export function downloadDateRange(
  entries: Entry[],
  startDate: string,
  endDate: string,
  format: 'txt' | 'md',
) {
  const text = buildDateRangeExport(entries)
  const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
  downloadBlob(new Blob([text], { type: mime }), `transkript_${startDate}_${endDate}.${format}`)
}
