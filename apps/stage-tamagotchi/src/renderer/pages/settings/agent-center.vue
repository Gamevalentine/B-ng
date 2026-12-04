<script setup lang="ts">
import type { AgentApp, AgentTemplate } from '../../utils/bong-agent-plan'
import { useCharacterNotebookStore } from '@proj-airi/stage-ui/stores/character'
import { computed, ref } from 'vue'
import { useProactiveCompanionStore } from '../../stores/proactive-companion'
import { agentApps, agentProgress, buildAgentPlan } from '../../utils/bong-agent-plan'

const notebook = useCharacterNotebookStore()
const companion = useProactiveCompanionStore()
const goal = ref('')
const template = ref<AgentTemplate>('check')
const app = ref<AgentApp>('notepad')
const query = ref('Notepad')
const plan = ref<ReturnType<typeof buildAgentPlan>>()
const error = ref('')
const notice = ref('')
const busy = ref(false)
const filter = ref<'all' | 'open' | 'closed'>('open')
const terminal = (status: string) => ['completed','cancelled'].includes(status)
const workflows = computed(() => [...notebook.workflows].sort((a,b)=>b.updatedAt-a.updatedAt))
const shown = computed(() => workflows.value.filter(w=>filter.value==='all'||(filter.value==='closed'?terminal(w.status):!terminal(w.status))))
const approvals = computed(() => [...notebook.approvals].filter(a=>['pending','approved','executing'].includes(a.status)).sort((a,b)=>b.updatedAt-a.updatedAt))
const pending = computed(() => approvals.value.filter(a=>a.status==='pending').length)
const completed = computed(() => workflows.value.filter(w=>w.status==='completed').length)
const activity = computed(() => [...notebook.activityLog].sort((a,b)=>b.createdAt-a.createdAt).slice(0,15))
const labels: Record<string,string> = { scheduled:'Đã lên lịch',queued:'Chờ thực hiện',running:'Đang làm', 'waiting-approval':'Chờ duyệt',paused:'Tạm dừng',failed:'Có lỗi',completed:'Hoàn thành',cancelled:'Đã hủy',pending:'Chưa làm',skipped:'Bỏ qua',approved:'Đã duyệt',executing:'Đang thực hiện',rejected:'Từ chối' }
const statusLabel = (status:string)=>labels[status]??status
const date = (ms:number)=>new Date(ms).toLocaleString('vi-VN')
function changed(){plan.value=undefined;error.value='';notice.value=''}
function preview(){changed();try{plan.value=buildAgentPlan({goal:goal.value,template:template.value,app:app.value,query:query.value})}catch(e){error.value=e instanceof Error?e.message:'Không tạo được kế hoạch.'}}
async function submit(){
  if(!plan.value||busy.value)return
  busy.value=true;error.value='';notice.value=''
  try{
    await notebook.createWorkflow(plan.value)
    notice.value='Đã đưa công việc vào hàng đợi. BÔNG chưa thực hiện cho đến khi bộ chạy sẵn sàng.'
    plan.value=undefined;goal.value='';filter.value='open'
  }catch{error.value='Không thể đưa công việc vào hàng đợi.'}finally{busy.value=false}
}
async function resolve(id:string, decision:'approved'|'rejected'){
  if(busy.value)return
  busy.value=true;error.value='';notice.value=''
  try{
    const result=await notebook.resolveApproval(id,decision)
    if(result?.status!==decision)throw Error()
    notice.value=decision==='approved'?'Đã duyệt yêu cầu; thao tác Windows vẫn cần xác nhận riêng.':'Đã từ chối yêu cầu.'
  }catch{error.value='Không xác nhận được quyết định.'}finally{busy.value=false}
}
async function cancel(id:string){
  if(!confirm('Hủy các bước còn lại? Thao tác đang chạy có thể không dừng ngay.'))return
  await notebook.cancelWorkflow(id)
}
async function resume(id:string){
  if(!confirm('Tiếp tục từ bước đang dừng? Nếu thao tác trước chưa rõ kết quả, hãy kiểm tra thủ công trước.'))return
  await notebook.resumeWorkflow(id)
}
</script>

