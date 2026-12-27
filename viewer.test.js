import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveObjectURL} from 'node:buffer'
import {createViewer} from './viewer.js'
import {projectRow} from './core.js'
import {createEnglish} from './english.js'

function pasteFixture(read){
  const v=mount(),handlers={},target={closest:()=>null}
  const doc={activeElement:target,hasFocus:()=>true,defaultView:{navigator:{platform:'MacIntel',clipboard:{read}}},
    addEventListener:(key,fn)=>handlers[key]=fn,removeEventListener:key=>delete handlers[key]}
  const panel={ownerDocument:doc,isConnected:true,getClientRects:()=>[{}],contains:node=>node===target,
    getBoundingClientRect:()=>({left:20,right:100,top:0,bottom:100}),setAttribute(){},removeAttribute(){},
    addEventListener:(key,fn)=>handlers[key]=fn,removeEventListener:key=>delete handlers[key]}
  v.render({panelRef:{current:panel},visible:true})
  const paste=(files=[],items=[])=>{
    let handled=false
    handlers.paste?.({target,isTrusted:true,clipboardData:{files,items},preventDefault(){handled=true},stopPropagation(){}})
    v.render();return handled
  }
  const key=async(overrides={})=>{
    await handlers.keydown?.({target,isTrusted:true,key:'v',ctrlKey:true,preventDefault(){},stopPropagation(){},...overrides});v.render()
  }
  return {v,target,doc,handlers,panel,paste,key}
}
const picture=()=>new Blob(['test'],{type:'image/png'})
test('仅面板内或标注遮罩下拖入文件，纯链接、外部、超限、错误类型不换图',()=>{
  const {v,target,handlers}=pasteFixture()
  const drop=(files,extra={})=>{
    let handled=false
    handlers.drop({type:'drop',target,isTrusted:true,clientX:60,clientY:30,dataTransfer:{types:['Files'],files},preventDefault(){handled=true},stopPropagation(){},...extra})
    v.render();return handled
  }
  assert.ok(!drop([picture()],{clientX:19}));assert.ok(!drop([picture()],{target:{closest:()=>null}}))
  assert.ok(!drop([picture()],{isTrusted:false}));assert.ok(!drop([],{dataTransfer:{types:['text/uri-list']}}))
  assert.ok(drop([picture(),picture()],{target:{closest:sel=>sel==='.sv-cover'}}));const url=v.get('img').src
  assert.ok(drop([{type:'image/svg+xml',size:1}]));assert.ok(drop([{type:'image/png',size:33554433}]))
  assert.equal(v.get('img').src,url);assert.equal(v.takeovers(),1)
  assert.ok(drop([picture()]));assert.equal(resolveObjectURL(url),undefined);v.unmount();assert.deepEqual(Object.keys(handlers),[])
})
test('粘贴纯图片和多文件，复用本机图片且换图与卸载释放 URL',()=>{
  const {v,paste}=pasteFixture()
  assert.equal(v.get('data-sv-stage').tabIndex,0)
  assert.ok(paste([picture()]))
  const url=v.get('img').src;assert.ok(resolveObjectURL(url))
  assert.ok(paste([new Blob(['text'],{type:'text/plain'}),picture(),picture()]))
  assert.equal(resolveObjectURL(url),undefined);assert.equal(v.takeovers(),2)
  const next=v.get('img').src;v.unmount();assert.equal(resolveObjectURL(next),undefined)
})
test('纯文字原样传递，图文混合只提取一张图片，超限不替换',()=>{
  const {v,paste}=pasteFixture()
  const text={kind:'string',type:'text/plain',getAsString(){assert.fail('不可读文字')}}
  assert.equal(paste([],[text]),false)
  assert.equal(paste([],[text,{kind:'file',type:'image/png',getAsFile:picture}]),true)
  const url=v.get('img').src
  paste([{type:'image/png',size:32*1024*1024+1}]);assert.equal(v.get('img').src,url)
  assert.ok(v.nodes().some(n=>n.props.role==='alert'));v.unmount()
})
test('隐藏面板、编辑区和主聊天不取剪贴板',async()=>{
  let reads=0
  const {v,handlers,paste,key,doc,target}=pasteFixture(()=>reads++)
  target.closest=()=>({});assert.equal(paste([picture()]),false);await key()
  target.closest=()=>null;doc.activeElement={};assert.equal(paste([picture()]),false);await key()
  doc.activeElement=target;doc.hidden=true;await key();assert.equal(paste([picture()]),false)
  v.render({visible:false});assert.deepEqual(Object.keys(handlers),[]);assert.equal(reads,0);v.unmount()
})
test('仅 Mac 明确 Ctrl+V 触发 read，Cmd+V 依赖原生粘贴，权限拒绝提示',async()=>{
  let reads=0
  const {v,key,doc}=pasteFixture(async()=>{reads++;throw Error('denied')})
  await key({metaKey:true,ctrlKey:false});await key({isTrusted:false});await key({repeat:true});await key({shiftKey:true})
  doc.defaultView.navigator.platform='Linux';await key();assert.equal(reads,0)
  doc.defaultView.navigator.platform='MacIntel';await key();assert.equal(reads,1)
  assert.ok(v.nodes().some(n=>n.props.role==='alert'));v.unmount()
})
test('异步 Ctrl+V 读取前后遇到原生 paste 均只导入一次',async()=>{
  const items=[{types:['text/plain','image/png'],getType:async t=>{assert.equal(t,'image/png');return picture()}}]
  const {v,key,paste,handlers}=pasteFixture(async()=>items)
  const first=key();paste([picture()]);await first;assert.equal(v.takeovers(),1)
  await key();paste([picture()]);assert.equal(v.takeovers(),2)
  handlers.keyup({key:'v'});paste([picture()]);assert.equal(v.takeovers(),3);v.unmount()
})
test('剪贴板读取期间失焦再返回、关闭面板，均丢弃迟到结果',async()=>{
  const {v,key,handlers}=pasteFixture(async()=>[{types:['image/png'],getType:picture}])
  const first=key();handlers.focusout();await first
  const second=key();v.render({visible:false});await second
  assert.equal(v.takeovers(),0);v.unmount()
})
test('Mac 释放按键后才取得图片，下一次菜单粘贴仍生效',async()=>{
  const {v,key,handlers,paste}=pasteFixture(async()=>[{types:['image/png'],getType:picture}])
  const first=key();handlers.keyup({key:'v'});await first;paste([picture()])
  assert.equal(v.takeovers(),2);v.unmount()
})

