export type Entry = {
  id: string
  createdAt: string
  date: string
  durationMs: number
  audioPath: string
  audioMime: string
  rawTranscript: string
  journalMarkdown: string
  model: string
  language: string
}

export type DayCount = {
  date: string
  count: number
}

export type WhisperDevice = 'webgpu' | 'wasm'

export type WorkerInMessage =
  | { type: 'load' }
  | { type: 'transcribe'; audio: Float32Array }

export type WorkerOutMessage =
  | { type: 'progress'; message: string }
  | { type: 'ready'; device: WhisperDevice; model: string }
  | {
      type: 'result'
      text: string
      chunks: Array<{ text: string; timestamp: [number, number] | null }>
    }
  | { type: 'error'; message: string }