<template>
  <section class="agent-center" data-testid="bong-agent-center">
    <header class="hero">
      <div class="eyebrow"><span class="dot"/> BÔNG WORKSPACE</div>
      <h2>Agent Center</h2>
      <p>Giao việc, xem kế hoạch và theo dõi kết quả của BÔNG ở một nơi.</p>
      <div class="runner"><span class="dot" :class="{off:!companion.enabled || companion.mode==='sleep'}"/>{{ !companion.enabled?'Bộ chạy đang tắt':companion.mode==='sleep'?'BÔNG đang ngủ':'Bộ chạy đã bật · thực hiện khi anh đang dùng máy' }}</div>
      <RouterLink to="/settings/system/general" class="small-link">Cài đặt bộ chạy và quyền riêng tư</RouterLink>
    </header>
    <div class="stats">
      <div><span>Đang xử lý</span><strong>{{ workflows.filter(w=>!terminal(w.status)).length }}</strong></div>
      <div><span>Chờ duyệt</span><strong>{{ pending }}</strong></div>
      <div><span>Hoàn thành</span><strong>{{ completed }}</strong></div>
    </div>
    <section class="panel">
      <h3>Giao công việc mới</h3>
      <p class="muted">Chọn mẫu cố định, xem từng bước rồi xác nhận. Với mục tiêu tự do phức tạp, giao việc qua khung chat BÔNG; quy trình được tạo sẽ xuất hiện ở đây.</p>
      <form class="form" @submit.prevent="preview">
        <label>Mục tiêu<textarea v-model="goal" maxlength="500" required rows="2" placeholder="Ví dụ: Mở Notepad rồi kiểm tra cửa sổ" @input="changed"/></label>
        <label>Mẫu công việc<select v-model="template" @change="changed"><option value="check">Kiểm tra thiết bị và quyền</option><option value="find">Tìm cửa sổ đang mở</option><option value="launch">Mở ứng dụng và kiểm tra</option></select></label>
        <label v-if="template==='launch'">Ứng dụng<select v-model="app" @change="query=agentApps[app];changed()"><option v-for="(name,key) in agentApps" :key="key" :value="key">{{ name }}</option></select></label>
        <label v-if="template!=='check'">Một phần tiêu đề cửa sổ<input v-model="query" maxlength="200" required placeholder="Notepad" @input="changed"><small>Nhập theo ngôn ngữ Windows của anh. Không tìm thấy sẽ tạm dừng, không tự mở lại.</small></label>
        <button type="submit" class="primary" :disabled="busy">Xem kế hoạch</button>
      </form>
      <div v-if="plan" class="preview">
        <strong>Kế hoạch chờ xác nhận</strong>
        <ol><li v-for="(step,i) in plan.steps" :key="i"><span>{{ i+1 }}. {{ step.title }}</span><small>{{ step.requiresApproval?'Cần duyệt':'Chỉ đọc' }}</small><code>{{ step.action.argv.join(' ') }}</code></li></ol>
        <button class="primary" type="button" :disabled="busy" @click="submit">Xác nhận và giao việc</button>
        <button class="secondary" type="button" @click="changed">Hủy bản xem trước</button>
      </div>
      <p v-if="notice" class="muted" role="status">{{ notice }}</p><p v-if="error" class="error" role="alert">{{ error }}</p>
    </section>
    <section class="panel">
      <div class="heading"><h3>Yêu cầu phê duyệt</h3><span class="pill">{{ pending }} chờ duyệt</span></div>
      <p v-if="!approvals.length" class="empty">Không có yêu cầu đang chờ.</p>
      <article v-for="a in approvals" :key="a.id" class="item">
        <div class="heading"><strong>{{ a.title }}</strong><span class="pill">{{ statusLabel(a.status) }}</span></div>
        <p v-if="a.reason" class="muted">{{ a.reason }}</p>
        <code>{{ JSON.stringify(a.action.argv) }}</code>
        <small>Rủi ro: {{ a.risk==='critical'?'Rất cao':a.risk==='high'?'Cao':'Vừa' }}</small>
        <div v-if="a.status==='pending'" class="actions"><button class="primary" :disabled="busy" @click="resolve(a.id,'approved')">Cho phép một lần</button><button class="secondary" :disabled="busy" @click="resolve(a.id,'rejected')">Từ chối</button></div>
      </article>
    </section>
    <section class="panel">
      <div class="heading"><h3>Công việc</h3><div class="tabs"><button v-for="f in (['open','closed','all'] as const)" :key="f" :class="{selected:filter===f}" @click="filter=f">{{ {open:'Đang mở',closed:'Đã đóng',all:'Tất cả'}[f] }}</button></div></div>
      <p v-if="!shown.length" class="empty">Chưa có công việc trong mục này.</p>
      <article v-for="w in shown" :key="w.id" class="item">
        <div class="heading"><strong>{{ w.goal }}</strong><span class="pill">{{ statusLabel(w.status) }}</span></div>
        <small>{{ date(w.updatedAt) }} · {{ agentProgress(w).done }}/{{ w.steps.length }} bước hoàn thành · {{ w.revisionCount??0 }} lần điều chỉnh</small>
        <div class="track" role="progressbar" :aria-valuenow="agentProgress(w).percent" aria-valuemin="0" aria-valuemax="100"><span :style="{width:agentProgress(w).percent+'%'}"/></div>
        <details><summary>Xem kế hoạch và kết quả</summary><p class="muted">{{ w.summary }}</p>
          <ol><li v-for="(s,i) in w.steps" :key="s.id"><div class="heading"><span>{{ i+1 }}. {{ s.title }}</span><small>{{ statusLabel(s.status) }}</small></div><code>{{ s.action.type==='computer-use'?JSON.stringify(s.action.argv):JSON.stringify(s.action.action) }}</code><small v-if="s.requiresApproval">Cần duyệt</small><pre v-if="s.lastResult">{{ s.lastResult }}</pre></li></ol>
          <p v-if="w.lastEvaluation" class="muted">Đánh giá: {{ w.lastEvaluation }}</p>
        </details>
        <p v-if="w.lastError" class="error">{{ w.lastError }}</p>
        <div v-if="!terminal(w.status)" class="actions"><button v-if="w.status==='paused'||w.status==='failed'" class="secondary" @click="resume(w.id)">Tiếp tục</button><button class="secondary" @click="cancel(w.id)">Hủy việc</button></div>
      </article>
    </section>
    <section class="panel"><h3>Hoạt động gần đây</h3><p v-if="!activity.length" class="empty">Chưa có hoạt động.</p><div v-for="a in activity" :key="a.id" class="log"><span>{{ a.title }}</span><small>{{ date(a.createdAt) }}</small></div></section>
  </section>