// Offline harness for the Viewer hook and element contract. No browser or network.
function mount(t) {
  const slots = [], effects = [], changes = []
  let cursor, dirty, root, takeovers = 0, sequence = 0
  const Viewer = createViewer({
    createElement: (tag, props, ...children) => ({tag, props: props || {}, children}),
    useState(initial) {
      const slot = slots[cursor++] ??= {value: initial}
      return [slot.value, next => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (!Object.is(value, slot.value)) dirty = true
        slot.value = value
      }]
    },
    useRef(current) { return slots[cursor++] ??= {current} },
    useEffect(run, deps) {
      const slot = slots[cursor++] ??= {}
      if (!slot.deps || deps.some((v, i) => !Object.is(slot.deps[i], v))) {
        slot.deps = deps
        effects.push(() => { slot.cleanup?.(); slot.cleanup = run() })
      }
    }
  },t)
  const props = {onChange: change => changes.push(change), onTakeover: () => takeovers++}
  function render(update) {
    Object.assign(props, update)
    let limit = 12
    do {
      assert.ok(--limit, 'render should settle')
      cursor = 0
      dirty = false
      root = Viewer(props)
      for (const effect of effects.splice(0)) effect()
    } while (dirty)
  }
  function nodes(node = root) {
    return [node, ...node.children.filter(child => child?.tag).flatMap(nodes)]
  }
  const get = name => nodes().find(({tag, props}) => tag === name || name in props || props['aria-label'] === name || props.type === name)?.props
  function click(name) { get(name).onClick(); render() }
  function command(action, data = {}) { render({command: {id: String(++sequence), action, ...data}}) }
  render()
  return {render, get, click, command, changes, nodes, takeovers: () => takeovers, unmount: () => slots.forEach(s => s.cleanup?.())}
}

