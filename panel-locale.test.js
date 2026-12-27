import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Exercise the shipped bundle's strings and slot wiring without a browser.
// UI interaction, measurements and effects require separate desktop checks.
for (const [lang,title,entry] of [['zh','共享视窗','标注'],['en','Shared view','Annotate']]) {
  test(`built panel and tab resolve the ${lang} locale`,()=>{
    let bundle,labels,tabSpec
    const slots={}
    const react={
      createElement:(tag,props,...children)=>({tag,props:props||{},children}),
      useRef:current=>({current}),useState:initial=>[initial,()=>{}],useEffect(){},useLayoutEffect(){},
      useSyncExternalStore:(_,snapshot)=>snapshot()
    }
    const ctx={effect:f=>f(),locale:{register:(_,dict)=>{labels=dict[lang]},bind:()=>key=>labels[key]},
      sidebarRightTabs:{register:spec=>{tabSpec=spec},guide:()=>[]},
      slots:{inject:(_,f)=>f(),register:(spec,render)=>{slots[spec.name]=render}}}
    runInNewContext(readFileSync(new URL('client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:m=>{bundle=m}}}})
    bundle.factory(()=>react).apply(ctx)
    assert.equal(tabSpec.title(),title)
    assert.equal(tabSpec.guide[0].description(),labels.description)
    const header=slots['conversation.session.header.utilities']({sessionId:'demo',useProjection:()=>null})
    assert.equal(header.props['aria-label'],entry)
    const panel=slots['sidebar.right.pane.tab']({sessionId:'demo',useTabInfo:()=>({tab:{visible:true}})})
    assert.equal(panel.props['aria-label'],title)
    const nodes=[]
    function collect(n){
      if(Array.isArray(n))return n.forEach(collect)
      if(n&&n.tag){nodes.push(n);n.children.forEach(collect)}
    }
    collect(panel)
    const send=nodes.find(n=>n.props.className==='sv-send')
    assert.ok(send.props.disabled)
    assert.ok(nodes.some(n=>n.tag==='textarea'&&n.props.value===''))
    if(lang==='en')assert.doesNotMatch(send.props['aria-label'],/\p{Script=Han}/u)
  })
}
