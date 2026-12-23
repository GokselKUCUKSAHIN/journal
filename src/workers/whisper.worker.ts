/// <reference lib="webworker" />

import { pipeline } from '@huggingface/transformers'
import type { WhisperDevice, WorkerInMessage, WorkerOutMessage } from '../types'

const MODEL = 'onnx-community/whisper-base'

type Transcriber = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{
  text: string
  chunks?: Array<{ text: string; timestamp: [number, number] | null }>
}>

let transcriber: Transcriber | null = null
let device: WhisperDevice = 'wasm'
const seenFiles = new Set<string>()
const doneFiles = new Set<string>()

function post(message: WorkerOutMessage) {
  self.postMessage(message)
}

function resetFileProgress() {
  seenFiles.clear()
  doneFiles.clear()
}

function reportFileProgress(item: { status?: string; file?: string }) {
  if (!item.file) return
  if (
    item.status === 'initiate' ||
    item.status === 'download' ||
    item.status === 'progress' ||
    item.status === 'done'
  ) {
    seenFiles.add(item.file)
  }
  if (item.status === 'done') {
    doneFiles.add(item.file)
  }
  const total = seenFiles.size
  const loaded = doneFiles.size
  if (total === 0) return
  post({
    type: 'progress',
    message: `Model yükleniyor ${loaded}/${total}`,
    loaded,
    total,
  })
}

async function loadModel(): Promise<void> {
  if (transcriber) {
    post({ type: 'ready', device, model: MODEL })
    return
  }

  const gpuAvailable = 'gpu' in navigator
  if (gpuAvailable) {
    try {
      resetFileProgress()
      post({ type: 'progress', message: 'Model yükleniyor 0/0', loaded: 0, total: 0 })
      transcriber = (await pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu',
        progress_callback: reportFileProgress,
      })) as unknown as Transcriber
      device = 'webgpu'
      post({ type: 'ready', device, model: MODEL })
      return
    } catch {
      post({
        type: 'progress',
        message: 'Model yükleniyor 0/0',
        loaded: 0,
        total: 0,
      })
    }
  }

  resetFileProgress()
  post({ type: 'progress', message: 'Model yükleniyor 0/0', loaded: 0, total: 0 })
  transcriber = (await pipeline('automatic-speech-recognition', MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: reportFileProgress,
  })) as unknown as Transcriber
  device = 'wasm'
  post({ type: 'ready', device, model: MODEL })
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  try {
    if (event.data.type === 'load') {
      await loadModel()
      return
    }

    if (event.data.type === 'transcribe') {
      await loadModel()
      if (!transcriber) throw new Error('Whisper modeli yüklenemedi')
      post({
        type: 'progress',
        message: 'Konuşma metne çevriliyor…',
        loaded: 0,
        total: 0,
      })
      const output = await transcriber(event.data.audio, {
        language: 'turkish',
        task: 'transcribe',
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
      })
      post({
        type: 'result',
        text: output.text,
        chunks: output.chunks ?? [],
      })
    }
  } catch (error) {
    post({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