test('offline map, no implicit navigation, explicit external consent and safe context', () => {
  const v = mount()
  assert.ok(v.get('data-sv-viewer') && v.get('data-sv-stage') && v.get('离线示意地图'))
  const url = 'https://example.org/private?token=secret#frag'
  v.command('open', {url})
  assert.ok(v.get('确认打开'))
  assert.ok(!v.nodes().some(n => n.props.src || n.props.href))
  v.click('取消')
  assert.equal(v.get('iframe'), undefined)
  v.command('open', {url})
  v.click('确认打开')
  const frame = v.get('iframe')
  assert.equal(frame.src, url)
  assert.equal(frame.sandbox, '')
  assert.equal(frame.referrerPolicy, 'no-referrer')
  assert.equal(frame.style.pointerEvents, 'none')
  assert.equal(v.changes.at(-1).label, 'example.org')
  assert.doesNotMatch(JSON.stringify(v.changes), /private|secret|frag/)
  v.click('操作网页')
  assert.equal(v.get('iframe').style.pointerEvents, 'auto')
  assert.equal(v.takeovers(), 2)
  v.click('离线地图')
  assert.equal(v.get('iframe'), undefined)
})

test('invalid external proposals replace pending approval and never produce a frame', () => {
  const v = mount()
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///tmp/a', 'https://a:b@host/', 'http://example.org', 'https://a\\@b/', 'https://bad host', 42]) {
    v.command('open', {url: 'https://example.org'})
    v.command('open', {url})
    assert.equal(v.get('确认打开'), undefined)
    assert.equal(v.get('iframe'), undefined)
  }
})

test('网页操作与标注互斥，退出标注不自动恢复网页交互',()=>{
  const v=mount();let exits=0
  v.command('open',{url:'https://example.org'});v.click('确认打开');v.click('操作网页')
  assert.equal(v.get('iframe').style.pointerEvents,'auto')
  v.render({marking:true,onExitMarking:()=>{exits++}})
  assert.equal(v.get('iframe').tabIndex,-1);assert.equal(v.get('iframe').style.pointerEvents,'none')
  v.render({marking:false});assert.equal(v.get('iframe').tabIndex,-1)
  v.render({marking:true});v.click('退出标注并操作网页');assert.equal(exits,1)
  assert.equal(v.get('iframe').tabIndex,-1);v.render({marking:false});assert.equal(v.get('iframe').tabIndex,0)
})
test('only an explicit click grants scripts, isolated to the approved load', () => {
  const v = mount()
  v.command('open', {url: 'https://example.org/a'})
  v.click('确认打开')
  assert.equal(v.get('允许本次加载运行脚本（含重定向）'), undefined)
  const original = v.get('iframe')
  v.click('操作网页')
  assert.equal(v.get('iframe').sandbox, '')
  v.click('允许本次加载运行脚本（含重定向）')
  const enabled = v.get('iframe')
  assert.notEqual(enabled.key, original.key)
  assert.equal(enabled.sandbox, 'allow-scripts')
  assert.equal(enabled.referrerPolicy, 'no-referrer')
  const attrs = new Map([['sandbox', enabled.sandbox]])
  const currentTarget = {getAttribute: key => attrs.get(key), setAttribute: (key, value) => attrs.set(key, value)}
  enabled.onLoad({currentTarget})
  assert.equal(attrs.get('sandbox'), '')
  v.click('禁用脚本并重载')
  assert.equal(v.get('iframe').sandbox, '')
  v.click('允许本次加载运行脚本（含重定向）')
  v.get('输入网址').onChange({target: {value: 'https://example.org/b'}})
  v.render()
  v.get('form').onSubmit({preventDefault() {}})
  v.render()
  assert.equal(v.get('iframe').src, 'https://example.org/b')
  assert.equal(v.get('iframe').sandbox, '')
  assert.equal(v.get('iframe').tabIndex, -1)
})

