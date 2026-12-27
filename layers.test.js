import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoom,imageLocation,projectRow,parentsFor,rowPath,splitReply} from './core.js'
import {replyParts,sourceWarning,badgePosition} from './ui.js'

const plane={x:-50,y:40,width:600,height:600}
const stage={left:10,top:40,right:480,bottom:600}
const size={width:1200,height:600}
test('两排十个紧邻小框，编号互相避让且保持舞台内，顶部空间不足时改放下方',()=>{
  const bounds={left:0,top:0,right:291,bottom:242},placed=[]
  const regions=[37,136].flatMap(y=>Array.from({length:5},(_,i)=>({x:19+52*i,y,w:40,h:32})))
  for(const rect of regions){
    const p=badgePosition(rect,bounds,placed,regions)
    assert.ok(regions.every(b=>p.x+12<b.x||p.x-12>b.x+b.w||p.y+12<b.y||p.y-12>b.y+b.h))
    assert.ok(p.x>=13&&p.x<=278&&p.y>=13&&p.y<=229)
    assert.ok(placed.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=26))
    placed.push(p)
  }
  assert.equal(placed[1].y,22);assert.equal(placed[6].y,121)
  assert.deepEqual(badgePosition({x:71,y:3,w:40,h:32},bounds,[{x:56,y:19}]),{x:91,y:50})
})
test('舞台外整框及编号消失，部分进入和边缘点仍显示',()=>{
  const bounds={left:0,top:0,right:300,bottom:200}
  for(const [x,y] of [[-300,100],[300,10],[120,-20],[200,200]])assert.equal(badgePosition({x,y,w:20,h:20},bounds),null)
  assert.ok(badgePosition({x:-19,y:100,w:20,h:20},bounds));assert.ok(badgePosition({x:0,y:0,w:0,h:0},bounds))
})
test('退出标注并关闭弹窗后直接发送，未等观察器也按历史位置提交',async()=>{
  const sent=[],node={isConnected:true}
  const room=createRoom(()=>({send:req=>sent.push(req)}),async()=>({image:'png',anchor:new WeakRef(node),layer:'弹窗'}))
  room.patch({marking:true});await room.add({x:20,y:40,w:5,h:5},{width:300,height:200},'DSH 页面')
  room.patch({marking:false});node.isConnected=false;await room.send()
  assert.match(sent[0].text,/历史位置/);assert.equal(room.get().history[0].rows[0].historical,true)
})
test('小框编号避开按钮，舞台左边不足时换右边；大框位置不变',()=>{
  const bounds={left:200,right:600,top:100,bottom:400}
  assert.deepEqual(badgePosition({x:300,y:160,w:60,h:28},bounds),{x:285,y:174})
  assert.deepEqual(badgePosition({x:202,y:100,w:42,h:20},bounds),{x:259,y:113})
  assert.deepEqual(badgePosition({x:300,y:160,w:70,h:36},bounds),{x:312,y:160})
  assert.deepEqual(badgePosition({x:202,y:160,w:396,h:30},bounds),{x:400,y:145})
})
test('contain 原图坐标排除留白，横纵切换和裁剪后的重投影正确',()=>{
  const loc=imageLocation({x:100,y:220,w:300,h:120},plane,stage,size)
  assert.deepEqual(loc.pixels,{...size,x:300,y:60,w:600,h:240})
  const item={...loc,source:'共享视窗',sourceId:1}
  assert.deepEqual(projectRow(item,{x:10,y:0,width:1600,height:400},1).rect,{x:610,y:40,w:400,h:160})
  assert.equal(projectRow(item,plane,2),null)
  for(const rect of [{x:100,y:180,w:10,h:30},{x:100,y:490,w:0,h:0},{x:2,y:200,w:10,h:10},{x:450,y:200,w:60,h:30}])assert.equal(imageLocation(rect,plane,stage,size),null)
  assert.equal(imageLocation({x:20,y:200,w:1,h:1},plane,stage,{width:0,height:0}),null)
})

