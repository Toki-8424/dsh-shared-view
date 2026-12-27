import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const manifest=JSON.parse(read('package.json'))
test('安装清单、补丁、图标、双语名称和导出路径',()=>{
  for(const file of manifest.files.flatMap(glob=>glob.includes('*')?['locale/zh.json','locale/en.json']:[glob])){
    assert.ok(statSync(new URL(file,import.meta.url)).size>0)
  }
  for(const lng of ['zh','en'])assert.ok(JSON.parse(read(`locale/${lng}.json`)).meta.title)
  assert.ok(read('cordis.patch.yml').includes(manifest.name))
  assert.ok(read(manifest.exports['./icon']).startsWith('<svg'))
  assert.ok(!manifest.scripts&&!manifest.dependencies)
})
test('编译后模块注册、释放、再注册，不重复占用命名空间或卡片',()=>{
  const active=new Set(),cleanups=[]
  function own(key){assert.ok(!active.has(key),key);active.add(key);return ()=>active.delete(key)}
  const ctx={effect:cb=>cleanups.push(cb()),locale:{register(ns,dict){assert.ok(dict.zh&&dict.en);return own(ns)},bind:()=>k=>k},
    sidebarRightTabs:{register(spec){assert.equal(spec.guide[0].order,19);return own(spec.id)}},
    slots:{inject:(name,cb)=>cleanups.push(cb()),register:(spec,component)=>{assert.equal(typeof component,'function');return own(spec.name)}}}
  for(let n=0;n<2;n++){
    let mod
    runInNewContext(read(manifest.exports['./client']),{window:{__ModuleLoader__:{load:m=>mod=m}}})
    assert.equal(mod.id,manifest.name)
    const plugin=mod.factory(name=>{assert.equal(name,'react');return {createElement:()=>null}})
    plugin.apply(ctx)
    assert.equal(active.size,6);assert.ok(active.has('sidebar.right.pane.tab'))
    while(cleanups.length)cleanups.pop()()
    assert.equal(active.size,0)
  }
})
