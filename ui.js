export function client(React,ctx,css,createRoom,region,splitReply,createViewer,captureRegion,createDialog,createVoice) {
  const {createElement:h,useEffect,useRef,useState,useLayoutEffect,useSyncExternalStore}=React
  const slots=ctx.slots,side=ctx.sidebarRight,kind='eva-shared-view',id='dsh-shared-view'
  const Viewer=createViewer(React),rooms=new Map(),loaded=Date.now()
  const locale='evaSharedViewV2'
  ctx.effect(()=>ctx.locale.register(locale,{
    zh:{title:'共享视窗',description:'和 Eva 一起查看、标注和操作',mark:'标注',active:'标注中'},
    en:{title:'Shared view',description:'Explore and annotate with Eva',mark:'Annotate',active:'Annotating'}
  }))
  const t=ctx.locale.bind(locale)
  function getRoom(sessionId){
    if(!rooms.has(sessionId))rooms.set(sessionId,createRoom(callbacks=>createDialog(ctx,sessionId,callbacks),captureRegion,()=>createVoice(ctx)))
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
  const button=(name,doIt,glyph=name,more={})=>h('button',{type:'button',title:name,'aria-label':name,onClick:doIt,...more},glyph)
  const no=n=>String(n+1).padStart(2,'0')
  function Guide({useTabInfo,sessionId}){
    const {tab}=useTabInfo()
    return button(t('title'),()=>show(sessionId,tab),[h(Eye,{key:0,size:24}),h('span',{key:1},h('b',null,t('title')),h('small',null,t('description')))],{className:'sv-card'})
  }
  function Header({sessionId,useProjection}){
    const [room,s]=useRoom(sessionId),incoming=useProjection('sharedViewV1')
    useEffect(()=>{
      if(side.mounted.getSnapshot()!==sessionId)return
      let reveal=false
      for(const cmd of incoming?.commands||[])if(cmd.at>=loaded&&room.command(cmd))reveal=true
      if(reveal)show(sessionId)
    },[room,incoming,sessionId])
    return button(t(s.marking?'active':'mark'),()=>{
      if(s.marking)return room.patch({marking:false})
      if(show(sessionId))room.patch({marking:true})
    },['✎ ',t(s.marking?'active':'mark')],{className:'sv-trigger','data-sv-ui':'','aria-pressed':s.marking,ref:node=>{room.trigger=node}})
  }
  function Panel({useTabInfo,sessionId}){
    const {tab}=useTabInfo(),[room,s]=useRoom(sessionId),root=useRef(),editor=useRef(),list=useRef(),follow=useRef()
    const locked=!!(s.sending||s.uncertain),selection=s.rows.find(r=>r.id===s.selected),hold=locked||s.recording
    const [pasteHint,setPasteHint]=useState(false)
    useEffect(()=>{setPasteHint(false)},[s.view.sourceId,tab.visible])
    useLayoutEffect(()=>{
      if(!tab.visible)return
      room.panel=root.current
      room.patch({visible:true})
      return ()=>{room.panel=null;room.stop();room.patch({marking:false,visible:false})}
    },[tab.visible,room])
    useLayoutEffect(()=>{
      if(selection&&tab.visible){editor.current?.focus({preventScroll:true});editor.current?.closest('article')?.scrollIntoView({block:'nearest'})}
    },[s.selected,tab.visible])
    useEffect(()=>{if(!s.rows.length&&list.current)list.current.scrollTop=list.current.scrollHeight},[s.history,s.rows.length])
    useEffect(()=>{
      const cancel=()=>room.stop()
      window.addEventListener('blur',cancel);return ()=>window.removeEventListener('blur',cancel)
    },[room])
    const mic=(target,ref)=>button(s.recording?'停止语音':'语音输入',()=>{ref.current?.focus();room.dictate(target)},s.recording?'■ 停止':'♩ 语音输入',{disabled:locked})
    const tool=(name,symbol)=>button(name,()=>room.patch({tool:name,marking:true}),symbol,{'aria-pressed':s.marking&&s.tool===name,key:name,disabled:locked})
    const missing=s.rows.filter(r=>!r.loading&&!r.image).length
    return h('section',{className:'sv-room','data-sv-ui':'',ref:root,tabIndex:0,'aria-label':t('title'),
      onPointerDownCapture:e=>{
        if(e.button!==0||!tab.visible||e.target.closest('button,a,input,textarea,select,iframe,label,[contenteditable],[role="textbox"]'))return
        const surface=e.target.closest('[data-sv-stage]')||root.current
        surface?.focus({preventScroll:true})
      }},
      h('div',{className:'sv-line'},h(Eye,{}),h('strong',null,t('title')),h('span',{className:'sv-fill'}),
        button('点这里后按 Ctrl+V 或 ⌘V 粘贴图片',()=>{root.current.focus({preventScroll:true});setPasteHint(true)},'粘贴图',{className:'sv-paste'}),
        !(s.paused&&s.waiting)&&h('small',null,s.paused?'已接管':'● 共享中'),
        button(s.paused?'恢复共享':'暂停并接管',()=>s.paused?room.resume():room.takeover(),s.paused?(s.waiting?`查看 ${s.waiting} 条并恢复`:'恢复共享'):'Ⅱ 接管')),
      h('div',{className:'sv-stage'},h(Viewer,{paused:s.paused,command:s.command,onTakeover:room.takeover,onChange:room.setView,panelRef:root,visible:tab.visible})),
      h('div',{className:'sv-line sv-tools'},h('b',null,'标注草稿'),h('em',null,s.rows.length),h('span',{className:'sv-fill'}),
        button('操作画面',()=>room.patch({marking:false}),'↖',{'aria-pressed':!s.marking}),tool('框选','□'),tool('箭头','↗'),tool('画笔','✎'),
        button('撤销最后一条',()=>room.remove(s.rows.at(-1).id),'↶',{disabled:hold||!s.rows.length})),
      h('div',{className:'sv-list',ref:list},
        ...s.history.map(batch=>h('div',{key:batch.id,className:'sv-thread'},
          ...batch.rows.map((r,i)=>h('div',{key:i},h('em',null,no(i)),' ',r.label,' · ',r.note||'查看位置')),
          batch.question&&h('p',null,batch.question),h('b',null,'Eva'),
          ...splitReply(batch.text).map((txt,i)=>h('p',{key:i},txt)),!batch.done&&h('small',null,s.uncertain?' 待核实':' 等待侧边回复…'))),
        !s.rows.length&&!s.history.length&&h('div',{className:'sv-help'},s.marking?'在 DSH 页面单击或拖出方框。画下一个时，上一条自动暂存。':'点画面或空白处，按 Ctrl+V 或 ⌘V 粘贴图片。点顶栏「标注」开始。',
          ctx.sidebarRightTabs.guide().some(entry=>entry.providerId?.startsWith('dsh-better-sidebar:'))&&h('div',{className:'sv-guide-tip'},'入口在「更多」里？在开始页打开「更多 → 调整顺序」，将最大行数调至 7。')),
        ...s.rows.map((r,i)=>h('article',{key:r.id,'data-active':s.selected===r.id},
          h('div',{className:'sv-line'},h('em',null,no(i)),h('b',{className:'sv-label'},r.label),
            s.selected!==r.id&&h('span',{className:'sv-fill sv-clip'},r.note||'未填写说明'),
            s.selected===r.id?h('small',{className:'sv-fill'},'编辑中'):button('编辑 '+no(i),()=>room.select(r.id),'✎',{disabled:hold}),
            button('删除 '+no(i),()=>room.remove(r.id),'×',{disabled:hold})),
          s.selected===r.id&&h(React.Fragment,null,
            h('textarea',{ref:editor,value:r.note,rows:2,placeholder:'说说这里想怎么改…',disabled:locked,'aria-label':'标注说明',onChange:e=>room.update(r.id,{note:e.target.value})}),
            h('div',{className:'sv-line'},r.image&&h('img',{src:r.image,alt:'将发送的选区预览',className:'sv-shot'}),
              h('small',{className:'sv-fill'},r.loading?'正在准备画面…':r.context),r.image&&button('移除附图',()=>room.update(r.id,{image:null,context:'用户移除了附图'}),'移除图',{disabled:locked})),
            h('div',{className:'sv-line'},mic(r.id,editor),h('span',{className:'sv-fill'}),button('保存并继续标注',()=>{room.select(null);room.patch({marking:true})},undefined,{className:'sv-save',disabled:hold}))))),
        (!selection||!!s.question)&&h('div',{className:'sv-line'},selection&&h('small',null,'随附追问'),h('textarea',{ref:follow,rows:2,placeholder:'在共享视窗追问…',value:s.question,'aria-label':'侧边追问',disabled:locked,onChange:e=>room.patch({question:e.target.value})}),!selection&&mic(null,follow))),
      pasteHint&&h('small',{role:'status'},'按 Ctrl+V 或 ⌘V 粘贴图片'),
      s.status&&h('small',{role:'status',className:'sv-status'},s.status),
      h('div',{className:'sv-line sv-foot'},h('small',{className:'sv-fill'},missing?`${missing} 条无图，仅发送位置和说明`:s.rows.length&&s.question?'标注和追问将一起发送':'仅在共享视窗内对话'),
        button('统一发送',()=>room.send(),s.sending?'提交中…':s.busy?'等待回执…':s.rows.length?`↑ 统一发送（${s.rows.length} 条）`:'↑ 发送追问',
          {className:'sv-send',disabled:!!(locked||s.busy||s.recording||s.rows.some(r=>r.loading)||(!s.rows.length&&!s.question.trim()))})))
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
        const {rows}=room.get()
        if(rows.some(r=>!r.stale&&!r.ratio))room.patch({rows:rows.map(r=>r.ratio?r:{...r,stale:true})})
      }
      window.addEventListener('resize',stale);window.addEventListener('scroll',stale,true)
      return ()=>{window.removeEventListener('resize',stale);window.removeEventListener('scroll',stale,true);stale();room.stop();room.patch({marking:false})}
    },[room])
    return s.marking&&s.visible&&!s.sending&&!s.uncertain?h(Drawing,{room,s}):null
  }
  function Drawing({room,s}){
    const [areas,setAreas]=useState(null),[drag,setDrag]=useState(null),path=useRef(null)
    useLayoutEffect(()=>{
      const panel=room.panel,stage=panel?.querySelector('[data-sv-stage]')
      const measure=()=>setAreas({panel:panel?.getBoundingClientRect(),stage:stage?.getBoundingClientRect(),plane:panel?.querySelector('[data-sv-plane]')?.getBoundingClientRect(),trigger:room.trigger?.getBoundingClientRect()})
      const obs=new ResizeObserver(measure)
      for(const node of [panel,stage,room.trigger])if(node)obs.observe(node)
      const key=e=>{if(e.key==='Escape'){e.preventDefault();room.stop();room.patch({marking:false})}}
      measure();window.addEventListener('resize',measure);window.addEventListener('keydown',key,true)
      window.addEventListener('scroll',measure,true)
      return ()=>{obs.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('keydown',key,true);window.removeEventListener('scroll',measure,true)}
    },[room,s.selected,s.view])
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
      const plane=inside&&room.panel?.querySelector('[data-sv-plane]')?.getBoundingClientRect()
      const fraction=(n,d)=>Math.min(1,Math.max(0,Math.round(10000*n/d)/10000))
      const ratio=plane?.width&&plane.height?{x:fraction(rect.x-plane.x,plane.width),y:fraction(rect.y-plane.y,plane.height),w:fraction(rect.w,plane.width),h:fraction(rect.h,plane.height)}:undefined
      room.add(rect,{width:innerWidth,height:innerHeight},inside?'共享视窗':'DSH 页面',s.tool!=='框选'&&rect.w?ps:undefined,ratio)
    }
    const hole=r=>r?`M${r.left} ${r.top}h${r.width}v${r.height}h${-r.width}Z`:''
    const shape=({rect:r,tool,points},i)=>{
      const x=r.x,y=r.y
      return h('g',{key:i,style:{pointerEvents:'none'}},points?h('polyline',{points:points.map(p=>`${p.x},${p.y}`).join(' '),fill:'none',stroke:'currentColor',strokeWidth:2.5,markerEnd:tool==='箭头'?'url(#sv-arr)':undefined}):
        r.w?h('rect',{x,y,width:r.w,height:r.h,rx:8,stroke:'currentColor',strokeWidth:2,fill:'currentColor',fillOpacity:.06}):h('circle',{cx:x,cy:y,r:6,fill:'currentColor'}),
        h('circle',{cx:x+12,cy:Math.max(14,y),r:12,fill:'currentColor'}),h('text',{x:x+12,y:Math.max(14,y)+4,textAnchor:'middle',fill:'#161616',fontSize:11,fontWeight:700},no(i)))
    }
    return h('svg',{className:'sv-cover','data-sv-ui':'','aria-hidden':true},
      h('defs',null,h('marker',{id:'sv-arr',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:6,markerHeight:6,orient:'auto'},h('path',{d:'M0 0L10 5L0 10Z',fill:'currentColor'}))),
      h('path',{d:`M0 0H${innerWidth}V${innerHeight}H0Z${hole(areas.panel)}${hole(areas.stage)}${hole(areas.trigger)}`,fillRule:'evenodd',fill:'transparent',style:{pointerEvents:'fill',cursor:'crosshair',touchAction:'none'},onPointerDown:down,onPointerMove:move,onPointerUp:up,onPointerCancel:()=>{path.current=null;setDrag(null)}}),
      areas.stage&&h('clipPath',{id:'sv-clip-stage'},h('rect',{x:areas.stage.x,y:areas.stage.y,width:areas.stage.width,height:areas.stage.height})),
      ...s.rows.map((row,i)=>{
        const projected=projectRow(row,areas.plane,s.view.sourceId)
        return projected&&(row.ratio?h('g',{key:i,clipPath:'url(#sv-clip-stage)'},shape(projected,i)):shape(projected,i))
      }),drag&&shape({rect:box(drag),points:s.tool==='框选'?null:drag,tool:s.tool},s.rows.length))
  }
  ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind,title:()=>t('title'),keepMounted:true,guide:[{id:'shared',order:19,title:()=>t('title'),description:()=>t('description'),icon:Eye}]}))
  const register=(name,component,extra)=>slots.inject(name,()=>slots.register({name,...extra},component))
  register('sidebar.right.pane.tab',Panel,{key:id})
  register('sidebar.right.tab.guide.entry',Guide,{key:id})
  register('conversation.session.header.utilities',Header,{id:kind,order:95})
  register('shell.overlay',Overlay,{id:kind,order:96})
  ctx.effect(()=>()=>{rooms.forEach(room=>room.dispose());rooms.clear()})
}
