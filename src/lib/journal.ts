const CONNECTORS = ['Önce', 'Sonra', 'Ardından', 'Daha sonra', 'En sonunda']

function splitIntoBeats(raw: string, chunks?: Array<{ text: string }>): string[] {
  const fromChunks = (chunks ?? [])
    .map((chunk) => chunk.text.trim())
    .filter(Boolean)
  if (fromChunks.length > 0) return fromChunks

  const sentences = raw
    .split(/(?<=[.!?…])\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (sentences.length > 0) return sentences

  const words = raw.trim().split(/\s+/).filter(Boolean)
  const beats: string[] = []
  for (let i = 0; i < words.length; i += 24) {
    beats.push(words.slice(i, i + 24).join(' '))
  }
  return beats
}

function connectorFor(index: number, total: number): string {
  if (index === 0) return CONNECTORS[0]
  if (index === total - 1 && total > 2) return CONNECTORS[4]
  return CONNECTORS[Math.min(index, 3)]
}

export function buildJournalMarkdown(
  rawTranscript: string,
  createdAt: Date,
  chunks?: Array<{ text: string }>,
): string {
  const beats = splitIntoBeats(rawTranscript, chunks)
  const dateLabel = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(createdAt)
  const timeLabel = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(createdAt)

  const lines = beats.map((beat, index) => {
    const connector = connectorFor(index, beats.length)
    return `${index + 1}. ${connector} ${beat}`
  })

  return [`# ${dateLabel} — ${timeLabel}`, '', ...lines, ''].join('\n')
}
