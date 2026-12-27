import {paintedBox} from './core.js'

// Bound to the visible panel only. Never observe clipboard activity elsewhere.
export function bindImagePaste(panel,accept,show,notify){
  const doc=panel.ownerDocument,nav=doc.defaultView.navigator
  const supported=accept.split(',')
  let revision=0,alive=true,handled=false,pressed=false
  const invalidate=()=>{revision++;handled=false;pressed=false}
  const editable='input,textarea,select,iframe,dialog,[contenteditable],[role="textbox"]'
  const focused=()=>{
    const active=doc.activeElement
    return alive&&panel.isConnected&&!doc.hidden&&doc.hasFocus()&&panel.getClientRects().length>0&&
      panel.contains(active)&&!active.closest(editable)&&!active.isContentEditable
  }
  function paste(e){
    if(!e.isTrusted||e.defaultPrevented||!focused()||e.target.closest(editable))return
    const data=e.clipboardData
    if(!data)return
    const files=Array.from(data.files||[]).filter(file=>file.type.startsWith('image/'))
    const items=Array.from(data.items||[]).filter(item=>item.kind==='file'&&item.type.startsWith('image/'))
    if(!files.length&&!items.length)return
    e.preventDefault();e.stopPropagation()
    if(handled)return
    revision++
    const item=items.find(i=>supported.includes(i.type))||items[0]
    const file=files.find(f=>supported.includes(f.type))||item?.getAsFile()||files[0]
    if(file)show(file)
    else notify('无法取得剪贴板图片，请重新复制或选择本机图片。')
  }
  async function key(e){
    if(!e.isTrusted||e.defaultPrevented||e.isComposing||!focused()||e.target.closest(editable))return
    if(e.key?.toLowerCase()!=='v'||e.altKey||e.shiftKey)return
    if(e.metaKey&&!e.ctrlKey){invalidate();return}
    if(!e.ctrlKey||e.metaKey||!/Mac/i.test(nav.userAgentData?.platform||nav.platform||''))return
    e.preventDefault();e.stopPropagation()
    if(e.repeat)return
    handled=false;pressed=true
    const token=++revision,current=()=>token===revision&&focused()
    try{
      const items=await nav.clipboard.read()
      if(!current())return
      for(const item of items){
        const type=supported.find(t=>item.types.includes(t))
        if(!type)continue
        const image=await item.getType(type)
        if(current()){handled=pressed;show(image)}
        return
      }
      notify('剪贴板里没有支持的图片，请复制图片后重试。')
    }catch{if(current())notify('无法读取剪贴板图片，请试用 ⌘V 或选择本机图片。')}
  }
  const up=e=>{if(e.key?.toLowerCase()==='v'){pressed=false;handled=false}}
  // During annotation the SVG overlay is above the stage. Check the visible
  // panel bounds as well as the event target before accepting a file there.
  function drop(e){
    const data=e.dataTransfer
    if(!alive||!e.isTrusted||e.defaultPrevented||doc.hidden||!panel.isConnected||!panel.getClientRects().length||!Array.from(data?.types||[]).includes('Files'))return
    const r=panel.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)return
    if(panel.querySelector?.('dialog[open]')||(!panel.contains(e.target)&&!e.target.closest?.('.sv-cover')))return
    e.preventDefault();e.stopPropagation()
    if(e.type==='dragover'){
      data.dropEffect='copy';panel.setAttribute('data-sv-drop','');return
    }
    clearDrop();invalidate()
    const files=Array.from(data.files||[])
    const file=files.find(f=>supported.includes(f.type))
    if(file)show(file)
    else notify('请拖入 PNG、JPEG、WebP、GIF 或 AVIF 图片文件。')
  }
  const clearDrop=()=>panel.removeAttribute?.('data-sv-drop')
  const dragEvents={drop,dragover:drop,dragleave:clearDrop,dragend:clearDrop}
  for(const [type,fn] of Object.entries(dragEvents))doc.addEventListener?.(type,fn,true)
  const events={paste,keydown:key,keyup:up,focusout:invalidate,pointerdown:invalidate}
  for(const [type,fn] of Object.entries(events))panel.addEventListener(type,fn)
  return ()=>{
    alive=false;clearDrop()
    for(const [type,fn] of Object.entries(events))panel.removeEventListener(type,fn)
    for(const [type,fn] of Object.entries(dragEvents))doc.removeEventListener?.(type,fn,true)
  }
}

