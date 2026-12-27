import test from 'node:test'
import assert from 'node:assert/strict'
import { createDialog } from './dialog.js'

const batch = { id: 'a', text: '#1 (2,3) 左侧\n#2 (4,5) 右侧', images: ['data:image/png;base64,QUJD', 'data:image/jpeg;base64,eA=='] }
const accepted = { ok: true, value: { accepted: true } }
function source(snapshot) {
  const listeners = new Set()
  return {
    getSnapshot: () => snapshot,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    notify() { for (const fn of listeners) fn() },
    count: () => listeners.size,
  }
}
function setup(prompt = async () => accepted) {
  const entries = [], commands = [], requests = [], replies = [], statuses = [], actions = []
  const projection = source({ commands }), eventSource = source({ entries })
  const state = { sessionId: 'side', openState: 'open' }
  const session = {
    sessionId: 'side', ...source(state),
    projections: { faceOf(key) { assert.equal(key, 'sharedViewV1'); return projection } },
    prompt(...args) { requests.push(args); return prompt(...args) },
  }
  const binding = { sessionId: 'side', session, eventSource }
  const calls = []
  const sessions = {
    async fork(opts) { calls.push(['fork', opts]); return 'side' },
    retain(id, opts) {
      calls.push(['retain', id, opts.source])
      return { sessionId: id, ready: Promise.resolve(binding), release() { calls.push(['release']) } }
    },
  }
  const dialog = createDialog({ sessions }, 'main', {
    onReply: reply => replies.push(reply), onCommand: cmd => actions.push(cmd.id), onStatus: msg => statuses.push(msg),
  })
  function push(type, data) {
    entries.push({ type: type === 'assistant/live-chunk' ? 'transient' : 'event', event: { type, data } })
    eventSource.notify()
  }
  return { ...dialog, calls, sessions, state, session, projection, eventSource, entries, commands, requests, replies, statuses, actions, push,
    admit(rpcId = requests.at(-1)[3]) { push('user/message', { source: { kind: 'user', rpcId } }) },
    reply(text) { push('assistant/message', { message: { content: [{ type: 'reasoning', text: 'private' }, { type: 'text', text }] } }) },
    end(kind = 'completed') { push('turn/end', { reason: { kind } }) },
  }
}

test('lazy side-only fork, one batch, retained across rounds, clean disposal', async () => {
  const d = setup()
  assert.deepEqual(d.calls, [])
  await d.send(batch)
  assert.deepEqual(d.calls, [['fork', { sessionId: 'main', origin: 'side', allowMigration: false }], ['retain', 'side', 'controllerOperation']])
  assert.deepEqual(d.requests[0].slice(0, 2), [[{ type: 'text', text: batch.text },
    { type: 'image', mediaType: 'image/png', data: 'QUJD' }, { type: 'image', mediaType: 'image/jpeg', data: 'eA==' }], 'queue'])
  await assert.rejects(d.send(batch), /等待/)
  d.admit(); d.reply('一'); d.end()
  await d.send({ id: 'b', text: '继续' })
  assert.equal(d.requests.length, 2)
  assert.notEqual(d.requests[0][3], d.requests[1][3])
  d.admit(); d.reply('二'); d.end()
  assert.deepEqual(d.replies.at(-1), { id: 'b', text: '二', done: true })
  d.dispose(); d.dispose()
  assert.deepEqual(d.calls.slice(2), [['release']])
  assert.equal(d.session.count() + d.eventSource.count() + d.projection.count(), 0)
})

test('history, unrelated turns and hidden blocks excluded, live settlement never doubled', async () => {
  const d = setup()
  d.reply('主对话'); d.end()
  await d.send(batch)
  d.admit('other'); d.reply('无关'); d.end()
  assert.deepEqual(d.replies, [])
  d.admit()
  d.push('assistant/live-chunk', { chunk: { type: 'text-delta', text: '甲' } })
  d.entries.pop(); d.reply('甲'); d.eventSource.notify(); d.reply('乙'); d.end()
  assert.deepEqual(d.replies.map(r => [r.text, r.done]), [['甲', false], ['甲\n\n乙', false], ['甲\n\n乙', true]])
})

test('projection is scoped to this round, ordered and replay safe', async () => {
  const d = setup()
  d.commands.push({ id: 'old', at: Date.now() + 1000 })
  await d.send(batch)
  d.commands.push({ id: 'stale', at: 0 }, { id: 'x', at: Date.now() }, { id: 'y', at: Date.now() })
  d.projection.notify(); assert.deepEqual(d.actions, [])
  d.admit(); d.projection.notify(); d.end('aborted')
  d.commands.push({ id: 'z', at: Date.now() }); d.projection.notify()
  assert.deepEqual(d.actions, ['x', 'y'])
  assert.match(d.statuses.at(-1), /未完成/)
})

test('invalid image fails whole batch before fork', async () => {
  const d = setup()
  await assert.rejects(d.send({ ...batch, images: [...batch.images, 'bad'] }), /图片格式/)
  assert.deepEqual(d.calls, [])
})

test('no fallback on fork failure, main id, wrong binding or failed open', async () => {
  for (const change of [d => { d.sessions.fork = async () => { throw Error('fork failed') } },
    d => { d.sessions.fork = async () => 'main' }, d => { d.session.sessionId = 'main' }, d => { d.state.openState = 'error' }]) {
    const d = setup(); change(d)
    await assert.rejects(d.send(batch), /发送失败/)
    assert.equal(d.requests.length, 0)
    assert.match(d.statuses.at(-1), /发送失败/)
  }
})

test('confirmed rejection allows retry', async () => {
  const d = setup(async () => ({ ok: false, error: { code: 'session/attachment-invalid', message: '图片过大' } }))
  await assert.rejects(d.send(batch), e => !e.uncertain && e.message.includes('图片过大'))
  await assert.rejects(d.send(batch), /图片过大/)
  assert.equal(d.requests.length, 2)
})

test('lost receipt prevents resubmission but late reply can still be observed', async () => {
  const d = setup(async () => { throw Error('offline') })
  await assert.rejects(d.send(batch), { uncertain: true })
  await assert.rejects(d.send(batch), /等待/)
  d.admit(); d.reply('已收到'); d.end()
  assert.equal(d.requests.length, 1)
  assert.equal(d.replies.at(-1).text, '已收到')
})

test('dispose during fork or after submission prevents late effects', async () => {
  const d = setup(), pending = d.send(batch)
  d.dispose(); await assert.rejects(pending, /关闭/)
  assert.equal(d.calls.length, 1)
  const other = setup(); await other.send(batch); other.dispose(); other.admit(); other.reply('late')
  assert.equal(other.replies.length, 0)
  assert.equal(other.eventSource.count(), 0)
})

test('a completed round takes precedence over a late acceptance or lost receipt', async () => {
  for (const lost of [false, true]) {
    const d = setup(async () => {
      d.admit(); d.reply('已完成'); d.end()
      if (lost) throw Error('offline')
      return accepted
    })
    await d.send(batch)
    assert.equal(d.statuses.at(-1), '侧对话已回复')
    assert.deepEqual(d.replies.at(-1), { id: 'a', text: '已完成', done: true })
  }
})

test('session timeout is not proof of rejection', async () => {
  const d = setup(async () => ({ ok: false, error: { code: 'session/wait-timeout' } }))
  await assert.rejects(d.send(batch), { uncertain: true })
  d.dispose()
})
