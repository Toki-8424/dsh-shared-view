// Run with node docs/check-batch.mjs. No browser, network, audio or model calls.
import assert from 'node:assert/strict'
import {createRoom} from '../core.js'

let hooks
const requests=[]
const dialog=callbacks=>{
  hooks=callbacks
  return {async send(request){requests.push(request)},dispose(){}}
}
const capture=async rect=>({
  layer:rect.w?'弹窗':'弹窗内菜单',control:rect.w?'区域':'按钮',name:rect.w?'导出':'确认',
  context:'示意重绘',image:'data:image/png;base64,AA==',anchor:{private:'never-serialize'}
})
const room=createRoom(dialog,capture,null,'local-test')
const screen={width:800,height:600}
for(let i=1;i<=10;i++){
  room.setView({sourceId:2*i,label:'示意图'})
  for(const rect of [{x:10,y:15,w:200,h:160},{x:45,y:60,w:0,h:0}]){
    const ratio={x:rect.x/800,y:rect.y/600,w:rect.w/800,h:rect.h/600}
    await room.add(rect,screen,'共享视窗',null,ratio)
  }
  const [parent,child]=room.get().rows
  room.update(child.id,{parentId:parent.id,note:'这里能再宽一点吗？'})
  await room.send()
  const request=requests.at(-1)
  assert.ok(!request.text.includes('never-serialize'))
  assert.match(request.text,/导出.*弹窗内菜单.*确认/)
  assert.equal(request.images.length,2)
  assert.equal(room.get().rows.length,0)
  hooks.onReply({id:request.id,text:'【02】在菜单里\n【01】在弹窗里',done:true})
  const history=room.get().history.at(-1)
  assert.equal(history.batch,2*i-1)
  room.setView({sourceId:2*i+1,label:'unrelated.invalid',context:'https://unrelated.invalid:1234'})
  room.patch({reference:{batch:history.batch,number:'02',path:history.rows[1].path},question:'是哪一层？'})
  await room.send()
  const follow=requests.at(-1)
  assert.ok(follow.text.includes(`第 ${history.batch} 批【02】`))
  assert.ok(!follow.text.includes('unrelated.invalid'))
  assert.equal(follow.images.length,0)
  hooks.onReply({id:request.id,text:'late',done:true})
  assert.equal(room.get().busy,true)
  hooks.onReply({id:follow.id,text:'菜单',done:true})
  assert.equal(room.get().reference,null)
}
assert.equal(requests.length,20)
const first=room.get().history[0]
for(const stage of [...room.stages,...room.stages.slice().reverse()]){
  room.assess(first.id,1,stage)
  const history=room.get().history
  assert.equal(history[0].rows[1].stage,stage)
  assert.equal(history[0].rows[0].stage,'待讨论')
  assert.equal(history[2].rows[1].stage,'待讨论')
}
room.patch({question:'keep in the editor'})
room.setView({sourceId:99,comparison:true})
await room.send()
assert.equal(requests.length,20)
assert.equal(room.get().question,'keep in the editor')
room.dispose()
console.log('10 batches and 10 targeted follow-ups passed')
