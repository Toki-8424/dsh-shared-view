export function checkedCommand(input) {
  if (!input || !['open','mark','pan','zoom','reset'].includes(input.action)) throw Error('不支持此操作')
  const out = {action:input.action}
  if (input.url !== undefined) {
    if (input.action !== 'open' || typeof input.url !== 'string' || input.url.length > 2048) throw Error('网址无效')
    const u = new URL(input.url)
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw Error('仅支持无凭据、参数和片段的网页地址')
    out.url = u.href
  }
  for (const key of ['x','y','w','h','scale']) {
    const n = input[key]
    if (n === undefined) continue
    if (!Number.isFinite(n) || (key==='scale' ? n<0.25 || n>8 : n<0 || n>1)) throw Error('坐标或缩放超出范围')
    out[key] = n
  }
  if (['pan','mark'].includes(out.action) && (out.x===undefined || out.y===undefined)) throw Error('需要 x 和 y')
  if (out.action==='zoom' && !out.scale) throw Error('需要 scale')
  if (typeof input.text==='string') out.text=input.text.slice(0,120)
  return out
}

export function foldCommands(state, event) {
  if (event.type!=='tool/result' || event.seq<state.inherited || event.data.message?.isError) return state
  const cmd=event.data.meta?.sharedViewV1
  if (!cmd || cmd.id!==event.data.message?.toolCallId || typeof cmd.id!=='string') return state
  try {
    const item={...checkedCommand(cmd),id:cmd.id,at:event.time}
    return {...state,commands:[...state.commands.slice(-11),item]}
  } catch { return state }
}
