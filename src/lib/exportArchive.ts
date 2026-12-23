import JSZip from 'jszip'
import { loadAudio } from './audioStore'
import type { Entry } from '../types'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function downloadJournal(entry: Entry) {
  downloadBlob(
    new Blob([entry.journalMarkdown], { type: 'text/markdown;charset=utf-8' }),
    `${entry.date}_${entry.id}.md`,
  )
}

export async function downloadEntryZip(entry: Entry) {
  const zip = new JSZip()
  zip.file('transcript.txt', entry.rawTranscript)
  zip.file('journal.md', entry.journalMarkdown)
  const audio = await loadAudio(entry.audioPath)
  if (audio) {
    zip.file(`${entry.id}.webm`, audio)
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  downloadBlob(blob, `${entry.date}_${entry.id}.zip`)
}
