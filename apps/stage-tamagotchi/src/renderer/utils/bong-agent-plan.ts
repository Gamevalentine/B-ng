import type { CompanionWorkflow } from '@proj-airi/stage-ui/stores/character/notebook'

export type AgentTemplate = 'check' | 'find' | 'launch'
export type AgentApp = 'notepad' | 'calculator' | 'explorer'
export const agentApps = { notepad: 'Notepad', calculator: 'Calculator', explorer: 'File Explorer' } as const
type Step = { title: string, action: { type: 'computer-use', argv: string[] }, requiresApproval: boolean, approvalRisk: 'medium' | 'high' }
export function buildAgentPlan(input: { goal: string, template: AgentTemplate, app: AgentApp, query: string }) {
  const goal = input.goal.trim()
  if (!goal || goal.length > 500) throw new Error('Nhập mục tiêu từ 1 đến 500 ký tự.')
  const query = input.query.trim()
  const read = (title: string, ...args: string[]): Step => ({ title, action: { type: 'computer-use', argv: ['invoke', ...args] }, requiresApproval: false, approvalRisk: 'medium' })
  const steps: Step[] = [read('Kiểm tra quyền Windows', 'app.probePermissions')]
  if (input.template === 'launch') {
    if (!Object.hasOwn(agentApps, input.app)) throw new Error('Ứng dụng không được hỗ trợ.')
    steps.push({ title: 'Mở ' + agentApps[input.app], action: { type: 'computer-use', argv: ['invoke', 'app.launchKnown', input.app] }, requiresApproval: true, approvalRisk: 'high' })
  }
  if (input.template === 'find' || input.template === 'launch') {
    if (!query || query.length > 200) throw new Error('Nhập một phần tiêu đề cửa sổ cần kiểm tra.')
    steps.push(read('Tìm cửa sổ theo tiêu đề', 'window.findText', query))
  } else if (input.template === 'check') {
    steps.push(read('Kiểm tra màn hình kết nối', 'display.list'))
  } else throw new Error('Mẫu công việc không hợp lệ.')
  return { goal, summary: 'Kế hoạch cố định do anh xem và xác nhận. Không tự mở rộng hoặc gửi kết quả cho AI.', steps, metadata: { bongAgentCenterFixed: true } }
}
export function agentProgress(workflow: Pick<CompanionWorkflow, 'steps'>) {
  const done = workflow.steps.filter(s => s.status === 'completed').length
  return { done, total: workflow.steps.length, percent: workflow.steps.length ? Math.round(done / workflow.steps.length * 100) : 0 }
}
export function verifyAgentWindowResult(output: unknown) {
  if (!output || typeof output !== 'object') return false
  const result = (output as { status?: unknown, result?: unknown }).result
  return Array.isArray(result) && result.length > 0
}
