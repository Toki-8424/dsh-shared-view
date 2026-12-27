export function panelShortcut(e,room,visible){
  if(!visible||e.defaultPrevented||e.repeat||e.isComposing||e.nativeEvent?.isComposing||e.keyCode===229||e.altKey||!(e.ctrlKey||e.metaKey))return
  const target=e.target, key=e.key?.toLowerCase()
  if(target.closest('dialog[open]'))return
  let action
  if(target.matches('textarea[data-sv-message]')&&key==='enter'&&!e.shiftKey)action=room.send
  else if(!target.closest('input,textarea,select,iframe,[contenteditable],[role="textbox"]')&&room.get().marking&&key==='z')action=e.shiftKey?room.redo:room.undo
  if(action){e.preventDefault();e.stopPropagation();action()}
}

export function attachmentPreview(h,ref,image,t=s=>s){
  return h('div',{className:'sv-preview'},
    h('button',{type:'button',className:'sv-shot','aria-label':t('展开核对附图'),'aria-haspopup':'dialog',title:t('展开核对附图'),onClick:()=>ref.current?.showModal()},
      h('img',{src:image,alt:t('将发送的选区预览')})),
    h('dialog',{ref,className:'sv-lightbox','aria-label':t('核对将发送的附图')},
      h('div',{className:'sv-line'},h('strong',{className:'sv-fill'},t('将发送的附图')),
        h('button',{type:'button',onClick:()=>ref.current?.close()},t('关闭预览'))),
      h('div',{className:'sv-original',tabIndex:0,'aria-label':t('原尺寸附图，可滚动查看')},h('img',{src:image,alt:t('将发送的完整选区')}))))
}

export function sourceWarning({rows,question,view,reference}){
  if(reference)return ''
  const website=rows.some(r=>r.source==='共享视窗'&&r.label!=='本机图片'&&r.label!=='离线示意地图')
  return website||(question&&/^https?:/.test(view.context))?' · 即使无图也可能发送域名和端口':''
}

export function badgePosition(r,bounds,placed=[],regions=[]){
  if(bounds&&(r.x>=bounds.right||r.y>=bounds.bottom||
    (r.w?r.x+r.w<=bounds.left:r.x<bounds.left)||(r.h?r.y+r.h<=bounds.top:r.y<bounds.top)))return null
  const original={x:r.x+12,y:Math.max(14,r.y)}
  if(!bounds)return original
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
  const {left,right,top,bottom}=bounds
  const y=clamp(r.y+r.h/2,top+13,bottom-13)
  const x=clamp(r.x+r.w/2,left+13,right-13)
  const west={x:r.x-15,y},east={x:r.x+r.w+15,y}
  const north={x,y:r.y-15},south={x,y:r.y+r.h+15}
  const preferred=r.w>=70&&r.h>=36?original:r.x-28>=left?west:r.x+r.w+28<=right?east:
    {x,y:clamp(r.y-28>=top?north.y:south.y,top+13,bottom-13)}
  const candidates=[preferred,north,south,west,east].filter(p=>p.x>=left+13&&p.x<=right-13&&p.y>=top+13&&p.y<=bottom-13)
  const free=p=>placed.every(b=>Math.hypot(b.x-p.x,b.y-p.y)>=26)
  // Check even later selections before drawing the first number. A containing
  // parent is allowed to surround its child's badge.
  const clear=p=>regions.every(b=>b===r||
    (b.x<=r.x&&b.y<=r.y&&b.x+b.w>=r.x+r.w&&b.y+b.h>=r.y+r.h)||
    Math.hypot(p.x-clamp(p.x,b.x,b.x+b.w),p.y-clamp(p.y,b.y,b.y+b.h))>=13)
  return candidates.find(p=>free(p)&&clear(p))||candidates.find(free)||candidates[0]||{x,y}
}

export function replyParts(batch,split){
  const replies=batch.rows.map(()=>[]),other=[]
  for(const text of split(batch.text)){
    const number=Number(text.match(/^\s*(?:\*\*)?【(\d+)】/)?.[1])
    if(number>=1&&number<=replies.length)replies[number-1].push(text)
    else other.push(text)
  }
  return {replies,other}
}