function fixture(){
  const sent=[];let hooks
  const room=createRoom(cb=>{hooks=cb;return {send:q=>sent.push(q)}},async()=>({image:'png',control:'按钮',name:'确认',layer:'弹窗内菜单'}))
  const add=async(i,sourceId=1)=>{
    room.setView({sourceId,label:'本机图片'})
    const rect={x:100+i,y:220+i,w:300-2*i,h:120-2*i}
    const {ratio,pixels}=imageLocation(rect,plane,stage,size)
    await room.add(rect,{width:900,height:600},'共享视窗',null,ratio,pixels)
  }
  return {room,add,sent,reply:text=>hooks.onReply({id:sent.at(-1).id,text,done:true})}
}
test('弹窗退出隐藏命中的旧标记，页面标记和历史草稿保持',async()=>{
  const {room}=fixture()
  for(const x of [30,80])await room.add({x,y:10,w:0,h:0},{width:200,height:100},'DSH 页面')
  room.invalidatePositions(r=>r.rect.x===80)
  const [page,popup]=room.get().rows
  assert.equal(projectRow(page),page);assert.equal(projectRow(popup),null);assert.equal(popup.image,'png')
  assert.equal(popup.layer,'弹窗内菜单')
})
test('无法采集的网页不假设层级为页面，允许手选',async()=>{
  const room=createRoom(null,async()=>({image:null,context:'请粘贴截图'}))
  room.setView({sourceId:12,web:true});await room.add({x:5,y:5,w:0,h:0},{width:10,height:10},'共享视窗')
  assert.equal(room.get().rows[0].layer,'手选层级');room.update(1,{layer:'弹窗内菜单'});assert.equal(room.get().rows[0].layer,'弹窗内菜单')
})
test('混图模式拒绝标注、发送和恢复共享，退出后旧图按历史位置保留',async()=>{
  const {room,add,sent}=fixture();await add(0);room.patch({marking:true});room.takeover()
  room.setView({comparison:true,sourceId:2});room.resume();assert.equal(room.get().paused,true);assert.equal(room.get().marking,false)
  await room.add({x:1,y:1,w:0,h:0},stage,'共享视窗');await room.send();assert.equal(room.get().rows.length,1);assert.equal(sent.length,0)
  room.setView({sourceId:3,side:'B'});await room.add({x:1,y:1,w:0,h:0},stage,'共享视窗');await room.send()
  assert.match(sent[0].text,/历史位置/);assert.match(sent[0].text,/"side":"B"/);assert.deepEqual(sent[0].images,['png','png'])
})
test('人工验收逐条、逐批独立可回退，不受模型回执覆盖，不进入请求',async()=>{
  const {room,add,sent,reply}=fixture();await add(0);await add(10);await room.send()
  const status=()=>room.get().history.flatMap(b=>b.rows.map(r=>r.stage))
  const id=room.get().history[0].id
  for(const stage of room.stages){room.assess(id,0,stage);assert.deepEqual(status(),[stage,'待讨论'])}
  reply('【01】回复');assert.equal(status()[0],'已完成');await add(0);await room.send()
  room.assess(id,0,'修改中');room.assess(id,1,'无效');assert.deepEqual(status(),['修改中','待讨论','待讨论'])
  assert.doesNotMatch(JSON.stringify(sent),/已完成|待讨论|修改中/)
})
test('父框按同源空间包含筛选，拒绝循环和异源，撤销删除不重绑',async()=>{
  const {room,add}=fixture()
  await add(0);await add(10);await add(20);await add(30,2)
  const rows=()=>room.get().rows
  assert.deepEqual(parentsFor(rows(),rows()[2]).map(p=>p.id),[1,2]);assert.deepEqual(parentsFor(rows(),rows()[3]),[])
  room.update(2,{parentId:1});room.update(3,{parentId:2});room.update(1,{parentId:3});room.update(4,{parentId:2})
  assert.equal(rows()[0].parentId,undefined);assert.equal(rows()[3].parentId,undefined)
  assert.equal(rowPath(rows(),rows()[2]).split(' › ').length,3)
  room.undo();room.undo();room.remove(2);room.redo();room.redo();assert.equal(rows()[1].parentId,null)
  assert.equal(rows()[1].image,'png');assert.equal(rows()[1].name,'确认')
})
test('AI 收到原图位置、父框编号和嵌套路径，跨批追问保持原编号',async()=>{
  const {room,add,sent,reply}=fixture();await add(0);await add(10)
  room.update(1,{layer:'弹窗',control:'区域',name:'设置'});room.update(2,{parentId:1})
  await room.send();const line=sent[0].text.split('\n').find(l=>l.startsWith('【02】'))
  const payload=JSON.parse(line.slice(4));assert.equal(payload.parent,1);assert.equal(payload.image,2)
  assert.equal(payload.originalPixels.x,320);assert.equal(payload.path,'弹窗 · 区域 · 设置 › 弹窗内菜单 · 按钮 · 确认')
  reply('说明\n【02】第二\n**【01】**第一\n【99】其他')
  const {replies,other}=replyParts(room.get().history[0],splitReply)
  assert.match(replies[0][0],/第一/);assert.match(replies[1][0],/第二/);assert.deepEqual(other,['说明','【99】其他'])
  await add(0);await room.send();reply('【01】新一批')
  room.setView({sourceId:22222,label:'private.invalid:8443',context:'https://private.invalid:8443 · 缩放 125%',x:.19283,y:.81726})
  room.patch({question:'再说一次',reference:{batch:1,number:'02',path:payload.path}})
  assert.equal(sourceWarning(room.get()),'');await room.send()
  assert.doesNotMatch(sent[2].text,/private|8443|当前视图|19283|81726|22222|125%/)
  assert.match(sent[2].text,/追问指向第 1 批【02】/);assert.deepEqual(sent[2].images,[]);assert.equal(room.get().reference,null)
  assert.equal(room.get().history[2].reference.batch,1)
})
test('页面失效和已换图标注在发送正文与历史回执同时注明，当前画面不误报',async()=>{
  const {room,add,sent}=fixture()
  await room.add({x:1,y:1,w:0,h:0},{width:900,height:600},'DSH 页面')
  room.invalidatePositions();await add(0,1);await add(0,2);await room.send()
  const positions=sent[0].text.split('\n').filter(line=>line.startsWith('【')).map(line=>JSON.parse(line.slice(4)).position)
  assert.deepEqual(positions.map(p=>p.includes('历史位置')),[true,true,false])
  assert.deepEqual(room.get().history[0].rows.map(r=>r.historical),[true,true,false])
})
