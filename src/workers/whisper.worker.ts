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

function post(message: WorkerOutMessage) {
  self.postMessage(message)
}

async function loadModel(): Promise<void> {
  if (transcriber) {
    post({ type: 'ready', device, model: MODEL })
    return
  }

  const gpuAvailable = 'gpu' in navigator
  if (gpuAvailable) {
    try {
      post({ type: 'progress', message: 'Whisper base WebGPU ile yükleniyor…' })
      transcriber = (await pipeline('automatic-speech-recognition', MODEL, {
        device: 'webgpu',
        progress_callback: (item: { status?: string; file?: string; progress?: number }) => {
          if (item.status === 'progress' && item.file) {
            post({
              type: 'progress',
              message: `${item.file} ${Math.round(item.progress ?? 0)}%`,
            })
          }
        },
      })) as unknown as Transcriber
      device = 'webgpu'
      post({ type: 'ready', device, model: MODEL })
      return
    } catch (error) {
      post({
        type: 'progress',
        message: `WebGPU açılamadı, WASM deneniyor: ${String(error)}`,
      })
    }
  }

  post({ type: 'progress', message: 'Whisper base WASM ile yükleniyor…' })
  transcriber = (await pipeline('automatic-speech-recognition', MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (item: { status?: string; file?: string; progress?: number }) => {
      if (item.status === 'progress' && item.file) {
        post({
          type: 'progress',
          message: `${item.file} ${Math.round(item.progress ?? 0)}%`,
        })
      }
    },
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
      post({ type: 'progress', message: 'Konuşma metne çevriliyor…' })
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
