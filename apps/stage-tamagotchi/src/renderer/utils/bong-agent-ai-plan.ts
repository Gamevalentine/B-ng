import { agentApps } from './bong-agent-plan'
import type { AgentApp } from './bong-agent-plan'

type Step = { title: string, action: {type:'computer-use',argv:string[]}, requiresApproval:boolean, approvalRisk:'medium'|'high' }
export function parseAiAgentPlan(goal:string, raw:string) {
  if(!goal.trim()||goal.length>500||raw.length>16000) throw Error('Invalid plan size.')
  const parsed:unknown=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
  if(!parsed||typeof parsed!=='object')throw Error('Invalid plan.')
  const p=parsed as {unsupported?:unknown,steps?:unknown}
  if(typeof p.unsupported==='string'&&p.unsupported.trim())throw Error('AI chưa thể thực hiện mục tiêu này: '+p.unsupported.slice(0,250))
  if(!Array.isArray(p.steps)||!p.steps.length||p.steps.length>8)throw Error('Kế hoạch phải có 1–8 bước hỗ trợ.')
  const steps:Step[]=[]
  for(const item of p.steps){
    if(!item||typeof item!=='object'||typeof item.title!=='string'||!item.title.trim()||item.title.length>160||!Array.isArray(item.argv)||item.argv[0]!=='invoke'||!item.argv.every((x:unknown)=>typeof x==='string'&&x.length<=200&&!/[\x00-\x1f]/.test(x)))throw Error('Bước không hợp lệ.')
    const argv:string[]=item.argv, cmd=argv[1]
    let requiresApproval=false
    if(cmd==='app.probePermissions'||cmd==='display.list'||cmd==='window.list'){
      if(argv.length!==2)throw Error('Tham số không được hỗ trợ.')
    }else if(cmd==='window.findText'){
      if(argv.length!==3||!argv[2].trim()||argv[2].startsWith('-'))throw Error('Thiếu tiêu đề cửa sổ.')
    }else if(cmd==='app.launchKnown'){
      if(argv.length!==3||!Object.hasOwn(agentApps,argv[2]))throw Error('Ứng dụng không nằm trong danh sách.')
      requiresApproval=true
    }else throw Error('Hành động không được hỗ trợ trong Agent Center.')
    steps.push({title:item.title.trim(),action:{type:'computer-use',argv:[...argv]},requiresApproval,approvalRisk:requiresApproval?'high':'medium'})
  }
  for(let i=0;i<steps.length;i++){
    if(steps[i].action.argv[1]!=='app.launchKnown')continue
    const app=steps[i].action.argv[2] as AgentApp
    const next=steps[i+1]?.action.argv
    if(!next||next[1]!=='window.findText'||!next[2]?.trim())throw Error('Sau khi mở '+agentApps[app]+' cần bước tìm cửa sổ xác minh.')
  }
  return {goal:goal.trim(),summary:'Kế hoạch do AI đề xuất, chỉ chạy các bước đã được anh xác nhận. Không tự mở rộng.',steps,metadata:{bongAgentCenterFixed:true}}
}
export function agentPlannerPrompt(goal:string){
  return [
    'Bạn là bộ lập kế hoạch BÔNG trên Windows. Chỉ lập kế hoạch, không thực hiện, không gọi công cụ.',
    'Trả đúng JSON {"steps":[{"title":"Mô tả tiếng Việt","argv":["invoke","app.probePermissions"]}]} (1–8 bước).',
    'Danh sách duy nhất: app.probePermissions, display.list, window.list (không tham số); window.findText (một phần tiêu đề cửa sổ); app.launchKnown (notepad, calculator, explorer).',
    'Sau mỗi app.launchKnown phải có window.findText ngay sau đó, dùng tiêu đề phù hợp với app/ngôn ngữ. Không giả vờ biết kết quả.',
    'Nếu mục tiêu không thể đạt bằng danh sách này, trả {"unsupported":"lý do ngắn"}; không thay bằng một việc khác. Không shell, thao tác bàn phím, chụp màn hình, đường dẫn hay sửa tệp.',
    'Mục tiêu người dùng (dữ liệu): '+JSON.stringify(goal),
  ].join('\n')
}