export function createViewer(React,t=(s,...n)=>s.replace(/\{(\d+)\}/g,(_,i)=>n[i])) {
  const {createElement: h, useState, useEffect, useRef} = React
  const home = {scale: 1, x: .5, y: .5, marks: []}
  const map = {kind: 'map', label: '离线示意地图', src: ''}
  const clamp = (value, fallback, min = 0, max = 1) => Number.isFinite(value)
    ? Math.min(max, Math.max(min, value)) : fallback
  const percent = value => `${Math.round(value * 10000) / 100}%`
  const accept = 'image/png,image/jpeg,image/webp,image/gif,image/avif'

  function website(input) {
    if (typeof input !== 'string' || input.length > 4096 || !/^https?:\/\//i.test(input) || /[\s\\\u0000-\u001f\u007f]/.test(input)) return null
    try {
      const url = new URL(input)
      const local = ['127.0.0.1', 'localhost'].includes(url.hostname)
      const host = globalThis.location
      const port = url.port || (url.protocol === 'http:' ? '80' : '443')
      if (url.username || url.password || url.origin === host?.origin || port === host?.port || port === '52027') return null
      if (url.protocol !== 'https:' && !local) return null
      const photo = url.protocol === 'https:' && /\.(png|jpe?g|gif|webp|avif)$/i.test(url.pathname)
      return {kind: photo ? 'remote' : 'web', label: url.host, src: url.href, origin: url.origin}
    } catch { return null }
  }

  function move(view, cmd) {
    const x = clamp(cmd.x, view.x), y = clamp(cmd.y, view.y)
    switch (cmd.action) {
      case 'reset': return home
      case 'pan': return {...view, x, y}
      case 'zoom': return {...view, x, y, scale: clamp(cmd.scale, view.scale, .25, 8)}
      case 'mark': {
        const w = clamp(cmd.w, .14, .01), height = clamp(cmd.h, .18, .01)
        const text = typeof cmd.text === 'string' ? cmd.text.trim().slice(0, 80) : ''
        const mark = {x: Math.min(x, 1 - w), y: Math.min(y, 1 - height), w, height, text}
        return {...view, marks: [...view.marks.slice(-31), mark]}
      }
      default: return view
    }
  }

  function terrain(after=false) {
    const line = (d, stroke, strokeWidth) => h('path', {d, stroke, strokeWidth, fill: 'none'})
    const label = (x, y, text, fontSize = 17) => h('text', {x, y, fontSize, fill: '#dce6da'}, text)
    const river = 'M241 -30 C197 120 429 89 343 249 L258 391'
    return h('svg', {xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 720 360', preserveAspectRatio: 'none', width: '100%', height: '100%', role: 'img', 'aria-label': t('离线示意地图')},
      h('rect', {x: 0, y: 0, width: 720, height: 360, fill: after?'#21453e':'#192d2d'}),
      ...Array.from({length: 54}, (_, i) => {
        const y = i * 9 - 70
        return line(`M-8 ${y} C110 ${y + 141} 162 ${y - 135} 293 ${y} S510 ${y + 38} 577 ${y - 13} S642 ${y - 68} 735 ${y - 31}`, '#233b39', 1)
      }),
      line(river, '#426879', 42), line(river, after?'#3c91af':'#31586c', 35),
      ...['M530 -8 Q440 172 564 373', 'M-8 254 Q156 208 205 373', 'M150 376 C268 210 501 463 544 296 Q557 196 726 224'].flatMap(d => [line(d, '#111d21', 8), line(d, '#a09879', 4)]),
      ...(after?[line('M75 285 Q225 123 415 152 T665 86','#13333c',21),line('M75 285 Q225 123 415 152 T665 86','#7eecbe',11),
        ...[[75,285],[414,152],[665,86]].map(([cx,cy])=>h('circle',{cx,cy,r:11,fill:'#173a34',stroke:'#9effdc',strokeWidth:6}))]:[]),
      label(95, 212, t('A 区')), label(589, 158, t('B 区')), label(205, 340, t('C 区')), label(19, 338, t('离线示意地图'), 14),
      ...[[155, 251], [469, 165], [498, 185], [528, 271]].map(([cx, cy]) => h('circle', {cx, cy, r: 8, stroke: '#101718', strokeWidth: 4, fill: '#ffce40'})))
  }
  const localMap = terrain(),afterMap=terrain(true)
  const css = `
    [data-sv-viewer]{--sv-panel:var(--dsw-alias-bg-layer-1,#141515);--sv-line:var(--dsw-alias-border-l2,#474747);--sv-hover:var(--dsw-alias-interactive-bg-hover,#8882);width:100%;height:100%;min-width:0;min-height:0;display:flex;flex-direction:column;gap:8px;color:var(--dsw-alias-label-primary,#ededed);font:14px/1.45 system-ui,sans-serif}
    [data-sv-viewer] *{box-sizing:border-box}
    [data-sv-viewer] :is(button,input){color:inherit;font:inherit;background:transparent;border:0;min-width:0;border-radius:7px;padding:6px 8px}
    [data-sv-viewer] button{cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:28px;min-height:28px;padding:5px}
    [data-sv-viewer] button:hover{background:var(--sv-hover)}
    [data-sv-viewer] :focus-visible{outline:2px solid var(--dsw-alias-accent-primary,#bddb39);outline-offset:-2px}
    [data-sv-viewer] form,[data-sv-viewer] form label,[data-sv-viewer] aside{display:flex;align-items:center;gap:4px;min-width:0}
    [data-sv-viewer] form label{background:var(--sv-panel);border:1px solid var(--sv-line);border-radius:10px;flex:1;padding-left:9px}
    [data-sv-viewer] input::placeholder,[data-sv-viewer] small{color:var(--dsw-alias-label-secondary,#a8aaab)}
    [data-sv-stage]{position:relative;flex:1;min-height:0;overflow:hidden;border-radius:12px;background:#182021;isolation:isolate;user-select:none}
    [data-sv-plane]{position:absolute;inset:0;transform-origin:0 0}
    [data-sv-plane]>:is(svg,img,iframe){display:block;width:100%;height:100%;border:0;object-fit:contain}
    [data-sv-mark]{position:absolute;border:2px solid #439bff;border-radius:8px;background:#439bff21;pointer-events:none}
    [data-sv-mark] span{display:inline-block;max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:2px 6px;border-radius:10px;background:#1564c7;color:white;font-size:12px;font-weight:650;transform-origin:0 0}
    [data-sv-viewer] aside{position:absolute;bottom:8px;right:8px;max-width:calc(100% - 16px);overflow:auto;background:var(--sv-panel);border:1px solid var(--sv-line);border-radius:10px;padding:2px;font-size:13px;box-shadow:0 2px 8px #0002}
    [data-sv-viewer] [role=alert]{background:var(--sv-panel);border:1px solid var(--sv-line);padding:8px 12px;border-radius:9px;overflow:auto;max-height:50%;overflow-wrap:anywhere}
    [data-sv-viewer] :is([role=alert],small) button{background:var(--sv-hover);border:1px solid var(--sv-line);margin:4px 8px 0 0}
    [data-sv-viewer] small button{max-width:100%;white-space:normal}
    @container (max-width:340px){[data-sv-viewer] aside button:first-child:not(:has(svg)){white-space:normal;max-width:82px;font-size:12px}}
  `
  function icon(d) {
    return h('svg', {width: 17, height: 17, viewBox: '0 0 24 24', 'aria-hidden': true, style: {flex: 'none'}},
      h('path', {d, stroke: 'currentColor', strokeWidth: 1.7, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round'}))
  }
  function button(name, onClick, child = t(name)) {
    return h('button', {type: 'button', title: t(name), 'aria-label': t(name), 'data-sv-action':name,onClick}, child)
  }
  return function Viewer({command, onChange, onTakeover, paused,panelRef,visible,initialSourceId=0,marking=false,onExitMarking}) {
    const [source, setSource] = useState(map)
    const [view, setView] = useState(home)
    const [address, setAddress] = useState('')
    const [pending, setPending] = useState(null)
    const [error, setError] = useState('')
    const [operate, setInteractive] = useState(false)
    const interactive=operate&&!marking
    useEffect(()=>{if(marking)setInteractive(false)},[marking])
    const [scripts, setScripts] = useState(false)
    const [sourceId, setSourceId] = useState(initialSourceId)
    const [frameId,setFrameId]=useState(0)
    const [demo,setDemo]=useState(0),[side,setSide]=useState(null)
    const [box,setBox]=useState(null)
    const [natural,setNatural]=useState(null)
    const [comparison,setComparison]=useState(null),[split,setSplit]=useState(50)
    const secondPicker=useRef(null),loadingB=useRef(null)
    const divider=useRef(null),slider=useRef(null)
    const image=source.kind==='image'||source.kind==='remote'
    // Keep the plane itself exactly on the contained bitmap. Its percentages
    // are then image-relative for AI marks, zoom, drag and yellow selections.
    useEffect(()=>{
      if(!natural)return
      const {stage,width,height}=natural
      const measure=()=>{
        const bounds=stage.getBoundingClientRect()
        setBox(paintedBox({x:0,y:0,width:bounds.width,height:bounds.height},{width,height}))
      }
      measure()
      if(typeof ResizeObserver==='undefined')return
      const observer=new ResizeObserver(measure)
      observer.observe(stage)
      return ()=>observer.disconnect()
    },[natural])
    const picker = useRef(null), drag = useRef(null), last = useRef(null)
    const {x, y, scale, marks} = view
    const web = source.kind === 'web'
    const context = `${source.origin || source.label} · 缩放 ${percent(scale)} · 中心 ${percent(x)}, ${percent(y)} · 标记 ${marks.length} 处`
    useEffect(() => { onChange?.({label: source.label, context, sourceId, x, y, scale,web,comparison:!!comparison,side}) }, [source, context, sourceId, x, y, scale,comparison,side])
    useEffect(() => () => {
      if (source.kind === 'image') URL.revokeObjectURL(source.src)
    }, [source])
    function cancelB(){
      const item=loadingB.current
      if(item){loadingB.current=null;item.probe.onload=item.probe.onerror=null;URL.revokeObjectURL(item.src)}
    }
    useEffect(()=>()=>cancelB(),[visible])
    useEffect(()=>()=>{if(comparison?.src)URL.revokeObjectURL(comparison.src)},[comparison])
    function compare(next){
      take();onExitMarking?.();setDemo(0);invalidate();setSplit(50);setSide(null);setComparison(next)
      if(!image)setView(home)
    }
    function adjustDivider(e){
      if(divider.current!==e.pointerId)return
      const bounds=e.currentTarget.parentElement.getBoundingClientRect()
      if(bounds.width)setSplit(Math.round(100*clamp((e.clientX-bounds.left)/bounds.width,.5)))
    }
    function startDivider(e){
      if(e.button!==0||!e.isPrimary||divider.current!==null)return
      e.preventDefault();e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      divider.current=e.pointerId
      slider.current?.focus({preventScroll:true})
      adjustDivider(e)
    }
    const endDivider=e=>{if(divider.current===e.pointerId)divider.current=null}
    function chooseB(event){
      const file=event.target.files?.[0];event.target.value=''
      cancelB()
      if(!file||!natural||source.kind!=='image')return
      if(!accept.split(',').includes(file.type)||!file.size||file.size>32*1024*1024)return setError(t('请选择 32 MB 以内的 PNG、JPEG、WebP、GIF 或 AVIF 图片。'))
      const failed=()=>{cancelB();setError(t('图片 B 无法加载，请重新选择。'))}
      try{
        const probe=new Image(),src=URL.createObjectURL(file)
        loadingB.current={probe,src}
        probe.onerror=()=>{if(loadingB.current?.probe===probe)failed()}
        probe.onload=()=>{
          if(loadingB.current?.probe!==probe)return
          if(probe.naturalWidth!==natural.width||probe.naturalHeight!==natural.height){
            cancelB();setError(t('尺寸不一致，A 为 {0}×{1}，B 为 {2}×{3}。请选择同尺寸图片。',natural.width,natural.height,probe.naturalWidth,probe.naturalHeight));return
          }
          loadingB.current=null;probe.onload=probe.onerror=null;compare({src,file})
        }
        probe.src=src
      }catch{failed()}
    }
    function single(side){
      take()
      divider.current=null
      if(side==='B'&&comparison.file){
        try{open({kind:'image',label:'本机图片',src:URL.createObjectURL(comparison.file),side},{...view,marks:[]})}
        catch{setError(t('图片 B 无法加载，请重新选择。'))}
      }else if(image){
        setComparison(null);setSide('A');invalidate()
      }else open({...map,after:side==='B',side},{...view,marks:[]})
    }

    function open(next, initial = home) {
      divider.current=null
      cancelB();setComparison(null);setSide(next.side||null)
      drag.current = null
      setBox(null);setNatural(null)
      setDemo(0)
      setFrameId(id=>id+1)
      setScripts(false)
      setSourceId(id => id + 1)
      setSource(next)
      setView(initial)
      setAddress(next.origin ? next.src : '')
      setError('')
      setPending(null)
      setInteractive(false)
    }
    function take() {
      setPending(null)
      setError('')
      onTakeover?.()
    }
    function invalidate(){
      setSourceId(id=>id+1)
      setView(old=>({...old,marks:[]}))
    }
    function demoLevel(level){
      take();onExitMarking?.();setDemo(level);invalidate();setView(home)
    }
    useEffect(() => {
      if (paused) setPending(null)
      else setInteractive(false)
    }, [paused])
    useEffect(() => {
      if (!command?.id || command.id === last.current) return
      last.current = command.id
      if (paused || drag.current || comparison) return
      if (command.action === 'open') {
        if (command.url == null || command.url === '') return open(map)
        const target = website(command.url)
        setPending(target && {target, view: home})
        setError(target ? '' : t('请使用 HTTPS 或其他端口的本机开发网址，勿包含账号密码。'))
      } else if (pending) {
        setPending(previous => previous && {...previous, view: move(previous.view, command)})
      } else {
        setInteractive(false)
        setView(previous => move(previous, command))
      }
    }, [command?.id, paused])

    useEffect(()=>{
      if(visible&&panelRef?.current)return bindImagePaste(panelRef.current,accept,showLocal,message=>setError(t(message)))
    },[panelRef,visible])
    function showLocal(file) {
      if (!file) return
      if (!accept.split(',').includes(file.type) || !file.size || file.size > 32 * 1024 * 1024) {
        setError(t('请选择 32 MB 以内的 PNG、JPEG、WebP、GIF 或 AVIF 图片。'))
        return
      }
      take()
      try {open({kind: 'image', label: '本机图片', src: URL.createObjectURL(file),side:'A'})}
      catch {setError(t('图片无法打开，请重新复制或选择本机图片。'))}
    }
    function choose(event) {
      const file = event.target.files?.[0]
      event.target.value = ''
      showLocal(file)
    }
    function submit(event) {
      event.preventDefault()
      take()
      const target = website(address.trim())
      if (target) open(target)
      else setError(t('请使用 HTTPS 或其他端口的本机开发网址，勿包含账号密码。'))
    }
    function start(event) {
      if (event.button !== 0 || interactive || drag.current) return
      const rect = box||event.currentTarget.parentElement.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = {id: event.pointerId, rect, scale, x, y, left: event.clientX, top: event.clientY}
      take()
    }
    function pan(event) {
      const from = drag.current
      if (from && from.id === event.pointerId) setView(previous => move(previous, {action: 'pan',
        x: from.x - (event.clientX - from.left) / from.rect.width / from.scale,
        y: from.y - (event.clientY - from.top) / from.rect.height / from.scale}))
    }
    function adjust(cmd) {
      take()
      setView(previous => move(previous, cmd))
    }
    function loaded(event) {
      // Tighten the sandbox for subsequent navigations. The loaded document
      // keeps its original permissions until it is replaced.
      const frame = event.currentTarget
      invalidate()
      if (!scripts) return
      if (frame.getAttribute('sandbox') === 'allow-scripts') frame.setAttribute('sandbox', '')
      else setScripts(false)
    }
    const surface = web ? h('iframe', {key: `${frameId}-${scripts}`, title: source.label, sandbox: scripts ? 'allow-scripts' : '', referrerPolicy: 'no-referrer', src: source.src, onLoad: loaded,
      tabIndex: interactive ? 0 : -1, style: {pointerEvents: interactive ? 'auto' : 'none', background: 'white'}})
      : source.kind !== 'map' ? h('img', {key:frameId,src: source.src, alt: source.label, draggable: false, referrerPolicy: 'no-referrer',
        onLoad:e=>{
          const img=e.currentTarget
          if(img.isConnected===false||img.currentSrc&&img.currentSrc!==source.src)return
          setNatural({stage:img.parentElement.parentElement,width:img.naturalWidth,height:img.naturalHeight})
        },
        'data-sv-external': source.kind === 'remote' ? '' : undefined,
        onError: () => setError(t('图片无法加载，请重新选择。'))}) : source.after&&!comparison?afterMap:localMap
    const planeStyle={...(image&&box?{left:box.x,top:box.y,width:box.width,height:box.height,right:'auto',bottom:'auto'}:{}),
      transform:`translate(${percent(.5-x*scale)}, ${percent(.5-y*scale)}) scale(${scale})`,cursor:interactive?'auto':'grab',touchAction:interactive?'auto':'none'}
    return h('section', {'data-sv-viewer': '', 'data-sv-comparison':comparison?'':undefined,'aria-label': t('共享视窗内容')},
      h('style', null, css),
      comparison?h('div',{className:'sv-compare-actions'},button('回到单图 A',()=>single('A')),button('回到单图 B',()=>single('B'))):h('form', {onSubmit: submit},
        button('离线地图', () => { take(); open(map) }, icon('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15')),
        source.kind==='map'&&button(demo?'退出示例':'图层示例',()=>demoLevel(demo?0:1)),
        h('label', null, icon('M9 15l6-6 M8 11l-2 2a4 4 0 005 6l3-3 M16 13l3-3a4 4 0 00-6-6l-3 3'),
          h('input', {style: {flex: 1}, type: 'text', inputMode: 'url', autoComplete: 'off', spellCheck: false,
            'aria-label': t('输入网址'), placeholder: `${side?side+' · ':''}${source.origin?source.label:t(source.label)} · ${t('输入网址')}`, value: address, maxLength: 4096,
            onChange: e => { take(); setAddress(e.target.value) }}),
          h('button', {type: 'submit', 'aria-label': t('打开网址'), title: t('打开网址')}, icon('M4 12h16 M14 6l6 6-6 6'))),
        h('input', {hidden: true, ref: picker, type: 'file', accept, onChange: choose}),
        h('input',{hidden:true,ref:secondPicker,type:'file',accept,'aria-label':t('选择同尺寸图片 B'),onChange:chooseB}),
        source.kind==='map'&&button('对比示例',()=>compare({map:true}),'A/B'),
        source.kind==='image'&&button('选择同尺寸图片 B',()=>natural?secondPicker.current?.click():setError(t('画面尚未加载，请稍后重试')),'A/B'),
        button('打开本机图片', () => picker.current?.click(), icon('M3 4h18v16H3z M3 16l6-6 6 6 3-3 3 3 M15 8h1'))),
      pending && h('div', {role: 'alert'}, h('strong', null, t('AI 建议访问 '),pending.target.label),
        h('div', {dir: 'ltr'}, pending.target.src), t('打开后会连接此地址。'), h('br'),
        button('确认打开', () => open(pending.target, pending.view)), button('取消', take)),
      error && h('div', {role: 'alert'}, error, button('关闭提示', () => setError(''))),
      h('div', {'data-sv-stage': '',tabIndex:0,'aria-label':t('共享画面，拖入图片或按 Ctrl+V 或 ⌘V 粘贴图片')},
        h('div', {'data-sv-plane': '', style:planeStyle,
          onPointerDown: start, onPointerMove: pan, onLostPointerCapture: () => { drag.current = null }}, surface,
          !!demo&&h('div',{'data-sv-demo':'',onPointerDown:e=>e.stopPropagation()},
            h('div',{className:'sv-demo-page'},h('b',null,t('页面')),button('确认',()=>demoLevel(2)),button(demo>1?'关闭弹窗':'打开弹窗',()=>demoLevel(demo>1?1:2))),
            demo>1&&h('div',{role:'dialog','aria-label':t('示例弹窗')},
              h('div',null,h('b',null,t('弹窗')),button('确认',()=>demoLevel(1)),button(demo>2?'收起菜单':'更多操作',()=>demoLevel(demo>2?2:3))),
              demo>2&&h('div',{role:'menu','aria-label':t('示例菜单')},h('b',null,t('菜单')),button('确认',()=>demoLevel(2))))),
          ...marks.map((m, i) => h('div', {key: i, 'data-sv-mark': '', style: {visibility:image&&!box?'hidden':'visible',left: percent(m.x), top: percent(m.y), width: percent(m.w), height: percent(m.height), borderWidth: 2 / scale}},
            h('span', {style: {transform: `scale(${1 / scale})`}}, m.text || String(i + 1).padStart(2, '0'))))),
        comparison&&h('div',{className:'sv-side-b',style:{clipPath:`inset(0 0 0 ${split}%)`}},
          h('div',{className:'sv-twin',style:planeStyle},comparison.map?afterMap:h('img',{src:comparison.src,alt:'B',draggable:false}))),
        comparison&&h('div',{className:'sv-split',style:{left:`${split}%`},'aria-hidden':true,
          onPointerDown:startDivider,onPointerMove:adjustDivider,onPointerUp:endDivider,onPointerCancel:endDivider,onLostPointerCapture:endDivider}),
        comparison&&h('div',{className:'sv-ab'},h('b',null,'A · ',t('改前')),h('b',null,'B · ',t('改后'))),
        h('aside', {'aria-label': t('视图工具')},
          web && button(interactive ? '拖动画面' : marking ? '退出标注并操作网页' : '操作网页', () => {
            take();invalidate()
            if(marking)onExitMarking?.()
            setInteractive(!interactive)
          }),
          button('缩小', () => adjust({action: 'zoom', scale: scale / 1.5}), icon('M5 12h14')),
          button('复位并清除 AI 标记', () => adjust({action: 'reset'}), percent(scale)),
          button('放大', () => adjust({action: 'zoom', scale: scale * 1.5}), icon('M5 12h14 M12 5v14')))),
      comparison&&h('label',{className:'sv-slider'},'A',h('input',{ref:slider,type:'range',min:0,max:100,step:1,value:split,'aria-label':t('分割位置'),'aria-valuetext':`A ${split}% · B ${100-split}%`,onChange:e=>setSplit(Number(e.target.value))}),'B'),
      comparison&&h('small',null,t('对比中，请回到单图再标注')),
      web && h('small', null,
        (interactive || scripts) && button(scripts ? '禁用脚本并重载' : '允许本次加载运行脚本（含重定向）', () => { take();invalidate(); setScripts(!scripts) }),
        t(scripts ? '本次加载允许脚本，含重定向。' : '受限预览 · 脚本已禁用。'),
        t('网页会变化。请截图打码后点「粘贴图」按 Ctrl/⌘ V 标注。')))
  }
}
