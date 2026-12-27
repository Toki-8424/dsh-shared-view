import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { createVoice } from './voice.js'

function fixture(t) {
  const events = [], calls = [], requests = []
  const provider = { id: 'sensevoice-local', location: 'host-local', preparation: { phase: 'ready' } }
  const catalog = { providers: [provider], selection: { providerId: 'cloud' }, maxAudioBytes: 4194304, maxDurationSeconds: 120 }
  const speech = {
    catalog: async () => ({ ok: true, value: catalog }),
    transcribe: async (request, signal) => {
      requests.push({ request, signal })
      return { ok: true, value: { text: '你好，世界。' } }
    }
  }
  const track = { stop() { calls.push('stop') } }
  const stream = { getTracks: () => [track] }
  const mediaDevices = { async getUserMedia(options) { calls.push(options); return stream } }
  const node = name => ({ connect() {}, disconnect() { calls.push(name) } })
  const processor = node('processor')
  class AudioContext {
    constructor({ sampleRate }) { this.sampleRate = sampleRate }
    async resume() {}
    createMediaStreamSource() { return node('source') }
    createScriptProcessor() { return processor }
    async close() { calls.push('close') }
  }
  for (const [key, value] of Object.entries({ navigator: { mediaDevices }, AudioContext })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key])
  }
  const voice = createVoice({ remote: { speech } })
  t.after(() => voice.abort())
  const start = () => voice.start({ onText: s => events.push(s), onError: s => events.push(s), onEnd: () => events.push('end') })
  const feed = () => processor.onaudioprocess({ inputBuffer: { getChannelData: () => [-1, 0, 1] } })
  return { voice, events, requests, calls, provider, catalog, speech, mediaDevices, stream, track, start, feed, processor }
}

test('explicit local Chinese WAV, single final result, cleanup before recognition', async t => {
  const f = fixture(t)
  assert.deepEqual(f.calls, [])
  f.start(); f.start(); await flush()
  f.feed(); f.feed(); f.voice.stop(); f.voice.stop()
  assert.deepEqual(f.calls, [{ audio: true }, 'stop', 'source', 'processor', 'close'])
  assert.equal(f.processor.onaudioprocess, null)
  await flush()
  assert.equal(f.requests.length, 1)
  const { audioBase64, ...options } = f.requests[0].request
  assert.deepEqual(options, { providerId: 'sensevoice-local', language: 'zh' })
  assert.equal(Buffer.from(audioBase64, 'base64').toString('hex'),
    '524946463000000057415645666d74201000000001000100803e0000007d000002001000646174610c00000000800000ff7f00800000ff7f')
  assert.deepEqual(f.events, ['你好，世界。', 'end'])
})

for (const change of [{ location: 'cloud' }, { id: 'other' }, { preparation: { phase: 'unprepared' } }]) {
  test(`reject before permission ${JSON.stringify(change)}`, async t => {
    const f = fixture(t)
    Object.assign(f.provider, change)
    f.start(); await flush()
    assert.deepEqual(f.calls, [])
    assert.match(f.events[0], /系统听写/)
    assert.equal(f.events[1], 'end')
  })
}

test('recheck provider after recording', async t => {
  const f = fixture(t)
  f.start(); await flush(); f.feed()
  f.provider.location = 'cloud'
  f.voice.stop(); await flush()
  assert.deepEqual(f.requests, [])
  assert.match(f.events[0], /系统听写/)
})

test('late permission after cancellation releases the stream', async t => {
  const f = fixture(t), pending = Promise.withResolvers()
  f.mediaDevices.getUserMedia = () => pending.promise
  f.start(); await flush(); f.voice.abort(); f.voice.abort()
  pending.resolve(f.stream); await flush()
  assert.deepEqual(f.calls, ['stop'])
  assert.deepEqual(f.events, ['end'])
})

test('cancel pending recognition and ignore late result', async t => {
  const f = fixture(t), pending = Promise.withResolvers()
  let signal
  f.speech.transcribe = (_, s) => { signal = s; return pending.promise }
  f.start(); await flush(); f.feed(); f.voice.stop(); await flush()
  f.voice.abort()
  assert.equal(signal.aborted, true)
  pending.resolve({ ok: true, value: { text: 'late' } }); await flush()
  assert.deepEqual(f.events, ['end'])
})

test('device lost releases all resources without recognition', async t => {
  const f = fixture(t)
  f.start(); await flush(); f.feed(); f.track.onended()
  assert.deepEqual(f.calls, [{ audio: true }, 'stop', 'source', 'processor', 'close'])
  assert.equal(f.events[1], 'end')
  assert.deepEqual(f.requests, [])
})

test('denied permission reports a short error without leaking details', async t => {
  const f = fixture(t)
  f.mediaDevices.getUserMedia = async () => { throw Error('private') }
  f.start(); await flush()
  assert.match(f.events[0], /权限/)
  assert.doesNotMatch(f.events[0], /private/)
  assert.equal(f.events[1], 'end')
})
