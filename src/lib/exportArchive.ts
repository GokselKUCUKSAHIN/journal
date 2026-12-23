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

export function downloadTranscript(entry: Entry) {
  downloadBlob(
    new Blob([entry.rawTranscript], { type: 'text/plain;charset=utf-8' }),
    `${entry.date}_${entry.id}.txt`,
  )
}

export async function downloadEntryZip(entry: Entry) {
  const zip = new JSZip()
  zip.file('transcript.txt', entry.rawTranscript)
  const audio = await loadAudio(entry.audioPath)
  if (audio) {
    zip.file(`${entry.id}.webm`, audio)
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  downloadBlob(blob, `${entry.date}_${entry.id}.zip`)
}
