export function createVoice(ctx) {
  const providerId = 'sensevoice-local'
  const unavailable = 'DSH 主机语音识别未就绪，请使用系统听写。'
  const rate = 16000
  let current

  async function capacity() {
    const result = await ctx.remote.speech.catalog()
    const catalog = result.ok && result.value
    if (!catalog || !catalog.providers.some(p => p.id === providerId &&
      p.location === 'host-local' && p.preparation?.phase === 'ready')) return 0
    const limit = Math.floor(Math.min(120 * rate, catalog.maxDurationSeconds * rate,
      (catalog.maxAudioBytes - 44) / 2))
    return limit > 0 ? limit : 0
  }

  function encode(run) {
    const bytes = new Uint8Array(run.count * 2 + 44)
    const view = new DataView(bytes.buffer)
    const ascii = (offset, text) => bytes.set(new TextEncoder().encode(text), offset)
    ascii(0, 'RIFF')
    view.setUint32(4, bytes.length - 8, true)
    ascii(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, rate, true)
    view.setUint32(28, rate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    ascii(36, 'data')
    view.setUint32(40, bytes.length - 44, true)
    bytes.set(run.pcm.subarray(0, run.count * 2), 44)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 16384) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
    }
    return btoa(binary)
  }

  function release(run) {
    clearTimeout(run.timer)
    if (run.processor) run.processor.onaudioprocess = null
    for (const track of run.stream?.getTracks() ?? []) {
      track.onended = null
      track.stop()
    }
    run.source?.disconnect()
    run.processor?.disconnect()
    run.audio?.close().catch(() => {})
    run.stream = run.source = run.processor = run.audio = null
  }

  function finish(run, error, text) {
    if (current !== run) return
    current = undefined
    release(run)
    run.pcm = null
    run.controller.abort()
    try {
      if (error) run.callbacks.onError(error)
      else if (text) run.callbacks.onText(text)
    } finally {
      run.callbacks.onEnd()
    }
  }

  async function open(run) {
    let failure = unavailable
    try {
      const limit = await capacity()
      if (current !== run) return
      if (!limit) return finish(run, unavailable)
      failure = '无法使用麦克风，请检查权限或使用系统听写。'
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // A pending browser permission prompt cannot be cancelled by AbortSignal.
      if (current !== run) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      run.stream = stream
      run.timer = setTimeout(() => stop(), Math.ceil(limit * 1000 / rate))
      for (const track of stream.getTracks()) {
        track.onended = () => finish(run, '麦克风已断开，请重试。')
      }
      const audio = run.audio = new AudioContext({ sampleRate: rate })
      if (audio.sampleRate !== rate) return finish(run, failure)
      await audio.resume()
      if (current !== run) return
      run.source = audio.createMediaStreamSource(stream)
      run.processor = audio.createScriptProcessor(512, 1, 1)
      run.pcm = new Uint8Array(limit * 2)
      const data = new DataView(run.pcm.buffer)
      run.processor.onaudioprocess = event => {
        if (current !== run || run.stopping) return
        const samples = event.inputBuffer.getChannelData(0)
        for (let i = 0; i < samples.length && run.count < limit; i++) {
          const value = Math.max(-1, Math.min(1, samples[i]))
          data.setInt16(run.count++ * 2, value * (value < 0 ? 32768 : 32767), true)
        }
        if (run.count === limit) stop()
      }
      run.source.connect(run.processor)
      // Leave the output buffer silent, so the microphone never plays back.
      run.processor.connect(audio.destination)
    } catch {
      finish(run, failure)
    }
  }

  async function recognize(run) {
    try {
      const limit = await capacity()
      if (current !== run) return
      if (limit < run.count) return finish(run, unavailable)
      const audioBase64 = encode(run)
      run.pcm = null
      const result = await ctx.remote.speech.transcribe({ providerId, language: 'zh', audioBase64 }, run.controller.signal)
      if (!result.ok) return finish(run, unavailable)
      const text = result.value.text.trim()
      finish(run, text ? null : '没听清，请再说一次。', text)
    } catch {
      finish(run, unavailable)
    }
  }

  function stop() {
    const run = current
    if (!run || run.stopping) return
    run.stopping = true
    release(run)
    if (!run.count) return finish(run, '未录到声音，请重试。')
    void recognize(run)
  }

  function abort() {
    if (current) finish(current)
  }

  function start(callbacks) {
    if (current) return
    current = { callbacks, count: 0, controller: new AbortController() }
    void open(current)
  }

  return { start, stop, abort }
}
