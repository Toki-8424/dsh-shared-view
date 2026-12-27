import {createRequire} from 'node:module'
import {join} from 'node:path'
import {checkedCommand,foldCommands} from './commands.js'

export const inject=['tools','sessionProjections']
export async function apply(ctx) {
  const anchor=process.env.DSH_INSTALL_DIR || (process.resourcesPath && join(process.resourcesPath,'app.asar','dsh'))
  const {z}=createRequire(anchor ? join(anchor,'package.json') : import.meta.url)('zod')
  const cmd=z.object({id:z.string(),at:z.number(),action:z.enum(['open','mark','pan','zoom','reset']),url:z.string().optional(),text:z.string().optional(),
    x:z.number().optional(),y:z.number().optional(),w:z.number().optional(),h:z.number().optional(),scale:z.number().optional()})
  const stateSchema=z.object({inherited:z.number(),commands:z.array(cmd)})
  await ctx.sessionProjections.register({key:'sharedViewV1',stateVersion:1,stateSchema,
    init:(_header,inherited)=>({inherited,commands:[]}),apply:foldCommands,
    wire:{viewSchema:stateSchema,view:state=>state,summary:false}})
  ctx.tools.register({name:'shared_view',host:'independent',
    description:'请当前会话的共享视窗显示预览、标注、缩放或平移。用户可以接管，网址需用户确认。只返回展示请求已提交，不代表已显示。不能点击网页或读取屏幕。',
    parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
      action:{type:'string',enum:['open','mark','zoom','pan','reset']},
      url:{type:'string',description:'open 网页使用不含凭据和参数的 HTTP(S) 地址，省略时显示离线示意地图。'},
      x:{type:'number',description:'0–1，标注左上角或平移目标中心横坐标'},y:{type:'number',description:'0–1，纵坐标'},
      w:{type:'number',description:'0–1，框宽'},h:{type:'number',description:'0–1，框高'},scale:{type:'number',description:'0.25–8 缩放倍数'},text:{type:'string',description:'简短标注'}
    }},
    async execute(args,exec){
      if (!exec.agent?.id) throw Error('需要当前会话')
      checkedCommand(args)
      return exec.callId
    },
    output:{schema:{type:'string'},render:()=>[{type:'text',text:'已提交共享视窗展示请求，实际显示取决于用户接管状态和网页权限。'}],
      presentationMeta:(args,id)=>({sharedViewV1:{...checkedCommand(args),id}})}
  })
}
