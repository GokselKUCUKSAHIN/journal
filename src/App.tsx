import { useEffect, useMemo, useRef, useState } from 'react'
import { saveAudio } from './lib/audioStore'
import { decodeToWhisperAudio } from './lib/decodeAudio'
import { downloadEntryZip, downloadTranscript } from './lib/exportArchive'
import { downloadDateRange } from './lib/exportDateRange'
import { audioPathFor, createEntryId, toDateKey } from './lib/ids'
import { SessionRecorder } from './lib/recorder'
import {
  countEntriesByMonth,
  insertEntry,
  listEntries,
  listEntriesByDate,
  listEntriesByDateRange,
  openJournalDb,
} from './lib/sqlite'
import { WhisperClient } from './lib/whisper'
import { WHISPER_MODEL } from './lib/whisperModel'
import type { DayCount, Entry, LoadProgress } from './types'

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
  const [entries, setEntries] = useState<Entry[]>([])
  const [dayEntries, setDayEntries] = useState<Entry[]>([])
  const [counts, setCounts] = useState<DayCount[]>([])
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [month, setMonth] = useState(() => new Date().getMonth() + 1)
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const [rangeStart, setRangeStart] = useState(() => toDateKey(new Date()))
  const [rangeEnd, setRangeEnd] = useState(() => toDateKey(new Date()))
  const [exportFormat, setExportFormat] = useState<'txt' | 'md'>('txt')
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null)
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
      setStatus('Model yükleniyor…')
      setLoadProgress({ message: 'Model yükleniyor…', loaded: 0, total: 0 })
      try {
        const device = await whisperRef.current.load((progress) => {
          setLoadProgress(progress)
          setStatus(progress.message)
        })
        setStatus(`Whisper hazır (${device}).`)
      } finally {
        setLoadProgress(null)
      }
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
      const result = await whisper.transcribe(audio, (progress) => {
        setStatus(progress.message)
      })
      const raw = result.text
      const entry: Entry = {
        id,
        createdAt: createdAt.toISOString(),
        date: toDateKey(createdAt),
        durationMs,
        audioPath,
        audioMime: mimeType,
        rawTranscript: raw,
        journalMarkdown: '',
        model: WHISPER_MODEL,
        language: 'turkish',
      }
      await insertEntry(entry)
      setRawTranscript(raw)
      setSelectedDate(entry.date)
      await refresh(entry.date)
      setStatus('Kayıt ve ham transkript saklandı.')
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
    setRawTranscript('')
  }

  function selectDay(day: number) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    setSelectedDate(date)
    const nextEntries = listEntriesByDate(date)
    setDayEntries(nextEntries)
    setRawTranscript(nextEntries[0]?.rawTranscript ?? '')
  }

  function exportRange() {
    setError('')
    if (!rangeStart || !rangeEnd) {
      setError('Başlangıç ve bitiş tarihi seçin')
      return
    }
    if (rangeStart > rangeEnd) {
      setError('Başlangıç tarihi bitiş tarihinden sonra olamaz')
      return
    }
    const rangeEntries = listEntriesByDateRange(rangeStart, rangeEnd)
    if (rangeEntries.length === 0) {
      setError('Bu tarih aralığında transkript yok')
      return
    }
    downloadDateRange(rangeEntries, rangeStart, rangeEnd, exportFormat)
  }

  const cells = buildCalendarCells(year, month)

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Sesli Günlük</h1>
          <p>Faz 1 · tarayıcıda kayıt ve ham transkript</p>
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
        {loadProgress ? (
          <div className="load-progress">
            <p className="status">
              {loadProgress.total > 0
                ? `Model yükleniyor ${loadProgress.loaded}/${loadProgress.total}`
                : 'Model yükleniyor…'}
            </p>
            <div
              className="bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={Math.max(loadProgress.total, 1)}
              aria-valuenow={loadProgress.loaded}
            >
              <span
                style={{
                  width:
                    loadProgress.total > 0
                      ? `${(loadProgress.loaded / loadProgress.total) * 100}%`
                      : '0%',
                }}
              />
            </div>
          </div>
        ) : (
          <p className="status">{status}</p>
        )}
        {error ? <p className="error">{error}</p> : null}
      </section>

      <section className="panel export-panel">
        <h2>Tarih aralığı dışa aktar</h2>
        <div className="export-row">
          <label>
            Başlangıç
            <input
              type="date"
              value={rangeStart}
              onChange={(event) => setRangeStart(event.target.value)}
            />
          </label>
          <label>
            Bitiş
            <input
              type="date"
              value={rangeEnd}
              onChange={(event) => setRangeEnd(event.target.value)}
            />
          </label>
          <label>
            Format
            <select
              value={exportFormat}
              onChange={(event) => setExportFormat(event.target.value as 'txt' | 'md')}
            >
              <option value="txt">TXT</option>
              <option value="md">Markdown</option>
            </select>
          </label>
          <button type="button" disabled={!ready} onClick={exportRange}>
            Transkriptleri indir
          </button>
        </div>
      </section>

      <div className="layout">
        <section className="panel">
          <h2>Ham transkripsiyon</h2>
          <pre className="raw">{rawTranscript || 'Henüz kayıt yok.'}</pre>
        </section>

        <section className="panel">
          <h2>{selectedDate} ham transkriptleri</h2>
          {dayEntries.length === 0 ? (
            <p className="muted">Bu günde kayıt yok.</p>
          ) : (
            <ul className="entry-list">
              {dayEntries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="entry"
                    onClick={() => setRawTranscript(entry.rawTranscript)}
                  >
                    <strong>
                      {new Date(entry.createdAt).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                    <span>{entry.rawTranscript}</span>
                  </button>
                  <div className="entry-actions">
                    <button type="button" onClick={() => downloadTranscript(entry)}>
                      TXT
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
    </div>
  )
}
