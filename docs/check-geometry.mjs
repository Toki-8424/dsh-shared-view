import assert from 'node:assert/strict'
import {imageLocation,projectRow,parentsFor,batchFor} from '../core.js'
let count=0,worst=0
for(const [width,height] of [[4000,800],[800,4000],[1024,1024],[1919,1080]])for(const pw of [241,279,380,721])for(const ph of [176,270,500])for(const scale of [1,1.5,3]){
 const size={width,height},stage={left:4,top:7,right:4+pw,bottom:7+ph},plane={x:4+pw*(1-scale)/2,y:7+ph*(1-scale)/2,width:pw*scale,height:ph*scale}
 const fit=Math.min(pw/width,ph/height)*scale
 const rect={x:4+pw/2-5,y:7+ph/2-5,w:10,h:10}
 const pos=imageLocation(rect,plane,stage,size);assert.ok(pos)
 assert.ok(Math.abs(pos.pixels.x-(width/2-5/fit))<1e-7)
 assert.ok(Math.abs(pos.pixels.y-(height/2-5/fit))<1e-7)
 const row={...pos,rect,source:'共享视窗',sourceId:4,id:1,layer:'弹窗',control:'区域',name:'导出'}
 assert.equal(projectRow(row,plane,5),null)
 for(const [w,h] of [[279,186],[279,500],[420,283],[1600,320]]){
  const p=projectRow(row,{x:1,y:3,width:w,height:h},4).rect
  worst=Math.max(worst,Math.abs(p.x+p.w/2-1-w/2),Math.abs(p.y+p.h/2-3-h/2),Math.abs(p.w-10*Math.min(w/width,h/height)/fit));count++
 }
 const child={...row,id:2,layer:'菜单',control:'按钮',name:'确认',parentId:1,pixels:{...pos.pixels,x:width/2,y:height/2,w:0,h:0}}
 assert.deepEqual(parentsFor([row,child],child),[row]);assert.deepEqual(parentsFor([row,child],{...child,sourceId:5}),[])
 const info=JSON.parse(batchFor([row,child],'',{}).text.split('【02】').at(-1));assert.equal(info.parent,1);assert.match(info.path,/导出.*菜单.*确认/)
}
assert.ok(worst<1e-7);console.log({count,worst})
