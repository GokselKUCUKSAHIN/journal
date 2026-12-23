const PREFERRED_MIME = 'audio/webm;codecs=opus'

export function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Bu tarayıcı MediaRecorder desteklemiyor')
  }
  if (MediaRecorder.isTypeSupported(PREFERRED_MIME)) {
    return PREFERRED_MIME
  }
  if (MediaRecorder.isTypeSupported('audio/webm')) {
    return 'audio/webm'
  }
  throw new Error('Chrome WebM/Opus kaydı gerekli')
}

export class SessionRecorder {
  private mediaRecorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private stream: MediaStream | null = null
  private startedAt = 0
  mimeType = PREFERRED_MIME

  async start(): Promise<void> {
    this.mimeType = pickRecorderMimeType()
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new Error('Mikrofon izni verilmedi')
      }
      throw error instanceof Error ? error : new Error('Mikrofon açılamadı')
    }
    this.chunks = []
    this.mediaRecorder = new MediaRecorder(this.stream, {
      mimeType: this.mimeType,
      audioBitsPerSecond: 48000,
    })
    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data)
    }
    this.startedAt = Date.now()
    this.mediaRecorder.start()
  }

  async stop(): Promise<{ blob: Blob; durationMs: number; mimeType: string }> {
    const recorder = this.mediaRecorder
    if (!recorder) throw new Error('Kayıt başlamadı')

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: this.mimeType }))
      }
      recorder.onerror = () => reject(new Error('Kayıt durdurulamadı'))
      recorder.stop()
    })

    this.stream?.getTracks().forEach((track) => track.stop())
    this.mediaRecorder = null
    this.stream = null
    return {
      blob,
      durationMs: Date.now() - this.startedAt,
      mimeType: this.mimeType,
    }
  }
}
