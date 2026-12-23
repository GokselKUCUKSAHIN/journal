import { useEffect, useMemo, useRef, useState } from 'react'
import { saveAudio } from './lib/audioStore'
import { decodeToWhisperAudio } from './lib/decodeAudio'
import { downloadEntryZip, downloadJournal } from './lib/exportArchive'
import { audioPathFor, createEntryId, toDateKey } from './lib/ids'
import { buildJournalMarkdown } from './lib/journal'
import { SessionRecorder } from './lib/recorder'
import {
  countEntriesByMonth,
  insertEntry,
  listEntries,
  listEntriesByDate,
  openJournalDb,
} from './lib/sqlite'
import { WhisperClient } from './lib/whisper'
import type { DayCount, Entry } from './types'

const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  )
}

function buildCalendarCells(year: number, month: number): Array<number | null> {
  const first = new Date(year, month - 1, 1)
  const startOffset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, month, 0).getDate()
  const cells: Array<number | null> = Array.from({ length: startOffset }, () => null)
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export default function App() {
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('Veritabanı açılıyor…')
  const [error, setError] = useState('')
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [rawTranscript, setRawTranscript] = useState('')
  const [journalMarkdown, setJournalMarkdown] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [dayEntries, setDayEntries] = useState<Entry[]>([])
  const [counts, setCounts] = useState<DayCount[]>([])
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [month, setMonth] = useState(() => new Date().getMonth() + 1)
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const recorderRef = useRef<SessionRecorder | null>(null)
  const whisperRef = useRef<WhisperClient | null>(null)

  const countMap = useMemo(() => {
    return new Map(counts.map((item) => [item.date, item.count]))
  }, [counts])

  async function refresh(date = selectedDate, nextYear = year, nextMonth = month) {
    setEntries(listEntries())
    setDayEntries(listEntriesByDate(date))
    setCounts(countEntriesByMonth(nextYear, nextMonth))
  }

  useEffect(() => {
    openJournalDb()
      .then(() => refresh())
      .then(() => {
        setReady(true)
        setStatus('Hazır. Kayda başlamak için düğmeye basın.')
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err))
        setStatus('Başlatılamadı')
      })
    // first load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function ensureWhisper(): Promise<WhisperClient> {
    if (!whisperRef.current) {
      whisperRef.current = new WhisperClient()
      setStatus('Whisper modeli yükleniyor…')
      const device = await whisperRef.current.load(setStatus)
      setStatus(`Whisper hazır (${device}).`)
    }
    return whisperRef.current
  }

  async function startRecording() {
    setError('')
    try {
      const recorder = new SessionRecorder()
      await recorder.start()
      recorderRef.current = recorder
      setRecording(true)
      setStatus('Kayıt sürüyor… Durdurmak için tekrar basın.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function stopAndProcess() {
    const recorder = recorderRef.current
    if (!recorder) return
    setRecording(false)
    setBusy(true)
    setError('')
    try {
      const { blob, durationMs, mimeType } = await recorder.stop()
      recorderRef.current = null
      const createdAt = new Date()
      const id = createEntryId(createdAt)
      const audioPath = audioPathFor(id)
      await saveAudio(audioPath, blob)
      setStatus('Ses kaydedildi. Metne çevriliyor…')

      const audio = await decodeToWhisperAudio(blob)
      const whisper = await ensureWhisper()
      const result = await whisper.transcribe(audio, setStatus)
      const raw = result.text
      const journal = buildJournalMarkdown(raw, createdAt, result.chunks)
      const entry: Entry = {
        id,
        createdAt: createdAt.toISOString(),
        date: toDateKey(createdAt),
        durationMs,
        audioPath,
        audioMime: mimeType,
        rawTranscript: raw,
        journalMarkdown: journal,
        model: 'onnx-community/whisper-base',
        language: 'turkish',
      }
      await insertEntry(entry)
      setRawTranscript(raw)
      setJournalMarkdown(journal)
      setSelectedDate(entry.date)
      await refresh(entry.date)
      setStatus('Kayıt, ham metin ve journal saklandı.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setStatus('İşlem tamamlanamadı')
    } finally {
      setBusy(false)
    }
  }

  function changeMonth(delta: number) {
    const next = new Date(year, month - 1 + delta, 1)
    const nextYear = next.getFullYear()
    const nextMonth = next.getMonth() + 1
    const nextDate = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
    setYear(nextYear)
    setMonth(nextMonth)
    setSelectedDate(nextDate)
    setCounts(countEntriesByMonth(nextYear, nextMonth))
    setDayEntries(listEntriesByDate(nextDate))
  }

  function selectDay(day: number) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    setSelectedDate(date)
    setDayEntries(listEntriesByDate(date))
  }

  const cells = buildCalendarCells(year, month)

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Sesli Günlük</h1>
          <p>Faz 1 · tarayıcıda kayıt, ham metin ve journal</p>
        </div>
        <p className="deferred">Faz 2 senkron ertelendi</p>
      </header>

      <section className="panel record-panel">
        <button
          type="button"
          className={recording ? 'record stop' : 'record'}
          disabled={!ready || busy}
          onClick={() => {
            if (recording) void stopAndProcess()
            else void startRecording()
          }}
        >
          {recording ? 'Kaydı durdur' : 'Kaydı başlat'}
        </button>
        <p className="status">{status}</p>
        {error ? <p className="error">{error}</p> : null}
      </section>

      <div className="layout">
        <section className="panel">
          <h2>Ham transkripsiyon</h2>
          <pre className="raw">{rawTranscript || 'Henüz kayıt yok.'}</pre>
        </section>

        <section className="panel">
          <h2>Journal</h2>
          <pre className="journal">{journalMarkdown || 'Journal burada görünecek.'}</pre>
        </section>
      </div>

      <div className="layout">
        <section className="panel">
          <div className="calendar-head">
            <button type="button" onClick={() => changeMonth(-1)}>
              Önceki
            </button>
            <h2>{monthLabel(year, month)}</h2>
            <button type="button" onClick={() => changeMonth(1)}>
              Sonraki
            </button>
          </div>
          <div className="weekdays">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="calendar">
            {cells.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} className="empty" />
              const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const count = countMap.get(date) ?? 0
              return (
                <button
                  key={date}
                  type="button"
                  className={date === selectedDate ? 'day selected' : 'day'}
                  onClick={() => selectDay(day)}
                >
                  <span>{day}</span>
                  {count > 0 ? <small>{count}</small> : null}
                </button>
              )
            })}
          </div>
        </section>

        <section className="panel">
          <h2>{selectedDate} journal listesi</h2>
          {dayEntries.length === 0 ? (
            <p className="muted">Bu günde kayıt yok.</p>
          ) : (
            <ul className="entry-list">
              {dayEntries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="entry"
                    onClick={() => {
                      setRawTranscript(entry.rawTranscript)
                      setJournalMarkdown(entry.journalMarkdown)
                    }}
                  >
                    <strong>
                      {new Date(entry.createdAt).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                    <span>{entry.journalMarkdown.split('\n')[2] ?? 'Journal'}</span>
                  </button>
                  <div className="entry-actions">
                    <button type="button" onClick={() => downloadJournal(entry)}>
                      MD
                    </button>
                    <button type="button" onClick={() => void downloadEntryZip(entry)}>
                      ZIP
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="muted">Toplam kayıt: {entries.length}</p>
        </section>
      </div>
    </div>
  )
}
