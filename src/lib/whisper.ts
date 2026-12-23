import type { LoadProgress, WhisperDevice, WorkerOutMessage } from '../types'

type ResultPayload = Extract<WorkerOutMessage, { type: 'result' }>
type ProgressHandler = (progress: LoadProgress) => void

export class WhisperClient {
  private worker: Worker
  private ready: Promise<WhisperDevice>

  constructor() {
    this.worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.ready = new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<WorkerOutMessage>) => {
        if (event.data.type === 'ready') {
          this.worker.removeEventListener('message', onMessage)
          resolve(event.data.device)
        }
        if (event.data.type === 'error') {
          this.worker.removeEventListener('message', onMessage)
          reject(new Error(event.data.message))
        }
      }
      this.worker.addEventListener('message', onMessage)
    })
  }

  load(onProgress?: ProgressHandler): Promise<WhisperDevice> {
    const progressListener = (event: MessageEvent<WorkerOutMessage>) => {
      if (event.data.type === 'progress') {
        onProgress?.({
          message: event.data.message,
          loaded: event.data.loaded,
          total: event.data.total,
        })
      }
    }
    this.worker.addEventListener('message', progressListener)
    this.worker.postMessage({ type: 'load' })
    return this.ready.finally(() => {
      this.worker.removeEventListener('message', progressListener)
    })
  }

  transcribe(
    audio: Float32Array,
    onProgress?: ProgressHandler,
  ): Promise<ResultPayload> {
    return new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<WorkerOutMessage>) => {
        if (event.data.type === 'progress') {
          onProgress?.({
            message: event.data.message,
            loaded: event.data.loaded,
            total: event.data.total,
          })
        }
        if (event.data.type === 'result') {
          this.worker.removeEventListener('message', onMessage)
          resolve(event.data)
        }
        if (event.data.type === 'error') {
          this.worker.removeEventListener('message', onMessage)
          reject(new Error(event.data.message))
        }
      }
      this.worker.addEventListener('message', onMessage)
      this.worker.postMessage({ type: 'transcribe', audio }, [audio.buffer])
    })
  }
}