export function client(React,ctx,css,createRoom,region,splitReply,createViewer,captureRegion,createDialog,createVoice) {
  const {createElement:h,useEffect,useRef,useState,useLayoutEffect,useSyncExternalStore}=React
  const slots=ctx.slots,side=ctx.sidebarRight,kind='eva-shared-view',id='dsh-shared-view'
  const rooms=new Map(),loaded=Date.now()
  const locale='evaSharedViewV2'
  ctx.effect(()=>ctx.locale.register(locale,{
    zh:{lang:'zh',title:'共享视窗',description:'和 Eva 一起查看、标注和操作',mark:'标注',active:'标注中'},
    en:{lang:'en',title:'Shared view',description:'Explore and annotate with Eva',mark:'Annotate',active:'Annotating'}
  }))
  const loc=ctx.locale.bind(locale),t=createEnglish(()=>loc('lang')==='en'),Viewer=createViewer(React,t)
  function getRoom(sessionId){
    if(!rooms.has(sessionId))rooms.set(sessionId,createRoom(callbacks=>createDialog(ctx,sessionId,callbacks),captureRegion,()=>createVoice(ctx),sessionId))
    return rooms.get(sessionId)
  }
  function useRoom(sid){const room=getRoom(sid);return [room,useSyncExternalStore(room.subscribe,room.get)]}
  function show(sid,guide){
    if(side.mounted.getSnapshot()!==sid)return false
    const existing=side.openTabs.getSnapshot().find(t=>t.sessionId===sid&&t.kind===kind)
    if(existing){
      if(!side.isExpanded())side.toggleExpanded()
      side.focus(existing.tabId)
      if(guide)guide.actions.close()
    }else if(guide){guide.actions.openTab(kind,{replaceTab:true})}
    else side.openTab(kind)
    return true
  }
  function Eye({size=19}){return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,style:{color:'var(--dsw-alias-accent-primary,#bddb39)',flexShrink:0}},h('path',{d:'M2 7V2h5m10 0h5v5m0 10v5h-5M7 22H2v-5M2 12Q12 0 22 12Q12 24 2 12Z'}),h('circle',{cx:12,cy:12,r:2.8}))}
  const button=(name,doIt,glyph=t(name),more={})=>h('button',{type:'button',title:t(name),'aria-label':t(name),onClick:doIt,...more},glyph)
  const paths={
    操作画面:'M4 3l16 10-7 1-3 7z',框选:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',箭头:'M5 19L19 5M8 5h11v11',
    画笔:'M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4M4 16l4 4',撤销:'M9 4L3 10l6 6M4 10h10a6 6 0 0 1 6 6v3',重做:'M15 4l6 6-6 6m5-6H10a6 6 0 0 0-6 6v3',
    删除:'M6 6l12 12M6 18L18 6',高度:'M4 3h16M4 21h16M12 6v12M8 10l4-4 4 4M8 14l4 4 4-4',
    语音:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v3M9 21h6',停止:'M6 6h12v12H6z',发送:'M12 20V4m-7 7 7-7 7 7',
    粘贴:'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h4',接管:'M8 5v14m8-14v14',恢复:'M6 4l13 8-13 8z'
  }
  const icon=name=>h('svg',{key:name,width:17,height:17,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]}))
  const no=n=>String(n+1).padStart(2,'0')
  function Guide({useTabInfo,sessionId}){
    const {tab}=useTabInfo()
    return button(loc('title'),()=>show(sessionId,tab),[h(Eye,{key:0,size:24}),h('span',{key:1},h('b',null,loc('title')),h('small',null,loc('description')))],{className:'sv-card'})
  }
  function Header({sessionId,useProjection}){
    const [room,s]=useRoom(sessionId),incoming=useProjection('sharedViewV1')
    useEffect(()=>{
      if(side.mounted.getSnapshot()!==sessionId)return
      let reveal=false
      for(const cmd of incoming?.commands||[])if(cmd.at>=loaded&&room.command(cmd))reveal=true
      if(reveal)show(sessionId)
    },[room,incoming,sessionId])
    return button(loc(s.marking?'active':'mark'),()=>{
      if(s.marking)return room.patch({marking:false})
      if(s.view.comparison){show(sessionId);return room.patch({status:t('对比中，请回到单图再标注')})}
      if(show(sessionId))room.patch({marking:true})
    },[icon('画笔'),loc(s.marking?'active':'mark')],{className:'sv-trigger','data-sv-ui':'','aria-pressed':s.marking,ref:node=>{room.trigger=node}})
  }
  function Panel({useTabInfo,sessionId}){
    const {tab}=useTabInfo(),[room,s]=useRoom(sessionId),root=useRef(),editor=useRef(),list=useRef(),follow=useRef()
    const locked=!!(s.sending||s.uncertain),selection=s.rows.find(r=>r.id===s.selected),hold=locked||s.recording
    const [pasteHint,setPasteHint]=useState(false)
    const [height,setHeight]=useState(0)
    const [openOnly,setOpenOnly]=useState(false)
    const all=s.history.flatMap(batch=>batch.rows),done=all.filter(r=>r.stage==='已完成').length
    const preview=useRef(null)
    useEffect(()=>{setPasteHint(false)},[s.view.sourceId,tab.visible])
    useLayoutEffect(()=>{
      if(!tab.visible)return
      room.panel=root.current
      room.patch({visible:true})
      return ()=>{room.panel=null;room.stop();room.patch({marking:false,visible:false})}
    },[tab.visible,room])
    useLayoutEffect(()=>{
      if(!selection||!tab.visible||!editor.current)return
      const node=editor.current
      node.focus({preventScroll:true})
      const reveal=()=>{if(node.ownerDocument.activeElement===node)node.scrollIntoView({block:'nearest',inline:'nearest'})}
      reveal()
      const observer=new ResizeObserver(reveal)
      observer.observe(list.current);observer.observe(node.closest('article'))
      return ()=>observer.disconnect()
    },[s.selected,tab.visible])
    useLayoutEffect(()=>{if(s.sending)setOpenOnly(false)},[s.sending,s.history.length])
    useEffect(()=>{if(!s.rows.length&&list.current)list.current.scrollTop=list.current.scrollHeight},[s.history.length,s.history.at(-1)?.text,s.rows.length])
    useEffect(()=>{
      const cancel=()=>room.stop()
      window.addEventListener('blur',cancel);return ()=>window.removeEventListener('blur',cancel)
    },[room])
    const mic=(target,ref)=>button(s.recording?'停止语音':'语音输入',()=>{ref.current?.focus();room.dictate(target)},[icon(s.recording?'停止':'语音'),t(s.recording?'停止':'语音')],{disabled:locked,title:t('录音交由 DSH 主机识别')})
    const tool=name=>button(name,()=>room.patch({tool:name,marking:true}),icon(name),{'aria-pressed':s.marking&&s.tool===name,key:name,disabled:locked||s.view.comparison})
    const attached=s.rows.filter(r=>r.image).length
    const warning=sourceWarning(s)
    const oldCount=s.rows.filter(r=>historical(r,s.view)).length
    const missing=s.rows.filter(r=>!r.loading&&!r.image).length
    function metadata(r){
      if(r.loading)return null
      const choices=parentsFor(s.rows,r)
      const pick=(label,key,options)=>h('select',{'aria-label':t(label),title:t(label),value:r[key],disabled:locked,onChange:e=>room.update(r.id,{[key]:e.target.value})},...options.map(x=>h('option',{key:x,value:x},t(x))))
      return h('div',{className:'sv-meta'},
        pick('所在层级','layer',['手选层级','页面','弹窗','菜单','弹窗内菜单','子菜单','提示层']),
        pick('控件类型','control',['区域','按钮','链接','菜单项','输入框','图片','文字','图标','开关']),
        h('input',{'aria-label':t('控件名称'),placeholder:t('控件名（可选）'),maxLength:80,value:r.name,disabled:locked,onChange:e=>room.update(r.id,{name:e.target.value})}),
        (choices.length>0||!!r.parentId)&&h('select',{'aria-label':t('父标注'),value:r.parentId||'',disabled:locked,onChange:e=>room.update(r.id,{parentId:Number(e.target.value)||null})},
          h('option',{value:''},t('无父标注')),...s.rows.filter(p=>choices.includes(p)||p.id===r.parentId).map(p=>h('option',{key:p.id,value:p.id},t('父框 {0}',no(s.rows.indexOf(p))),' · ',p.name||t(p.layer)))),
        h('small',null,r.layer==='手选层级'?t('未识别内部层级，请手选层级和控件类型。'):rowPath(s.rows,r),r.pixels&&` · ${t('原图')} ${Math.round(r.pixels.x)}, ${Math.round(r.pixels.y)} · ${Math.round(r.pixels.w)}×${Math.round(r.pixels.h)} px`),
        h('small',null,t('父框须在同一画面先画好，并完整包含本条。')))
    }
    function thread(batch){
      if(openOnly&&batch.rows.length&&!batch.rows.some(r=>r.stage!=='已完成'))return null
      const {replies,other}=replyParts(batch,splitReply)
      const answer=(txt,i)=>h('p',{key:i},h('b',null,'Eva · '),txt)
      return h('div',{key:batch.id,className:'sv-thread'},h('small',null,t('第 {0} 批',batch.batch),batch.reference&&t(' · 追问第 {0} 批【{1}】',batch.reference.batch,batch.reference.number)),
        ...batch.rows.map((r,i)=>openOnly&&r.stage==='已完成'?null:h('div',{key:i},
          h('div',{className:'sv-line'},h('em',null,no(i)),h('b',{className:'sv-fill'},r.side&&`${r.side} · `,r.path),
            button(t('追问第 {0} 批第 {1} 条',batch.batch,no(i)),()=>{setOpenOnly(false);room.patch({reference:{batch:batch.batch,number:no(i),path:r.path}});follow.current?.focus()},t('追问'),{disabled:!!(hold||s.busy||s.rows.length)})),
          h('small',null,r.historical&&t('历史位置 · '),r.label,' · ',r.note||t('查看位置')),...replies[i].map(answer),
          h('label',{className:'sv-assess'},t('人工验收'),h('select',{'aria-label':`${t('人工验收')} ${batch.batch} · ${no(i)}`,'data-done':r.stage==='已完成',value:r.stage,onChange:e=>room.assess(batch.id,i,e.target.value)},...room.stages.map(stage=>h('option',{key:stage,value:stage},t(stage))))))),
        batch.question&&h('p',null,batch.question),...other.map(answer),!batch.done&&h('small',null,t(s.uncertain?' 待核实':' 等待侧边回复…')))
    }
    return h('section',{className:'sv-room','data-sv-ui':'',ref:root,tabIndex:0,'aria-label':loc('title'),onKeyDown:e=>panelShortcut(e,room,tab.visible),
      onPointerDownCapture:e=>{
        if(e.button!==0||!tab.visible||e.target.closest('button,a,input,textarea,select,iframe,label,dialog,[contenteditable],[role="textbox"]'))return
        const surface=e.target.closest('[data-sv-stage]')||root.current
        surface?.focus({preventScroll:true})
      }},
      h('div',{className:'sv-line sv-head'},h(Eye,{}),h('strong',{className:'sv-heading'},loc('title')),h('small',{className:'sv-mode'},t(s.paused?'已接管':'共享中')),h('span',{className:'sv-fill'}),
        button('点这里后按 Ctrl+V 或 ⌘V 粘贴图片',()=>{root.current.focus({preventScroll:true});setPasteHint(true)},[icon('粘贴'),t('粘贴图')],{className:'sv-paste'}),
        button(t('调整画面高度 · ')+t(['标准','放大','紧凑'][height]),()=>setHeight((height+1)%3),icon('高度')),
        button(s.paused?'恢复共享':'暂停并接管',()=>s.paused?room.resume():room.takeover(),[icon(s.paused?'恢复':'接管'),s.paused?(s.waiting?t('恢复 ({0})',s.waiting):t('恢复')):t('接管')],{disabled:s.view.comparison})),
      h('div',{className:'sv-stage',style:{height:['42%','60%','29%'][height]}},h(Viewer,{initialSourceId:(s.view.sourceId??-1)+1,marking:s.marking,onExitMarking:()=>room.patch({marking:false}),paused:s.paused,command:s.command,onTakeover:room.takeover,onChange:room.setView,panelRef:root,visible:tab.visible})),
      h('div',{className:'sv-line sv-tools'},h('b',null,t(s.marking?s.tool:'草稿')),h('em',null,s.rows.length),h('span',{className:'sv-fill'}),
        button('操作画面',()=>room.patch({marking:false}),icon('操作画面'),{'aria-pressed':!s.marking}),tool('框选'),tool('箭头'),tool('画笔'),
        button('撤销最后一条',()=>room.undo(),icon('撤销'),{disabled:hold||!s.rows.length||s.rows.at(-1).loading,title:t('撤销标注 · Ctrl/⌘ Z')}),
        button('重做标注',()=>room.redo(),icon('重做'),{disabled:hold||!s.redo.length,title:t('重做标注 · Ctrl/⌘ Shift Z')})),
      all.length>0&&h('div',{className:'sv-progress'},h('b',null,t('已完成 {0}/{1}',done,all.length)),
        h('label',null,h('input',{type:'checkbox',checked:openOnly,onChange:e=>setOpenOnly(e.target.checked)}),t('只看未完成')),
        h('small',null,t('仅本页内存，刷新清空。'))),
      h('div',{className:'sv-list',ref:list},
        ...s.history.map(thread),
        s.view.comparison&&h('div',{className:'sv-help'},h('b',null,t('A/B · 联动缩放')),h('div',null,t('拖动白色手柄或下方滑条对比，方向键微调。拖动画面或用加减按钮联动缩放。'))),
        !s.view.comparison&&!s.rows.length&&!s.history.length&&h('div',{className:'sv-help'},t(s.marking?'单击定位或拖动标注。按 Esc 退出，草稿保留。':'拖入图片或点画面后按 Ctrl/⌘ V。选框、箭头或画笔开始标注。'),
          h('div',null,'A/B · ',t('请先打开本机图片 A，再选择同尺寸 B。')),
          h('div',null,t('系统窗口或原生弹窗无法框选？请截图打码后粘贴，再指定层级。')),
          ctx.sidebarRightTabs.guide().some(entry=>entry.providerId?.startsWith('dsh-better-sidebar:'))&&h('div',{className:'sv-guide-tip'},t('入口在「更多」里？在开始页打开「更多 → 调整顺序」，将最大行数调至 7。'))),
        ...s.rows.map((r,i)=>h('article',{key:r.id,'data-active':s.selected===r.id},
          h('div',{className:'sv-line'},h('em',null,no(i)),r.side&&h('b',{className:'sv-side-tag'},r.side),historical(r,s.view)&&h('strong',null,t('历史位置')),h('b',{className:'sv-label'},r.label),
            s.selected!==r.id&&h('span',{className:'sv-fill sv-clip',title:rowPath(s.rows,r)},rowPath(s.rows,r),r.note&&` · ${r.note}`),
            s.selected===r.id?h('small',{className:'sv-fill'},t('编辑中')):button(t('编辑 {0}',no(i)),()=>room.select(r.id),icon('画笔'),{disabled:hold}),
            button(t('删除 {0}',no(i)),()=>room.remove(r.id),icon('删除'),{disabled:hold})),
          s.selected===r.id&&h(React.Fragment,null,
            metadata(r),
            h('textarea',{ref:editor,'data-sv-message':'',value:r.note,rows:2,placeholder:t('说说这里想怎么改…'),disabled:locked,'aria-label':t('标注说明'),onChange:e=>room.update(r.id,{note:e.target.value})}),
            h('div',{className:'sv-line'},r.image&&tab.visible&&attachmentPreview(h,preview,r.image,t),
              h('small',{className:'sv-fill'},r.loading?t('正在准备画面…'):r.context),r.image&&button('移除附图',()=>room.update(r.id,{image:null,context:'已移除附图，仍发送位置、说明和来源标签'}),t('移除图'),{disabled:locked,title:t('只移除图片，来源标签可能含域名和端口')})),
            h('div',{className:'sv-line'},mic(r.id,editor),h('span',{className:'sv-fill'}),button('保存并继续标注',()=>{room.select(null);room.patch({marking:true})},undefined,{className:'sv-save',disabled:hold||s.view.comparison}))))),
        (!selection||!!s.question)&&h('div',{className:'sv-line'},selection&&h('small',null,t('随附追问')),h('textarea',{ref:follow,'data-sv-message':'',rows:2,placeholder:t('在共享视窗追问…'),value:s.question,'aria-label':t('侧边追问'),disabled:locked,onChange:e=>room.patch({question:e.target.value,review:s.review&&!!e.target.value})}),!selection&&mic(null,follow))),
      s.reference&&h('div',{className:'sv-line'},h('small',{className:'sv-fill'},t('追问第 {0} 批【{1}】',s.reference.batch,s.reference.number),s.reference.path,t(' · 不附当前视图')),button('取消关联',()=>room.patch({reference:null}),undefined,{disabled:locked})),
      h('details',{className:'sv-local'},h('summary',null,t('本机草稿与快捷键')),
        h('small',null,t('手动保存仅将本会话说明和追问明文存到本机，覆盖旧副本。图片、位置不保存。发送后副本仍在，请及时清除。恢复到空白追问后请核对。')),
        h('div',{className:'sv-line'},button('保存文字',()=>room.localDraft('save'),undefined,{disabled:hold}),button('恢复文字',()=>{room.localDraft('restore');follow.current?.focus()},undefined,{disabled:hold}),button('清除副本',()=>room.localDraft('clear'),undefined,{disabled:hold})),
        h('small',null,t('标注模式下聚焦面板，Ctrl/⌘ Z 撤销，配合 Shift 重做。说明或追问框按 Ctrl/⌘ Enter 发送。接管只暂停 AI 展示。'))),
      s.review&&h('label',{className:'sv-review'},h('input',{type:'checkbox',checked:s.review==='checked',onChange:e=>room.patch({review:e.target.checked?'checked':true}),disabled:locked}),t('我已核对恢复的文字，允许发送')),
      pasteHint&&h('small',{role:'status'},t('按 Ctrl+V 或 ⌘V 粘贴图片')),
      s.status&&h('small',{role:'status',className:'sv-status'},s.status),
      h('div',{className:'sv-line sv-foot'},h('small',{className:'sv-fill'},t('侧聊继承主会话上下文'),attached>0&&h('strong',null,t(' · 附图 {0} 张，原图文字未打码',attached)),missing>0&&t(' · {0} 条无图',missing),!!s.rows.length&&!!s.question&&t(' · 含追问'),
        oldCount>0&&h('strong',null,t(' · {0} 条历史位置，按原画面发送',oldCount)),warning&&h('strong',null,t(warning))),
        button('统一发送',()=>{setOpenOnly(false);room.send()},[icon('发送'),s.sending?t('提交中…'):s.busy?t('等待回执…'):s.rows.length?t('统一发送 ({0})',s.rows.length):t('发送追问')],
          {className:'sv-send',title:t('发送到侧聊 · Ctrl/⌘ Enter'),disabled:!!(locked||s.view.comparison||s.review===true||s.busy||s.recording||s.rows.some(r=>r.loading)||(!s.rows.length&&!s.question.trim()))})))
  }
  function Overlay(){
    const sid=useSyncExternalStore(fn=>side.mounted.subscribe(fn),()=>side.mounted.getSnapshot())
    return h(React.Fragment,null,h('style',null,css),sid&&h(SessionOverlay,{key:sid,sid}))
  }
  function SessionOverlay({sid}){
    const [room,s]=useRoom(sid)
    useEffect(()=>{
      const stale=e=>{
        if(e?.target instanceof Element&&room.panel?.contains(e.target))return
        room.invalidatePositions()
      }
      window.addEventListener('resize',stale);window.addEventListener('scroll',stale,true)
      return ()=>{window.removeEventListener('resize',stale);window.removeEventListener('scroll',stale,true);stale();room.stop();room.patch({marking:false})}
    },[room])
    const drawing=s.marking&&s.visible&&!s.view.comparison&&!s.sending&&!s.uncertain
    const watchPage=s.visible&&s.rows.some(r=>r.anchor&&!r.stale)
    useLayoutEffect(()=>{
      if(!watchPage)return
      const check=()=>{if(!room.panel?.querySelector('dialog[open]'))room.checkAnchors()}
      let frame=null
      const observer=new MutationObserver(()=>{
        if(frame===null)frame=requestAnimationFrame(()=>{frame=null;check()})
      })
      check()
      observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','hidden','aria-hidden','class','style']})
      return ()=>{observer.disconnect();if(frame!==null)cancelAnimationFrame(frame)}
    },[room,watchPage])
    return drawing?h(Drawing,{room,s}):null
  }
  function Drawing({room,s}){
    const [areas,setAreas]=useState(null),[drag,setDrag]=useState(null),path=useRef(null)
    useLayoutEffect(()=>{
      const panel=room.panel,stage=panel?.querySelector('[data-sv-stage]')
      const controls=stage?.querySelector('aside')
      const measure=()=>setAreas({panel:panel?.getBoundingClientRect(),stage:stage?.getBoundingClientRect(),controls:controls?.getBoundingClientRect(),plane:panel?.querySelector('[data-sv-plane]')?.getBoundingClientRect(),trigger:room.trigger?.getBoundingClientRect()})
      const obs=new ResizeObserver(measure)
      for(const node of [panel,stage,controls,room.trigger])if(node)obs.observe(node)
      const key=e=>{if(e.key==='Escape'&&!e.isComposing&&e.keyCode!==229&&!panel?.querySelector('dialog[open]')){e.preventDefault();room.stop();room.patch({marking:false})}}
      measure();window.addEventListener('resize',measure);window.addEventListener('keydown',key,true)
      window.addEventListener('scroll',measure,true)
      return ()=>{obs.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('keydown',key,true);window.removeEventListener('scroll',measure,true)}
    },[room,s.selected,s.view])
    useLayoutEffect(()=>{path.current=null;setDrag(null)},[s.view.sourceId])
    if(!areas?.panel)return null
    const point=e=>({x:Math.round(e.clientX),y:Math.round(e.clientY)})
    const down=e=>{
      if(e.button!==0||!e.isPrimary)return
      e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId)
      path.current=[point(e)];setDrag(path.current.slice())
    }
    const move=e=>{
      if(!path.current||!e.isPrimary)return
      if(s.tool!=='画笔')path.current.length=1
      if(path.current.length<500)path.current.push(point(e));setDrag(path.current.slice())
    }
    const box=ps=>{
      const xs=ps.map(p=>p.x),ys=ps.map(p=>p.y)
      return region({x:Math.min(...xs),y:Math.min(...ys)},{x:Math.max(...xs),y:Math.max(...ys)})
    }
    const up=e=>{
      if(!path.current||!e.isPrimary)return
      move(e);const ps=path.current;path.current=null;setDrag(null)
      const rect=box(ps),p=ps[0],stage=areas.stage
      const inside=stage&&p.x>=stage.left&&p.y>=stage.top&&p.x<=stage.right&&p.y<=stage.bottom
      const plane=inside&&room.panel?.querySelector('[data-sv-plane]')
      const img=plane&&plane.querySelector(':scope > img')
      const size=img?{width:img.naturalWidth,height:img.naturalHeight}:undefined
      const loc=inside?imageLocation(rect,plane?.getBoundingClientRect(),stage,size):null
      if(inside&&!loc)return room.patch({status:'请在画面可见范围内重新标注，避开图片留白和边缘'})
      room.add(rect,{width:innerWidth,height:innerHeight},inside?'共享视窗':'DSH 页面',s.tool!=='框选'&&rect.w?ps:undefined,loc?.ratio,loc?.pixels)
    }
    const hole=r=>r?`M${r.left} ${r.top}h${r.width}v${r.height}h${-r.width}Z`:''
    const placed=[]
    const projectedRows=s.rows.map(row=>projectRow(row,areas.plane,s.view.sourceId))
    const regions=projectedRows.filter(Boolean).map(row=>row.rect)
    const shape=({rect:r,tool,points,ratio},i)=>{
      const x=r.x,y=r.y
      const badge=badgePosition(r,ratio?areas.stage:{left:0,top:0,right:innerWidth,bottom:innerHeight},placed,regions)
      if(!badge)return null
      placed.push(badge)
      return h('g',{key:i,style:{pointerEvents:'none'}},points?h('polyline',{points:points.map(p=>`${p.x},${p.y}`).join(' '),fill:'none',stroke:'currentColor',strokeWidth:2.5,markerEnd:tool==='箭头'?'url(#sv-arr)':undefined}):
        r.w?h('rect',{x,y,width:r.w,height:r.h,rx:8,stroke:'currentColor',strokeWidth:2,fill:'currentColor',fillOpacity:.06}):h('circle',{cx:x,cy:y,r:6,fill:'currentColor'}),
        h('circle',{cx:badge.x,cy:badge.y,r:12,fill:'currentColor'}),h('text',{x:badge.x,y:badge.y+4,textAnchor:'middle',fill:'#161616',fontSize:11,fontWeight:700},no(i)))
    }
    return h('svg',{className:'sv-cover','data-sv-ui':'','aria-hidden':true},
      h('defs',null,h('marker',{id:'sv-arr',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:6,markerHeight:6,orient:'auto'},h('path',{d:'M0 0L10 5L0 10Z',fill:'currentColor'}))),
      h('path',{d:`M0 0H${innerWidth}V${innerHeight}H0Z${hole(areas.panel)}${hole(areas.stage)}${hole(areas.controls)}${hole(areas.trigger)}`,fillRule:'evenodd',fill:'transparent',style:{pointerEvents:'fill',cursor:'crosshair',touchAction:'none'},onPointerDown:down,onPointerMove:move,onPointerUp:up,onPointerCancel:()=>{path.current=null;setDrag(null)}}),
      areas.stage&&h('clipPath',{id:'sv-clip-stage'},h('rect',{x:areas.stage.x,y:areas.stage.y,width:areas.stage.width,height:areas.stage.height})),
      ...projectedRows.map((projected,i)=>{
        return projected&&(projected.ratio?h('g',{key:i,clipPath:'url(#sv-clip-stage)'},shape(projected,i)):shape(projected,i))
      }),drag&&shape({rect:box(drag),points:s.tool==='框选'?null:drag,tool:s.tool,ratio:areas.stage&&drag[0].x>=areas.stage.left&&drag[0].x<=areas.stage.right&&drag[0].y>=areas.stage.top&&drag[0].y<=areas.stage.bottom},s.rows.length))
  }
  ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind,title:()=>loc('title'),keepMounted:true,guide:[{id:'shared',order:19,title:()=>loc('title'),description:()=>loc('description'),icon:Eye}]}))
  const register=(name,component,extra)=>slots.inject(name,()=>slots.register({name,...extra},component))
  register('sidebar.right.pane.tab',Panel,{key:id})
  register('sidebar.right.tab.guide.entry',Guide,{key:id})
  register('conversation.session.header.utilities',Header,{id:kind,order:95})
  register('shell.overlay',Overlay,{id:kind,order:96})
  ctx.effect(()=>()=>{rooms.forEach(room=>room.dispose());rooms.clear()})
}
