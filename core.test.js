import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRoom,region,batchFor,projectRow,splitReply} from './core.js'
import {checkedCommand,foldCommands} from './commands.js'
import {attachmentPreview,panelShortcut,sourceWarning} from './ui.js'

const pt={x:30,y:60,w:0,h:0},screen={width:900,height:800}
const shot=async()=>({label:'按钮',context:'布局示意',image:'data:image/png;base64,AAAA'})
test('移除图片和仅追问仍提示发送来源域名端口',async()=>{
  const {room}=setup();room.setView({label:'localhost:5173',context:'http://localhost:5173 · 缩放 100%'})
  await room.add(pt,screen,'共享视窗');room.update(1,{image:null,context:'已移除附图'})
  room.setView({label:'本机图片',context:'本机图片'})
  assert.match(sourceWarning(room.get()),/域名和端口/)
  const batch=batchFor(room.get().rows);assert.deepEqual(batch.images,[]);assert.match(batch.text,/localhost:5173/)
  room.remove(1);assert.equal(sourceWarning(room.get()),'')
  room.patch({question:'这里呢？'});room.setView({context:'https://example.org:8443 · 缩放 100%'})
  assert.match(sourceWarning(room.get()),/域名和端口/)
})
function drafts(){
  const data=new Map(),sent=[]
  const db={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
  const open=id=>createRoom(()=>({send:req=>sent.push(req)}),shot,null,id,()=>db)
  return {data,db,open,sent}
}
test('仅手动存文字，跨实例按会话恢复，核对前禁止发送，清除不动编辑区',async()=>{
  const {data,open,sent}=drafts(),a=open('a')
  a.setView({sourceId:3,label:'private.example',context:'private'})
  await a.add(pt,screen,'共享视窗');a.update(1,{note:'第一条'});a.patch({question:'问题'})
  assert.equal(data.size,0);a.localDraft('save');a.dispose()
  assert.deepEqual([...data.values()],['【01】第一条\n问题'])
  const b=open('b');b.localDraft('restore');assert.equal(b.get().question,'')
  b.patch({question:'其他'});b.localDraft('save')
  const c=open('a');c.localDraft('restore');assert.equal(c.get().rows.length,0);assert.ok(c.get().review)
  c.localDraft('clear');assert.deepEqual([...data.values()],['其他']);await c.send();assert.equal(sent.length,0)
  c.patch({review:'checked'});await c.send();assert.match(sent[0].text,/第一条\n问题/);assert.deepEqual(sent[0].images,[]);assert.equal(c.get().review,false)
})
test('草稿拒绝空白、超长和覆盖编辑区，存储拒绝不丢文字',()=>{
  const {data,db,open}=drafts(),a=open('a')
  a.localDraft('save');assert.equal(data.size,0)
  a.patch({question:'已存'});a.localDraft('save');a.patch({question:'编辑中'});a.localDraft('restore')
  assert.equal(a.get().question,'编辑中');a.patch({question:'a'.repeat(64001)});a.localDraft('save')
  assert.deepEqual([...data.values()],['已存'])
  db.setItem=()=>{throw Error('quota')};a.patch({question:'新文字'});a.localDraft('save');assert.match(a.get().status,/空间不足/)
  assert.equal(a.get().question,'新文字');a.patch({uncertain:true});a.localDraft('clear');assert.equal(data.size,1)
})
test('撤销重做保留附图与说明，旧屏幕定位失效，新标注截断重做',async()=>{
  const {room,add,sent}=setup();await add();await add();room.update(1,{note:'第一条'})
  room.undo();room.undo();room.invalidatePositions();room.redo();assert.equal(room.get().rows[0].note,'第一条')
  assert.equal(projectRow(room.get().rows[0]),null);assert.ok(room.get().rows[0].image)
  await add();room.redo();assert.deepEqual(room.get().rows.map(r=>r.id),[1,3])
  room.undo();await room.send();assert.equal(sent[0].images.length,1);room.redo();assert.equal(room.get().rows.length,0)
})
test('取图未结束和回执不明时撤销无效',async()=>{
  const {room,add}=setup();const p=add();room.undo();assert.equal(room.get().rows.length,1);await p
  room.patch({uncertain:true});room.undo();assert.equal(room.get().rows.length,1)
})
test('面板快捷键保留编辑区原生撤销，隐藏、输入法、连按均不触发',()=>{
  const log=[],room={get:()=>({marking:true}),send:()=>log.push('send'),undo:()=>log.push('undo'),redo:()=>log.push('redo')}
  function key(key,editable=false,extra={},visible=true){
    const target={matches:()=>editable,closest:selector=>selector==='dialog[open]'?false:editable};panelShortcut({key,target,metaKey:true,preventDefault(){},stopPropagation(){},...extra},room,visible)
  }
  key('z',true);key('Enter',true,{repeat:true});key('Enter',true,{nativeEvent:{isComposing:true}});key('z',false,{},false);key('Enter');assert.deepEqual(log,[])
  key('z');key('Z',false,{shiftKey:true});key('Enter',true,{metaKey:false,ctrlKey:true});assert.deepEqual(log,['undo','redo','send'])
})
test('附图使用原生按钮与模态框，展开、关闭核对同一份待发数据',()=>{
  const image='data:image/png;base64,AAAA',h=(tag,props,...children)=>({tag,props,children})
  let open=false
  const ref={current:{showModal(){open=true},close(){open=false}}}
  const [trigger,dialog]=attachmentPreview(h,ref,image).children
  assert.equal(trigger.tag,'button');assert.equal(dialog.tag,'dialog');assert.equal(dialog.props.ref,ref)
  trigger.props.onClick();assert.ok(open);assert.equal(dialog.children[1].children[0].props.src,image)
  const close=dialog.children[0].children[1];assert.equal(close.tag,'button');close.props.onClick();assert.ok(!open)
})
function setup(send=async()=>{},capture=shot,makeVoice){
  const hooks={},sent=[]
  const room=createRoom(cb=>{
    Object.assign(hooks,cb)
    return {async send(req){sent.push(req);await send(req)},dispose(){}}
  },capture,makeVoice)
  return {room,hooks,sent,add:()=>room.add(pt,screen,'DSH 页面')}
}
test('点选容忍轻微抖动，反向拖框和细线保留可见区域',()=>{
  assert.deepEqual(region(pt,{x:34,y:59}),pt)
  assert.deepEqual(region(pt,{x:1,y:4}),{x:1,y:4,w:29,h:56})
  assert.equal(region(pt,{x:30,y:0}).w,1)
})
test('连续画两条、第一条取图迟到，说明、编号、附图一一对应',async()=>{
  const promises=[]
  const {room,add,sent}=setup(undefined,()=>new Promise(resolve=>promises.push(resolve)))
  const first=add();room.update(1,{note:'第一条'})
  const second=add();room.update(2,{note:'第二条'})
  assert.equal(room.get().selected,2)
  promises[1]({label:'第二',image:'B'});await second;await room.send();assert.equal(sent.length,0)
  promises[0]({label:'第一',image:'A'});await first
  room.select(1);room.update(1,{note:'改写后'});room.patch({question:'追问'})
  await room.send();assert.deepEqual(sent[0].images,['A','B'])
  const lines=sent[0].text.split('\n').filter(x=>x.startsWith('【'))
  assert.deepEqual(lines.map(x=>x.slice(0,4)),['【01】','【02】'])
  assert.deepEqual(lines.map(x=>JSON.parse(x.slice(4)).note),['改写后','第二条'])
  assert.match(sent[0].text,/用户追问：追问/)
})
test('删除进行中的采集不会复活；无图时显式说明',async()=>{
  const {room,add}=setup(undefined,async()=>{throw Error()})
  const p=add();room.remove(1);await p;assert.equal(room.get().rows.length,0)
  await add();assert.match(batchFor(room.get().rows).text,/未附图/)
})
test('双击只提交一次，锁定发送中草稿，侧聊回复不清除下一批',async()=>{
  let resolve
  const {room,add,hooks,sent}=setup(()=>new Promise(r=>resolve=r))
  await add();const send=room.send();await room.send();await add();room.remove(1)
  assert.equal(sent.length,1);assert.equal(room.get().rows.length,1)
  resolve();await send;await add();await room.send();assert.equal(sent.length,1)
  hooks.onReply({id:sent[0].id,text:'【01】好了\n【02】收到',done:true})
  assert.equal(room.get().rows.length,1);assert.equal(splitReply(room.get().history[0].text).length,2)
})
test('明确失败保留草稿，允许再次提交',async()=>{
  const {room,add,sent}=setup(async()=>{throw Error('失败')})
  await add();await room.send();assert.equal(room.get().rows.length,1);await room.send();assert.equal(sent.length,2)
})
test('受理不明后禁止重发，等待迟到回执解除锁定',async()=>{
  const {room,add,hooks,sent}=setup(async()=>{throw Object.assign(Error(),{uncertain:true})})
  await add();await room.send();await room.send();assert.equal(sent.length,1);assert.equal(room.get().rows.length,1)
  hooks.onReply({id:'无关',done:true,text:'x'});assert.ok(room.get().uncertain)
  hooks.onReply({id:sent[0].id,done:true,text:'y'});assert.equal(room.get().uncertain,false);assert.equal(room.get().rows.length,0)
  await add();await room.send();assert.equal(sent.length,2)
})
test('两会话交错接收，接管后重复缩放不丢指令，换源后明确取消',()=>{
  const a=setup().room,b=setup().room
  const cmd={id:'one',action:'mark',x:.1,y:.1,at:Date.now()}
  a.setView({sourceId:1});a.takeover();a.command(cmd);a.takeover();a.command(cmd);assert.equal(a.get().waiting,1)
  assert.equal(b.get().command,undefined);a.resume();assert.equal(a.get().command.id,'one')
  a.takeover();a.command({...cmd,id:'two'});a.setView({sourceId:2});assert.equal(a.get().waiting,0);assert.match(a.get().status,/取消/);a.dispose()
})
test('接管 120 秒后恢复不会执行过期重置',t=>{
  const now=Date.now(),room=setup().room
  room.takeover();room.command({action:'reset',id:'old',at:now})
  t.mock.method(Date,'now',()=>now+120000);room.resume()
  assert.ok(!room.get().command);assert.match(room.get().status,/已过期/);room.dispose()
})
test('标记跟随视图缩放与平移，切源隐藏，过期屏幕坐标不回放',()=>{
  const row={source:'共享视窗',ratio:{x:.1,y:.2,w:.3,h:.4},sourceId:2,rect:pt}
  const plane={x:45,y:-10,width:500,height:200}
  assert.deepEqual(projectRow(row,plane,2).rect,{x:95,y:30,w:150,h:80})
  assert.equal(projectRow(row,plane,3),null);assert.equal(projectRow({source:'DSH 页面',stale:true}),null)
})
test('语音未结束时不会丢失结果，取消后迟到内容不写入',async()=>{
  let cb
  const {room,add}=setup(undefined,shot,()=>({start(hooks){cb=hooks},stop(){},abort(){}}))
  await add();room.dictate(1);assert.match(room.get().status,/DSH 主机/)
  room.select(null);await add();assert.equal(room.get().selected,1)
  cb.onText('已识别');cb.onEnd();assert.equal(room.get().rows[0].note,'已识别')
  room.dictate(1);room.stop();cb.onText('迟到');assert.equal(room.get().rows[0].note,'已识别')
})
test('拒绝危险或带查询参数的网址，只消费匹配的本会话工具结果',()=>{
  for(const url of ['javascript:alert(0)','https://example.org/?a=1','https://user@example.org'])assert.throws(()=>checkedCommand({action:'open',url}))
  const item={action:'open',id:'id'},state={inherited:5,commands:[]},event={type:'tool/result',seq:4,time:123,data:{meta:{sharedViewV1:item},message:{toolCallId:'id'}}}
  assert.equal(foldCommands(state,event),state);event.seq=5;assert.deepEqual(foldCommands(state,event).commands,[{...item,at:123}])
  event.data.message.isError=true;assert.equal(foldCommands(state,event),state)
})