test('stable source identity for viewport changes and distinct AI marker styling', () => {
  const v = mount()
  const css = v.nodes().find(node => node.tag === 'style').children[0]
  assert.match(css, /var\(--dsw-alias-label-primary/)
  assert.match(css, /\[data-sv-mark\]\{[^}]*#439bff/)
  assert.equal(v.changes.at(-1).sourceId, 0)
  v.command('open')
  v.command('zoom', {scale: 2})
  v.command('pan', {x: .2, y: .4})
  const {sourceId, x, y, scale} = v.changes.at(-1)
  assert.deepEqual({sourceId, x, y, scale}, {sourceId: 1, x: .2, y: .4, scale: 2})
  v.command('reset')
  assert.equal(v.changes.at(-1).sourceId, 1)
  v.command('open', {url: 'https://example.org'})
  assert.equal(v.changes.at(-1).sourceId, 1)
  v.click('确认打开')
  assert.equal(v.changes.at(-1).sourceId, 2)
})
test('网页加载和进入交互均清除蓝标且不重挂 iframe，旧来源不复用',()=>{
  const v=mount();v.command('open',{url:'https://example.org'});v.click('确认打开')
  const key=v.get('iframe').key
  for(const change of [()=>v.get('iframe').onLoad({currentTarget:{}}),()=>v.click('操作网页')]){
    v.command('mark',{x:.5,y:.3});assert.ok(v.get('data-sv-mark'));const id=v.changes.at(-1).sourceId
    change();v.render();assert.equal(v.get('data-sv-mark'),undefined);assert.notEqual(v.changes.at(-1).sourceId,id);assert.equal(v.get('iframe').key,key)
  }
})
test('离线示例逐级开关，按钮同名，关闭后旧蓝标不回放',()=>{
  const v=mount();v.click('图层示例');v.click('打开弹窗');v.click('更多操作')
  const count=()=>v.nodes().filter(n=>n.props['aria-label']==='确认').length
  assert.equal(count(),3);assert.equal(v.get('iframe'),undefined)
  v.command('mark');const id=v.changes.at(-1).sourceId;v.click('收起菜单');assert.equal(count(),2)
  assert.notEqual(v.changes.at(-1).sourceId,id);assert.equal(v.get('data-sv-mark'),undefined)
  v.click('关闭弹窗');assert.equal(count(),1);v.click('退出示例');assert.equal(count(),0)
})
test('离线改前改后共享拖放变换、原生 range 和明确单图出口',()=>{
  const v=mount();v.command('mark');v.click('对比示例')
  const slider=v.get('分割位置');assert.equal(slider.type,'range');assert.equal(slider.value,50)
  assert.equal(v.changes.at(-1).comparison,true);assert.equal(v.get('data-sv-mark'),undefined)
  slider.onChange({target:{value:'73'}});v.render();v.click('放大')
  const layer=cls=>v.nodes().find(n=>n.props.className===cls)
  assert.equal(layer('sv-side-b').props.style.clipPath,'inset(0 0 0 73%)')
  assert.equal(layer('sv-twin').props.style.transform,v.get('data-sv-plane').style.transform)
  v.click('回到单图 B');assert.equal(v.changes.at(-1).side,'B');assert.equal(v.changes.at(-1).comparison,false)
  assert.equal(v.get('range'),undefined);v.click('对比示例');v.click('回到单图 A');assert.equal(v.changes.at(-1).side,'A')
})
test('直接拖动白色手柄与原生 range 同步，边界夹紧，多指与取消后不误动',()=>{
  const v=mount();v.click('对比示例');const handle=v.nodes().find(n=>n.props.className==='sv-split').props
  const target={parentElement:{getBoundingClientRect:()=>({left:100,width:300})},setPointerCapture:id=>assert.equal(id,7)}
  const event={button:0,pointerId:7,isPrimary:true,clientX:250,currentTarget:target,preventDefault(){},stopPropagation(){}}
  handle.onPointerDown(event)
  const drag=(clientX,pointerId=7)=>{handle.onPointerMove({...event,clientX,pointerId});v.render();return v.get('range').value}
  assert.equal(drag(160),20);assert.equal(drag(340,8),20);assert.equal(drag(450),100);assert.equal(drag(50),0)
  handle.onPointerCancel(event);assert.equal(drag(280),0)
  handle.onPointerDown(event);assert.equal(drag(280),60);handle.onPointerUp(event);assert.equal(drag(340),60)
})
test('英文示例保留同名控件的中文内部协议与 A/B 操作',()=>{
  const v=mount(createEnglish(true));v.click('Layers demo');v.click('Open dialog');v.click('More')
  const buttons=v.nodes().filter(n=>n.props['aria-label']==='Confirm');assert.equal(buttons.length,3)
  assert.ok(buttons.every(b=>b.props['data-sv-action']==='确认'))
  v.click('A/B demo');assert.equal(v.get('Split position').type,'range');v.click('Show B');assert.equal(v.changes.at(-1).side,'B')
})
function comparisonFixture(t){
  const probes=[];globalThis.Image=class{constructor(){probes.push(this)}}
  t.after(()=>{delete globalThis.Image})
  const v=mount();t.after(()=>v.unmount())
  const select=(name,file=picture())=>{v.get(name).onChange({target:{files:[file]}});v.render()}
  const load=()=>{v.get('img').onLoad({currentTarget:{naturalWidth:600,naturalHeight:300,parentElement:{parentElement:{getBoundingClientRect:()=>({width:300,height:300})}}}});v.render()}
  const probe=()=>{select('选择同尺寸图片 B');return probes.at(-1)}
  const ready=(p,width=600)=>{Object.assign(p,{naturalWidth:width,naturalHeight:300});p.onload();v.render()}
  select('file');load();return {v,select,load,probe,ready}
}
test('B 尺寸不符、解码失败保留 A，过期事件不覆盖新选择，未完成时释放 URL',t=>{
  const {v,probe,ready}=comparisonFixture(t);const a=v.get('img').src
  const bad=probe();ready(bad,640);assert.equal(v.get('img').src,a);assert.ok(resolveObjectURL(a));assert.equal(resolveObjectURL(bad.src),undefined)
  assert.match(v.nodes().find(n=>n.props.role==='alert').children[0],/600×300.*640×300/)
  const failed=probe();failed.onerror();v.render();assert.equal(resolveObjectURL(failed.src),undefined);assert.equal(v.get('img').src,a)
  const first=probe(),late=first.onload,second=probe();late();v.render();assert.equal(v.get('range'),undefined);assert.equal(resolveObjectURL(first.src),undefined)
  v.click('离线地图');assert.equal(resolveObjectURL(second.src),undefined);assert.equal(resolveObjectURL(a),undefined)
})
test('B 退出为单图后再比较并选 A，保留正确来源与缩放并回收所有 URL',t=>{
  const {v,load,probe,ready}=comparisonFixture(t);const first=v.get('img').src
  const b=probe();ready(b);v.click('放大');v.click('回到单图 B');load()
  assert.equal(resolveObjectURL(first),undefined);assert.equal(resolveObjectURL(b.src),undefined)
  const current=v.get('img').src;assert.ok(resolveObjectURL(current));assert.equal(v.changes.at(-1).side,'B')
  const c=probe();ready(c);v.click('回到单图 A');assert.equal(v.changes.at(-1).side,'A');assert.equal(v.changes.at(-1).scale,1.5)
  assert.equal(v.get('img').src,current);assert.equal(resolveObjectURL(c.src),undefined)
  const pending=probe();v.unmount();assert.equal(resolveObjectURL(current),undefined);assert.equal(resolveObjectURL(pending.src),undefined)
})

test('direct address entry is inert until submit and cancels AI proposal', () => {
  const v = mount()
  v.command('open', {url: 'https://example.org'})
  v.get('输入网址').onChange({target: {value: 'https://example.net/page'}})
  v.render()
  assert.ok(!v.get('iframe') && !v.get('确认打开'))
  v.get('form').onSubmit({preventDefault() {}})
  v.render()
  assert.equal(v.get('iframe').src, 'https://example.net/page')
  assert.ok(v.takeovers())
})

test('bounded transforms and annotations, no repeated effect on resume, reset', () => {
  const v = mount()
  const transform = () => v.get('data-sv-plane').style.transform
  v.command('zoom', {scale: .25})
  assert.equal(transform(), 'translate(37.5%, 37.5%) scale(0.25)')
  v.command('zoom', {scale: 20, x: .25, y: .5})
  assert.equal(transform(), 'translate(-150%, -350%) scale(8)')
  v.command('pan', {x: 0, y: 1})
  assert.equal(transform(), 'translate(50%, -750%) scale(8)')
  v.command('mark', {x: .9, y: -.1, w: .4, h: .2, text: '检查'})
  assert.equal(v.get('data-sv-mark').style.left, '60%')
  assert.equal(v.get('data-sv-mark').style.top, '0%')
  v.render()
  assert.match(v.changes.at(-1).context, /标记 1 处/)
  v.render({paused: true})
  v.command('reset')
  v.render({paused: false})
  assert.ok(v.get('data-sv-mark'))
  v.command('reset')
  assert.equal(v.get('data-sv-mark'), undefined)
  assert.equal(transform(), 'translate(0%, 0%) scale(1)')
})

test('drag normalizes by the unscaled stage and zoom exactly once', () => {
  const v = mount()
  v.click('放大')
  const plane = v.get('data-sv-plane')
  const currentTarget = {parentElement: {getBoundingClientRect: () => ({width: 400, height: 200})}, setPointerCapture() {}}
  plane.onPointerDown({currentTarget, pointerId: 1, button: 0, clientX: 0, clientY: 0})
  plane.onPointerMove({pointerId: 1, clientX: 60, clientY: -30})
  plane.onLostPointerCapture()
  v.render()
  assert.match(v.changes.at(-1).context, /150% · 中心 40%, 60%/)
  assert.equal(v.takeovers(), 2)
})
test('600×600 内横图蓝标与黄框同落 y=180，缩放、拖动和侧栏变宽仍使用图片坐标',t=>{
  let resize,disconnected=false
  globalThis.ResizeObserver=class {constructor(cb){resize=cb}observe(){}disconnect(){disconnected=true}}
  t.after(()=>{delete globalThis.ResizeObserver})
  const v=mount(),bounds={width:600,height:600},stage={getBoundingClientRect:()=>bounds}
  v.command('open',{url:'https://example.org/test.png'});v.click('确认打开');v.command('mark',{x:.25,y:.1,w:.1,h:.1})
  assert.equal(v.get('data-sv-mark').style.visibility,'hidden')
  v.get('img').onLoad({currentTarget:{naturalWidth:1200,naturalHeight:600,parentElement:{parentElement:stage}}});v.render()
  const plane=()=>v.get('data-sv-plane').style
  function check(expected){
    const p=plane(),blue=v.get('data-sv-mark').style
    const [,tx,ty,k]=p.transform.match(/translate\(([-.\d]+)%, ([-.\d]+)%\) scale\(([.\d]+)\)/).map(Number)
    const transformed={x:p.left+p.width*tx/100,y:p.top+p.height*ty/100,width:p.width*k,height:p.height*k}
    const row={source:'共享视窗',sourceId:1,pixels:{width:1200,height:600},ratio:{x:.25,y:.1,w:.1,h:.1}}
    const yellow=projectRow(row,transformed,1).rect
    assert.equal(blue.visibility,'visible');assert.equal(transformed.y+parseFloat(blue.top)*transformed.height/100,expected)
    assert.equal(yellow.y,expected);assert.equal(yellow.x,transformed.x+parseFloat(blue.left)*transformed.width/100)
  }
  check(180);v.command('zoom',{scale:2,x:.25,y:.1});check(300)
  const p=v.get('data-sv-plane'),currentTarget={parentElement:stage,setPointerCapture(){}}
  p.onPointerDown({button:0,pointerId:1,clientX:100,clientY:100,currentTarget});p.onPointerMove({pointerId:1,clientX:100,clientY:40});p.onLostPointerCapture();v.render()
  assert.equal(v.changes.at(-1).y,.2);check(240)
  bounds.width=1200;resize();v.render();check(180)
  v.click('离线地图');assert.ok(disconnected);assert.equal(plane().height,undefined);v.unmount()
})

test('local raster only, safe label and object URL cleanup on change and unmount', () => {
  const v = mount()
  function select(type) {
    const target = {files: [new File(['bytes'], 'secret.jpg', {type})], value: 'secret.jpg'}
    v.get('file').onChange({target})
    v.render()
    assert.equal(target.value, '')
    return v.get('img')?.src
  }
  assert.equal(select('image/svg+xml'), undefined)
  const first = select('image/jpeg')
  assert.match(first, /^blob:/)
  const next = select('image/png')
  assert.doesNotMatch(JSON.stringify(v.changes), /secret|blob:/)
  assert.equal(resolveObjectURL(first), undefined)
  assert.ok(resolveObjectURL(next))
  v.unmount()
  assert.equal(resolveObjectURL(next), undefined)
})

test('localhost previews require approval and reject the host port', () => {
  const v = mount()
  for (const host of ['localhost', '127.0.0.1']) {
    v.command('open', {url: `http://${host}:52027/`})
    assert.equal(v.get('确认打开'), undefined)
    v.command('open', {url: `http://${host}:5173/`})
    assert.equal(v.get('iframe'), undefined)
    v.click('确认打开')
    assert.equal(v.get('iframe').src, `http://${host}:5173/`)
    v.click('离线地图')
  }
})

test('pause discards an unconfirmed site and its queued annotations', () => {
  const v = mount()
  v.command('open', {url: 'https://example.org/'})
  v.command('mark', {x: .1, y: .4})
  v.render({paused: true, command: null})
  v.render({paused: false})
  assert.ok(!v.get('确认打开') && !v.get('iframe') && !v.get('data-sv-mark'))
})

test('deferred zoom and marks apply only to the approved external image', () => {
  const v = mount()
  for (const suffix of ['png', 'JPG', 'jpeg', 'gif', 'webp', 'avif']) {
    const url = `https://example.org/a.${suffix}?token=secret`
    v.command('open', {url})
    v.command('zoom', {scale: 2})
    v.command('mark', {x: .4, y: .5, text: '检查'})
    assert.ok(!v.get('img') && !v.get('data-sv-mark'))
    v.click('确认打开')
    assert.equal(v.get('img').src, url)
    assert.equal(v.get('img').referrerPolicy, 'no-referrer')
    assert.equal(v.get('img')['data-sv-external'], '')
    assert.ok(v.get('data-sv-mark'))
    assert.match(v.changes.at(-1).context, /200%/)
    assert.doesNotMatch(JSON.stringify(v.changes), /secret/)
    v.click('离线地图')
  }
})
