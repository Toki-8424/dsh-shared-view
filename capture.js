// Hit-test inside the selection only. Never clone the document, read form
// values, or copy free text. Only exact built-in action names may be emitted.
export async function captureRegion(rect) {
  let label = '选区'
  const fail = context => ({ image: null, label, context })
  try {
    const { x, y, w, h } = rect ?? {}
    if (![x, y, w, h].every(Number.isFinite) || w < 0 || h < 0) return fail('选区坐标无效')
    const vw = window.innerWidth, vh = window.innerHeight
    const point = !w && !h
    if (point && (x < 0 || x >= vw || y < 0 || y >= vh)) return fail('点选位置超出视口')
    const left = Math.max(0, point ? x - 120 : x)
    const top = Math.max(0, point ? y - 72 : y)
    const right = Math.min(vw, point ? x + 120 : x + w)
    const bottom = Math.min(vh, point ? y + 72 : y + h)
    const width = right - left, height = bottom - top
    if (!(width > 0 && height > 0)) return fail('选区为空或超出视口')
    const cx = point ? x : left + width / 2, cy = point ? y : top + height / 2
    const position = ['左上','上方','右上','左侧','中央','右侧','左下','下方','右下'][Math.floor(cy * 3 / vh) * 3 + Math.floor(cx * 3 / vw)]
    label = `视口${position}`
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(width, height))
    canvas.width = Math.ceil(width * scale)
    canvas.height = Math.ceil(height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return fail('浏览器无法创建选区画布')
    ctx.scale(canvas.width / width, canvas.height / height)
    ctx.translate(-left, -top)
    ctx.fillStyle = '#e6ebf1'
    ctx.fillRect(left, top, width, height)

    const cache = new Map()
    const blocked = 'input,textarea,select,option,[contenteditable],[role="textbox"],[data-private],[data-sensitive],[data-sv-private],.monaco-editor,.cm-editor,.ProseMirror'
    const actions = new Set(['任务管理','开始录音','停止录音','发送','停止生成','更多','收起右侧边栏','展开右侧边栏','收起左侧边栏','展开左侧边栏','文件','侧边对话','标注','新建会话','搜索','设置','添加附件','上传文件','复制','重新生成','关闭','取消','确认','返回','刷新','历史记录','会话列表'])
    function actionName(el) {
      if (!window.__DSH_BOOT__) return
      const button = el.closest('button,[role="button"]')
      if (!button || button.closest('article,pre,code,[data-message-id],[data-sv-viewer],.markdown,.markdown-body,.prose')) return
      for (const key of ['aria-label', 'title']) {
        const name = button.getAttribute(key)
        if (actions.has(name)) return name
      }
      const text = button.firstChild
      if (text?.nodeType === 3 && !text.nextSibling && text.length <= 8 && actions.has(text.data)) return text.data
    }
    const roles = [ ['button,[role="button"]','按钮'], ['a,[role="link"]','链接'], ['nav,[role="navigation"]','导航'], ['aside','侧栏'], ['header','顶栏'], ['footer','底栏'], ['dialog,[role="dialog"]','弹窗'], ['main','主区域'] ]
    function describe(el) {
      if(el.closest('[data-sv-comparison]'))return {kind:'对比画面',color:'#596679'}
      if (el.closest(blocked) || el.isContentEditable) return { kind: '已遮挡', color: '#596679' }
      if(el.closest('[data-sv-demo]')){
        const button=el.closest('button')
        const action=['确认','打开弹窗','关闭弹窗','更多操作','收起菜单'].find(n=>n===button?.getAttribute('data-sv-action'))
        return {kind:action||'示例区域',action,color:action?'#fce4aa':'#dae4ee'}
      }
      const plane = el.closest('[data-sv-viewer] [data-sv-stage] [data-sv-plane]')
      if (el.closest('iframe,object,embed') || plane?.querySelector(':scope > iframe')) return { kind: '网页', color: '#758196' }
      if (plane) {
        const media = plane.querySelector(':scope > img, :scope > svg, :scope > canvas')
        if (media) return { kind: media.localName === 'svg' ? '地图' : '图片', media, color: '#e6ebf1' }
      }
      const action = actionName(el)
      if (action) return { kind: action, action, color: '#dce7f5' }
      if (el.closest('img,svg,canvas,video')) return { kind: '媒体已遮挡', color: '#99a8bb' }
      const role = roles.find(([selector]) => el.closest(selector))
      const color = window.getComputedStyle(el).backgroundColor
      return { kind: role?.[1] ?? '页面', color: /^rgba?\(/.test(color) && color !== 'rgba(0, 0, 0, 0)' ? color : '#e6ebf1' }
    }
    function hit(px, py) {
      for (const el of document.elementsFromPoint(px, py)) {
        if (!cache.has(el)) {
          const owner = el.closest('[data-sv-ui],[data-sv-viewer]')
          cache.set(el, owner?.hasAttribute('data-sv-ui') && !owner.hasAttribute('data-sv-viewer') ? null : {...describe(el),el})
        }
        const info = cache.get(el)
        if (info) return info
      }
    }
    const focus = hit(cx, cy)
    if(focus?.kind==='对比画面')return fail('对比中，请回到单图再标注')
    const webHint = '网页内部无法采集，请先截图并打码，点「粘贴图」后按 Ctrl/⌘ V 重新标注'
    if (focus?.kind === '网页') return fail(webHint)
    // Use only the top hit and its structural ancestors. Never inspect a
    // sibling under a menu or infer names from arbitrary DOM text.
    const target=focus?.el
    const dialog=target?.closest('dialog,[role="dialog"],[role="alertdialog"]')
    const menu=target?.closest('[role="menu"],[role="listbox"]')
    const layer=menu?(dialog?'弹窗内菜单':'菜单'):dialog?'弹窗':'页面'
    const control=focus?.kind==='已遮挡'?'区域':focus?.action||target?.closest('button,[role="button"]')?'按钮':target?.closest('[role="menuitem"],[role="option"]')?'菜单项':target?.closest('a,[role="link"]')?'链接':'区域'
    const anchor=target&&new WeakRef(target)
    if (focus) label += ` · ${focus.kind}`
    // Bound layout queries on large screens. Each visible run also clips the
    // viewer, so a selection crossing the stage cannot expose its overflow.
    const step = Math.max(4, Math.ceil(Math.sqrt(width * height / 4096)))
    const mediaRuns = new Map(), kinds = new Set()
    for (let py = top; py < bottom; py += step) {
      const dh = Math.min(step, bottom - py)
      let start = left, previous
      function paint(end) {
        if (!previous) return
        const { kind, color, media } = previous
        kinds.add(kind)
        ctx.fillStyle = color
        ctx.fillRect(start, py, end - start, dh)
        if (media) {
          if (!mediaRuns.has(media)) mediaRuns.set(media, [])
          mediaRuns.get(media).push([start, py, end - start, dh])
        }
      }
      for (let px = left; px < right; px += step) {
        const info = hit(px + Math.min(step, right - px) / 2, py + dh / 2)
        if (info !== previous) { paint(px); previous = info; start = px }
      }
      paint(right)
    }
    if (!kinds.size) return fail('选区内没有可采集的画面')
    for (const [el, info] of cache) {
      if (!info || info.media) continue
      const b = el.getBoundingClientRect()
      const l = Math.max(left, b.left), t = Math.max(top, b.top)
      const dw = Math.min(right, b.right) - l, dh = Math.min(bottom, b.bottom) - t
      if (dw < 4 || dh < 4) continue
      ctx.strokeStyle = info.kind === '页面' ? '#94a3b866' : '#758196'
      ctx.strokeRect(l + .5, t + .5, dw - 1, dh - 1)
      if (info.kind !== '页面' && dw > info.kind.length * 12 + 8 && dh > 16) {
        ctx.font = '12px sans-serif'
        ctx.fillStyle = info.kind === '已遮挡' ? '#ffffff' : '#475569'
        ctx.fillText(info.kind, l + 4, t + 14)
      }
    }
    // Only the viewer's fixed offline map uses this format. Draw primitives
    // directly so external references and embedded HTML can never load.
    function drawMap(svg, l, t, dw, dh) {
      const box = svg.getBoundingClientRect(), view = svg.viewBox.baseVal
      ctx.translate(box.left, box.top)
      ctx.scale(box.width / view.width, box.height / view.height)
      for (const node of svg.children) {
        const b = node.getBoundingClientRect()
        if (b.right <= l || b.left >= l + dw || b.bottom <= t || b.top >= t + dh) continue
        const attr = name => node.getAttribute(name)
        const n = name => Number(attr(name)) || 0
        const shape = new Path2D(node.localName === 'path' ? attr('d') : '')
        if (node.localName === 'rect') shape.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'))
        if (node.localName === 'circle') shape.arc(n('cx'), n('cy'), n('r'), 0, 2 * Math.PI)
        if (attr('fill') !== 'none') {
          ctx.fillStyle = attr('fill') || '#334155'
          if (node.localName === 'text') {
            ctx.font = `${n('font-size') || 12}px sans-serif`
            ctx.fillText(node.textContent, n('x'), n('y'))
          } else ctx.fill(shape)
        }
        if (attr('stroke')) {
          ctx.strokeStyle = attr('stroke')
          ctx.lineWidth = n('stroke-width') || 1
          ctx.stroke(shape)
        }
      }
    }
    for (const [media, runs] of mediaRuns) {
      if (media.localName === 'img' && (media.hasAttribute('data-sv-external') ||
          !media.currentSrc?.startsWith('blob:') || media.currentSrc !== media.src)) {
        return fail('外部或来源未确认的图片无法采集，请放入本机图片后重试')
      }
      const stage = media.closest('[data-sv-stage]').getBoundingClientRect()
      const box = media.getBoundingClientRect()
      const svg = media.localName === 'svg'
      const sw = svg ? box.width : media.localName === 'img' ? media.naturalWidth : media.width
      const sh = svg ? box.height : media.localName === 'img' ? media.naturalHeight : media.height
      if (!(sw > 0 && sh > 0)) return fail('画面尚未加载，请稍后重试')
      const fit = Math.min(box.width / sw, box.height / sh)
      const ox = box.left + (box.width - sw * fit) / 2, oy = box.top + (box.height - sh * fit) / 2
      const l = Math.max(left, stage.left, ox), t = Math.max(top, stage.top, oy)
      const dw = Math.min(right, stage.right, ox + sw * fit) - l
      const dh = Math.min(bottom, stage.bottom, oy + sh * fit) - t
      if (!(dw > 0 && dh > 0)) return fail('选区未覆盖画面，请重新选择')
      ctx.save()
      ctx.beginPath()
      for (const run of runs) ctx.rect(...run)
      ctx.clip()
      ctx.beginPath()
      ctx.rect(l, t, dw, dh)
      ctx.clip()
      if (svg) drawMap(media, l, t, dw, dh)
      else ctx.drawImage(media, (l - ox) / fit, (t - oy) / fit, dw / fit, dh / fit, l, t, dw, dh)
      ctx.restore()
    }
    const image = canvas.toDataURL('image/png')
    if (!image.startsWith('data:image/png;base64,')) return fail('选区图片生成失败')
    const notes = []
    if (focus?.action) notes.push(`控件「${focus.action}」`)
    if (kinds.has('图片')) notes.push('原图裁剪，图内文字未遮挡')
    if (kinds.has('地图')) notes.push('地图局部重绘')
    if (kinds.has('网页')) notes.push(webHint)
    if ([...kinds].some(k => !['图片','地图','网页'].includes(k))) notes.push('页面脱敏重绘，仅示布局和固定控件，已隐藏正文和输入内容')
    return { image, label, layer, control, name:focus?.action, anchor, context: `视口 (${Math.round(left)}, ${Math.round(top)}) ${Math.ceil(width)}×${Math.ceil(height)} · ${notes.join('，')}` }
  } catch {
    return fail('选区画面采集失败，请放入截图后重试')
  }
}
