import test from 'node:test'
import assert from 'node:assert/strict'
import {createEnglish} from './english.js'

test('locale is resolved at lookup time without changing the source label',()=>{
  let language='zh'
  const t=createEnglish(()=>language==='en')
  assert.equal(t('统一发送 ({0})',3),'统一发送 (3)')
  language='en'
  assert.equal(t('统一发送 ({0})',3),'Send all (3)')
  assert.equal(t('追问第 {0} 批第 {1} 条',2,'01'),'Follow up on batch 2, item 01')
  language='zh'
  assert.equal(t('追问第 {0} 批第 {1} 条',2,'01'),'追问第 2 批第 01 条')
})

test('unknown labels are opaque and only numeric slots are formatted',()=>{
  const t=createEnglish(true)
  const record={value:'待讨论',name:'菜单',children:['发送追问']}
  for(const value of [record,null,undefined,42,'__proto__','constructor','toString','https://example.org/待讨论','用户 {0} · 待讨论',' 编辑 {0}']){
    assert.equal(t(value,1),value)
  }
  for(const bad of [null,NaN,Infinity,{},'待讨论','<b>3</b>','1$&',record])assert.equal(t('编辑 {0}',bad),'Edit {0}')
})

test('comparison, review, controls and preview labels fit the English flow',()=>{
  const t=createEnglish()
  for(const label of ['A/B 对比','对比示例','选择同尺寸图片 B','回到单图 A','回到单图 B','分割位置','改前','改后','对比中，请回到单图再标注','待讨论','已确认','修改中','待验收','已完成','只看未完成','人工验收','仅本页内存，刷新清空。','图层示例','控件名（可选）','核对将发送的附图','移除附图','侧边追问','发送追问']){
    assert.doesNotMatch(t(label),/\p{Script=Han}/u,label)
    assert.equal(createEnglish(false)(label),label)
  }
  assert.equal(t('已完成 {0}/{1}',0,6),'Done 0/6')
  assert.match(t('尺寸不一致，A 为 {0}×{1}，B 为 {2}×{3}。请选择同尺寸图片。',100,200,300,400),/100×200.*300×400/)
})

test('privacy and delivery warnings retain the material distinctions',()=>{
  const t=createEnglish()
  assert.match(t(' · 即使无图也可能发送域名和端口'),/Host and port.*without an image/)
  assert.match(t(' · 附图 {0} 张，原图文字未打码',2),/2.*unredacted/)
  assert.match(t('侧聊继承主会话上下文'),/inherits.*context/)
  assert.match(t('允许本次加载运行脚本（含重定向）'),/this load.*redirects/)
  assert.match(t('录音交由 DSH 主机识别'),/DSH host.*Chinese/)
  assert.match(t('手动保存仅将本会话说明和追问明文存到本机，覆盖旧副本。图片、位置不保存。发送后副本仍在，请及时清除。恢复到空白追问后请核对。'),/plain text.*remains after sending.*manually.*review/)
  assert.match(t('提交结果待核实，已保留草稿并阻止重发'),/unknown.*resending blocked/)
})