</template>

<style scoped>
.agent-center{display:grid;gap:14px;min-width:0;padding-bottom:24px;--line:rgba(120,130,140,.22);--muted:#737b87}
.hero,.panel,.stats>div{border:1px solid var(--line);border-radius:16px;padding:16px;min-width:0}
.hero{background:linear-gradient(120deg,rgba(16,185,129,.12),rgba(14,116,144,.04))}
.eyebrow{font-size:10px;font-weight:700;letter-spacing:.12em;display:flex;align-items:center;gap:6px;color:#0d9488}.dot{width:8px;height:8px;display:inline-block;border-radius:50%;background:#10b981;flex-shrink:0}.dot.off{background:#a1a1aa}
h2{font-size:26px;line-height:1.2;font-weight:750;margin:8px 0}h3{font-size:16px;font-weight:650;margin:0}p{font-size:13px;line-height:1.5;margin:5px 0}.muted,small{color:var(--muted);font-size:12px;line-height:1.5}.runner{display:flex;align-items:center;gap:7px;font-size:12px;margin-top:12px}.small-link{color:#0d9488;font-size:12px;text-decoration:underline}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.stats span{font-size:11px;color:var(--muted)}.stats strong{display:block;font-size:24px;margin-top:4px;font-variant-numeric:tabular-nums}.stats>div{padding:12px}
.form{display:grid;gap:10px;margin-top:12px}label{display:grid;gap:5px;font-size:12px;font-weight:600}input,textarea,select{width:100%;box-sizing:border-box;background:transparent;color:inherit;border:1px solid var(--line);border-radius:9px;padding:9px;font-size:13px;outline-offset:2px}textarea{resize:vertical}select option{color:#222;background:white}
button{cursor:pointer;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:600}button:disabled{opacity:.5;cursor:not-allowed}.primary{background:#047857;color:white;justify-self:start}.secondary{border:1px solid var(--line)}.preview{border:1px solid #10b98166;border-radius:12px;padding:12px;margin-top:12px}.preview button+button{margin-left:6px}
.heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;min-width:0}.heading strong{overflow-wrap:anywhere}.pill{font-size:11px;border:1px solid var(--line);border-radius:20px;padding:3px 8px;white-space:nowrap}.item{border-top:1px solid var(--line);padding:12px 0 0;margin-top:12px;min-width:0}.actions,.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.tabs{margin-top:0}.tabs button{padding:5px 8px}.tabs .selected{background:#0d948820;color:#0d9488}.track{height:5px;background:var(--line);border-radius:8px;overflow:hidden;margin:9px 0}.track span{display:block;height:100%;background:#0d9488}details{font-size:12px}summary{cursor:pointer;font-weight:600;padding:5px 0}ol{padding:0;margin:8px 0;list-style:none}li{padding:8px 0;border-bottom:1px solid var(--line)}li small{display:block}code,pre{display:block;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;background:rgba(120,130,140,.08);padding:7px;border-radius:6px;max-height:180px;overflow:auto;margin:6px 0}.empty{padding:18px 4px;color:var(--muted);text-align:center}.error{color:#dc2626;overflow-wrap:anywhere}.log{display:grid;gap:3px;border-top:1px solid var(--line);padding:9px 0;font-size:12px;overflow-wrap:anywhere}
@media(max-width:450px){.stats>div{padding:8px}.stats strong{font-size:19px}.hero,.panel{padding:12px}}
</style>

<route lang="yaml">
meta:
  layout: settings
  title: Agent Center
  subtitle: Công việc và phê duyệt
  icon: i-solar:checklist-line-duotone
</route>
