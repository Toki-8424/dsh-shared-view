import test from 'node:test'
import assert from 'node:assert/strict'
import { captureRegion } from './capture.js'

const png = 'data:image/png;base64,AA=='
const box = (left,top,width,height) => ({left,top,width,height,right:left+width,bottom:top+height})
const rect = {x:20,y:40,w:80,h:50}
function fixture(t) {
  const hits = [], calls = [], reads = []
  const ctx = new Proxy({}, {get: (_, name) => (...args) => calls.push([name,...args])})
  const canvas = {getContext: () => ctx, toDataURL: () => png}
  const el = {
    closest: () => null, getBoundingClientRect: () => box(0,0,800,600),
    get value() { reads.push('value') }, get textContent() { reads.push('textContent') },
    get innerHTML() { reads.push('innerHTML') }, get innerText() { reads.push('innerText') },
    getAttribute(key) { reads.push(key) }
  }
  const stack = [el]
  globalThis.window = {innerWidth:800,innerHeight:600,getComputedStyle:()=>({backgroundColor:'rgb(20, 30, 40)'})}
  globalThis.document = {createElement:()=>canvas,elementsFromPoint:(x,y)=>{ hits.push([x,y]); return stack }}
  t.after(()=>{ delete globalThis.window; delete globalThis.document; delete globalThis.Path2D; assert.deepEqual(reads,[]) })
  function viewer(media) {
    if (media.localName === 'img') Object.assign(media,{src:'blob:local',currentSrc:'blob:local',hasAttribute:()=>false})
    const stage = {getBoundingClientRect:()=>box(20,30,200,150)}
    const plane = {querySelector:s=>s.endsWith('iframe') ? null : media}
    media.closest = () => stage
    el.closest = s=>s.includes('[data-sv-plane]') ? plane : s.startsWith('[data-sv-ui]') ? {hasAttribute:()=>true} : null
    return stage
  }
  return {hits,calls,canvas,el,stack,viewer}
}

