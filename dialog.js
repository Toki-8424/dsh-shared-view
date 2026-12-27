export function createDialog(ctx, sessionId, { onReply, onStatus, onCommand }) {
  let childId, ref, active
  let disposed = false
  const abort = new AbortController()

  function status(message) {
    if (!disposed) onStatus(message)
  }

  function closeRound(round) {
    if (active !== round) return
    active = undefined
    for (const unsubscribe of round.subscriptions) unsubscribe()
  }

  function ensureLive() {
    if (disposed) throw new Error('侧对话已关闭')
  }

  async function openSide() {
    const sessions = ctx.sessions
    if (!sessionId || !sessions?.fork || !sessions.retain) throw new Error('无法创建侧对话')
    if (!childId) {
      const id = await sessions.fork({ sessionId, origin: 'side', allowMigration: false })
      ensureLive()
      if (typeof id !== 'string' || !id.trim() || id === sessionId) throw new Error('未获得独立侧对话')
      childId = id
    }
    ref ??= sessions.retain(childId, { source: 'controllerOperation', connection: true, signal: abort.signal })
    try {
      const binding = await ref.ready
      ensureLive()
      const state = binding.session.getSnapshot()
      if ([ref.sessionId, binding.sessionId, binding.session.sessionId, state.sessionId].some(id => id !== childId)) {
        throw new Error('侧对话身份不匹配')
      }
      if (state.removed || state.openState !== 'open') throw new Error(state.openError?.message || '侧对话未就绪')
      return binding
    } catch (error) {
      ref?.release()
      ref = undefined
      throw error
    }
  }

  function observe(round, { session, eventSource }) {
    const projection = onCommand && session.projections.faceOf('sharedViewV1')
    const commands = () => projection?.getSnapshot()?.commands ?? []
    const seen = new Set(commands().map(item => item.id))
    const start = Date.now()
    function deliver() {
      if (active !== round || !round.admitted) return
      for (const command of commands()) {
        if (active !== round || !command?.id || !(command.at >= start) || seen.has(command.id)) continue
        seen.add(command.id)
        try { onCommand(command) } catch { status('侧对话的展示指令执行失败') }
      }
    }

    function finish(message) {
      closeRound(round)
      onReply({ id: round.id, text: round.text, done: true })
      status(message)
    }

    // Rebuild from the current window. A settled message replaces its live
    // chunks, and a reconnect may replay a complete window including history.
    function update() {
      if (active !== round) return
      const { entries } = eventSource.getSnapshot()
      const index = entries.findLastIndex(({ event }) => event.type === 'user/message'
        && event.data.source?.kind === 'user' && event.data.source.rpcId === round.requestId)
      if (index < 0) return
      round.admitted = true
      deliver()
      if (active !== round) return
      const blocks = []
      let live = ''
      for (let i = index + 1; i < entries.length; i++) {
        const { type, data } = entries[i].event
        if (type === 'assistant/live-chunk' && data.chunk.type === 'text-delta') live += data.chunk.text
        if (type === 'assistant/message') {
          const text = data.message.content.filter(part => part.type === 'text').map(part => part.text).join('')
          if (text) blocks.push(text)
        }
        if (type === 'turn/end') {
          round.text = blocks.join('\n\n')
          const reason = data.reason
          return finish(reason.kind === 'completed' ? (round.text ? '侧对话已回复' : '侧对话未返回文字')
            : `侧对话未完成 · ${reason.error?.message || reason.kind}`)
        }
      }
      if (live) blocks.push(live)
      const text = blocks.join('\n\n')
      if (text !== round.text) {
        round.text = text
        onReply({ id: round.id, text, done: false })
      }
    }
    round.subscriptions.push(eventSource.subscribe(update))
    if (projection) round.subscriptions.push(projection.subscribe(deliver))
    round.subscriptions.push(session.subscribe(() => {
      if (active !== round) return
      const state = session.getSnapshot()
      if (state.removed || state.openState === 'error' || state.lastAgentError) {
        update()
        if (active === round) finish(`侧对话异常 · ${state.lastAgentError || state.openError?.message || '会话不可用'}`)
      }
    }))
  }

  async function send({ id, text, images = [] }) {
    ensureLive()
    if (active) {
      status('请等待上一轮侧对话完成')
      throw new Error('请等待上一轮侧对话完成')
    }
    const round = active = { id, text: '', subscriptions: [] }
    let submitted = false
    try {
      if (typeof text !== 'string' || !text.trim()) throw new Error('缺少标注文字')
      const content = [{ type: 'text', text }, ...images.map(url => {
        const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)
        if (!match || match[2].length % 4) throw new Error('标注图片格式无效')
        return { type: 'image', mediaType: match[1], data: match[2] }
      })]
      status('正在打开侧对话')
      const binding = await openSide()
      ensureLive()
      if (binding.session.getSnapshot().running) throw new Error('侧对话正在运行，请稍后再发')
      round.requestId = crypto.randomUUID()
      observe(round, binding)
      submitted = true
      const result = await binding.session.prompt(content, 'queue', abort.signal, round.requestId)
      if (!result?.ok || result.value?.accepted !== true) {
        const code = result?.error?.code
        if (!round.admitted && result?.ok === false && [
          'session/attachment-invalid', 'session/agent-busy', 'session/writer-held',
          'session/model-unavailable', 'session/invalid-time-zone', 'session/migration-required',
        ].includes(code)) submitted = false
        throw new Error(result?.error?.message || '未收到受理回执')
      }
      if (active === round) status('已发送，等待侧对话回复')
    } catch (cause) {
      // An admitted user/message proves acceptance even if the RPC reply was lost.
      if (round.admitted) return
      const error = new Error(`${submitted ? '侧对话受理状态未知，请勿重复发送' : '侧对话发送失败'} · ${cause?.message || cause}`)
      if (submitted) error.uncertain = true
      else closeRound(round)
      status(error.message)
      throw error
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (active) closeRound(active)
    abort.abort()
    ref?.release()
    ref = undefined
  }

  return { send, dispose }
}
