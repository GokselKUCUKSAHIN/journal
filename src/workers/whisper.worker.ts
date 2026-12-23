/// <reference lib="webworker" />

import { ModelRegistry, pipeline } from '@huggingface/transformers'
import { WHISPER_MODEL } from '../lib/whisperModel'
import type { WhisperDevice, WorkerInMessage, WorkerOutMessage } from '../types'

const MODEL = WHISPER_MODEL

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
let expectedTotal = 0

function post(message: WorkerOutMessage) {
  self.postMessage(message)
}

function resetFileProgress() {
  seenFiles.clear()
  doneFiles.clear()
  expectedTotal = 0
}

function reportLoadProgress() {
  const total = Math.max(seenFiles.size, expectedTotal)
  const loaded = doneFiles.size
  if (total === 0) {
    post({ type: 'progress', message: 'Model yükleniyor…', loaded: 0, total: 0 })
    return
  }
  post({
    type: 'progress',
    message: `Model yükleniyor ${loaded}/${total}`,
    loaded,
    total,
  })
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
  reportLoadProgress()
}

async function prepareFileProgress(
  nextDevice: WhisperDevice,
  dtype: 'fp16' | 'q8',
): Promise<void> {
  resetFileProgress()
  try {
    const files = await ModelRegistry.get_pipeline_files(
      'automatic-speech-recognition',
      MODEL,
      { device: nextDevice, dtype },
    )
    expectedTotal = files.length
    for (const file of files) seenFiles.add(file)
  } catch {
    expectedTotal = 0
  }
  reportLoadProgress()
}

async function loadModel(): Promise<void> {
  if (transcriber) {
    post({ type: 'ready', device, model: MODEL })
    return
  }

  const gpuAvailable = 'gpu' in navigator
  if (gpuAvailable) {
    try {
      await prepareFileProgress('webgpu', 'fp16')
      transcriber = (await pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu',
        dtype: 'fp16',
        progress_callback: reportFileProgress,
      })) as unknown as Transcriber
      device = 'webgpu'
      post({ type: 'ready', device, model: MODEL })
      return
    } catch {
      transcriber = null
    }
  }

  await prepareFileProgress('wasm', 'q8')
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