test('rejects invalid or empty rectangles before probing the page',async t=>{
  const {hits}=fixture(t)
  for (const r of [null,{}, {...rect,x:NaN},{...rect,h:Infinity},{...rect,w:-1},{...rect,x:900},{...rect,w:0},{x:-1,y:0,w:0,h:0}]) {
    const result=await captureRegion(r)
    assert.equal(result.image,null)
    assert.ok(result.context)
  }
  assert.equal(hits.length,0)
})
test('同文档顶层菜单按钮只取结构与白名单，忽略底层同名按钮',async t=>{
  const {el,stack}=fixture(t);window.__DSH_BOOT__={}
  const top={getBoundingClientRect:el.getBoundingClientRect,
    closest:s=>s.startsWith('dialog,')||s.startsWith('[role="menu"]')||s.startsWith('button,')?top:null,
    getAttribute:key=>key==='aria-label'?'确认':null}
  stack.unshift(top);el.closest=()=>{throw Error('read background')}
  const shot=await captureRegion(rect);assert.equal(shot.layer,'弹窗内菜单');assert.equal(shot.control,'按钮');assert.equal(shot.name,'确认')
  top.closest=s=>s.includes('contenteditable')?top:null;top.getAttribute=()=>{throw Error('private')}
  const masked=await captureRegion(rect);assert.equal(masked.name,undefined);assert.match(masked.label,/已遮挡/)
})
test('one CSS pixel and partial viewport intersections stay bounded',async t=>{
  const {hits,canvas}=fixture(t)
  const result=await captureRegion({x:799,y:-5,w:45,h:35})
  assert.equal(canvas.width,1); assert.equal(canvas.height,30)
  assert.equal(result.image,png); assert.match(result.context,/脱敏重绘/)
  assert.ok(hits.every(([x,y])=>x>=799 && x<800 && y>=0 && y<30))
})
test('point uses only its local neighborhood and clips at viewport edge',async t=>{
  const {hits,canvas}=fixture(t)
  await captureRegion({x:10,y:10,w:0,h:0})
  assert.equal(canvas.width,130); assert.equal(canvas.height,82)
  assert.ok(hits.every(([x,y])=>x>=0 && x<130 && y>=0 && y<82))
})
test('overlay is ignored, editable target is masked without reading it',async t=>{
  const {el,stack,calls}=fixture(t)
  window.__DSH_BOOT__={}
  stack.unshift({closest:()=>({hasAttribute:s=>s==='data-sv-ui'})})
  el.closest=s=>s.includes('contenteditable') ? el : null
  const result=await captureRegion(rect)
  assert.match(result.label,/已遮挡/)
  assert.ok(calls.some(([name,text])=>name==='fillText' && text==='已遮挡'))
  stack.pop()
  assert.equal((await captureRegion(rect)).image,null)
})
test('DSH icon buttons accept only exact built-in names from permitted sources',async t=>{
  const {el,calls}=fixture(t)
  const button={closest:()=>null,getAttribute:key=>key==='aria-label'?'任务管理':null}
  el.closest=s=>s.startsWith('button,') ? button : s.startsWith('img,') ? el : null
  assert.doesNotMatch((await captureRegion(rect)).label,/任务管理/)
  window.__DSH_BOOT__={}
  const result=await captureRegion(rect)
  assert.match(result.label,/任务管理/); assert.match(result.context,/任务管理/)
  button.getAttribute=key=>key==='title'?'收起右侧边栏':null
  assert.match((await captureRegion(rect)).label,/收起右侧边栏/)
  button.getAttribute=()=>null
  button.firstChild={nodeType:3,length:2,data:'发送'}
  assert.match((await captureRegion(rect)).label,/发送/)
  button.closest=()=>button
  assert.doesNotMatch((await captureRegion(rect)).label,/发送/)
  button.closest=()=>null
  button.getAttribute=()=> '任务管理 private'
  button.firstChild={nodeType:3,length:12,get data(){throw Error('long text accessed')}}
  const hidden=await captureRegion(rect)
  assert.equal(hidden.image,png); assert.doesNotMatch(JSON.stringify(hidden),/任务管理|private/)
  assert.doesNotMatch(JSON.stringify(calls),/private/)
})
test('viewer maps contained image through transformed stage and clips overflow',async t=>{
  const {viewer,calls}=fixture(t)
  const image={localName:'img',naturalWidth:800,naturalHeight:400,getBoundingClientRect:()=>box(-60,-80,400,400)}
  viewer(image)
  const result=await captureRegion({x:0,y:0,w:300,h:220})
  assert.equal(result.image,png); assert.match(result.context,/原图裁剪/)
  assert.deepEqual(calls.find(c=>c[0]==='drawImage').slice(2),[160,20,400,300,20,30,200,150])
})
test('external, marked and transitioning images never reach drawImage',async t=>{
  const {viewer,calls}=fixture(t)
  const image={localName:'img',naturalWidth:800,naturalHeight:400,getBoundingClientRect:()=>box(0,0,200,100)}
  viewer(image)
  for (const [src,currentSrc,marked] of [['https://example.invalid/a','https://example.invalid/a',false],['blob:local','blob:local',true],['blob:local','blob:previous',false]]) {
    Object.assign(image,{src,currentSrc,hasAttribute:()=>marked})
    const result=await captureRegion(rect)
    assert.equal(result.image,null); assert.match(result.context,/本机图片/)
  }
  assert.ok(!calls.some(([name])=>name==='drawImage'))
})
test('letterbox and unloaded image never return fabricated pixels',async t=>{
  const {viewer}=fixture(t)
  const image={localName:'img',naturalWidth:800,naturalHeight:100,getBoundingClientRect:()=>box(0,0,200,300)}
  viewer(image)
  assert.equal((await captureRegion(rect)).image,null)
  image.naturalWidth=0
  assert.match((await captureRegion(rect)).context,/加载/)
})
test('offline map skips nonintersecting text and clips drawing to selection',async t=>{
  const {viewer,calls}=fixture(t)
  globalThis.Path2D=class {}
  const inside={localName:'text',textContent:'地图',getBoundingClientRect:()=>box(22,45,32,16),getAttribute:()=>null}
  viewer({localName:'svg',viewBox:{baseVal:{width:720,height:360}},getBoundingClientRect:()=>box(0,0,720,360),children:[inside,{getBoundingClientRect:()=>box(400,300,10,10),get textContent(){throw Error()}}]})
  assert.match((await captureRegion(rect)).context,/地图局部重绘/)
  assert.ok(calls.some(([k,v])=>k==='fillText' && v==='地图'))
  assert.ok(calls.some(c=>c[0]==='clip'))
})
test('iframe reports screenshot guidance, canvas security errors stay private',async t=>{
  const {el,canvas}=fixture(t)
  el.closest=s=>s.includes('iframe') ? el : null
  const r=await captureRegion(rect)
  assert.equal(r.image,null); assert.match(r.context,/网页.*截图/)
  el.closest=()=>null
  canvas.toDataURL=()=>{throw Error('private')}
  const failed=await captureRegion(rect)
  assert.equal(failed.image,null); assert.doesNotMatch(failed.context,/private/)
})
