<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCharacterNotebookStore } from '@proj-airi/stage-ui/stores/character'
const notebook = useCharacterNotebookStore()
const title = ref('')
const when = ref('')
const repeat = ref(false)
const priority = ref<'normal' | 'high'>('normal')
const error = ref('')
const permission = ref(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
async function enableDesktopNotifications() {
  if (typeof Notification === 'undefined') return
  try { permission.value = await Notification.requestPermission() }
  catch { permission.value = 'denied' }
}
const tasks = computed(() => notebook.tasks.filter(t => t.metadata?.bongLocalReminder === true && t.status !== 'dropped').toSorted((a,b) => (a.dueAt ?? 0)-(b.dueAt ?? 0)))
const view = ref<'month' | 'week' | 'day'>('month')
const selectedDay = ref(new Date())
function dayKey(d: Date) { return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-') }
const calendarDays = computed(() => {
  const d = new Date(selectedDay.value); d.setHours(0,0,0,0)
  if (view.value === 'month') { d.setDate(1); d.setDate(d.getDate() - (d.getDay()+6)%7) }
  else if (view.value === 'week') d.setDate(d.getDate() - (d.getDay()+6)%7)
  return Array.from({length:view.value==='month'?42:view.value==='week'?7:1}, (_, i) => { const date=new Date(d);date.setDate(d.getDate()+i);return date })
})
const periodTitle = computed(() => view.value === 'month' ? selectedDay.value.toLocaleDateString('vi-VN',{month:'long',year:'numeric'}) : calendarDays.value[0]!.toLocaleDateString('vi-VN') + (view.value==='week'?' – '+calendarDays.value[6]!.toLocaleDateString('vi-VN'):''))
function movePeriod(direction:number) { const d=new Date(selectedDay.value);if(view.value==='month'){d.setDate(1);d.setMonth(d.getMonth()+direction)}else d.setDate(d.getDate()+direction*(view.value==='week'?7:1));selectedDay.value=d }
function selectDay(date:Date) { selectedDay.value=new Date(date); when.value=dayKey(date)+'T09:00' }
function dayTasks(date:Date) { return tasks.value.filter(t=>t.dueAt && dayKey(new Date(t.dueAt))===dayKey(date)) }
const shownTasks = computed(() => tasks.value.filter(t=>t.dueAt && calendarDays.value.some(d=>dayKey(d)===dayKey(new Date(t.dueAt!)))))

function add() {
  error.value = ''
  const dueAt = new Date(when.value).getTime()
  if (!title.value.trim() || !Number.isFinite(dueAt) || dueAt <= Date.now()) { error.value = 'Nhập nội dung và thời điểm trong tương lai.'; return }
  const date = new Date(dueAt)
  notebook.scheduleTask({ title:title.value.trim().slice(0,160), dueAt, priority:priority.value, autonomy:'remind', recurrence:repeat.value ? {type:'daily',hour:date.getHours(),minute:date.getMinutes()} : undefined, metadata:{bongLocalReminder:true} })
  title.value = ''; when.value = ''
}
function cancel(id:string) { if (confirm('Hủy lời nhắc này?')) notebook.cancelLocalReminder(id) }
</script>
<template>
  <section class="space-y-4">
    <header class="rounded-2xl border border-emerald-200 p-4 dark:border-emerald-900">
      <h2 class="text-xl font-bold">Lịch nhắc việc</h2>
      <p class="mt-1 text-sm text-neutral-500">Lời nhắc lưu trên máy, hoạt động khi BÔNG đang chạy. Không cần Gemini; không tự thực hiện công việc.</p>
      <button v-if="permission !== 'granted'" type="button" class="mt-2 rounded-lg border px-3 py-2 text-sm" @click="enableDesktopNotifications">Cho phép thông báo trên màn hình</button>
      <p class="text-xs text-neutral-500">Nếu chưa cấp quyền, lời nhắc chỉ hiện trong BÔNG.</p>
    </header>
    <section class="rounded-2xl border border-emerald-200 p-3 dark:border-emerald-900">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="rounded-lg border px-3 py-1" @click="movePeriod(-1)">‹</button>
        <strong class="flex-1 text-center">{{ periodTitle }}</strong>
        <button type="button" class="rounded-lg border px-3 py-1" @click="movePeriod(1)">›</button>
        <button type="button" class="rounded-lg border px-3 py-1" @click="selectedDay = new Date()">Hôm nay</button>
      </div>
      <div class="my-3 flex gap-2"><button v-for="v in (['month','week','day'] as const)" :key="v" type="button" class="rounded-lg border px-3 py-1 text-sm" :class="view===v?'bg-emerald-700 text-white':''" @click="view=v">{{ {month:'Tháng',week:'Tuần',day:'Ngày'}[v] }}</button></div>
      <div class="grid gap-1" :class="view==='day'?'grid-cols-1':'grid-cols-7'">
        <div v-if="view!=='day'" v-for="label in ['T2','T3','T4','T5','T6','T7','CN']" :key="label" class="text-center text-xs text-neutral-500">{{ label }}</div>
        <button v-for="day in calendarDays" :key="dayKey(day)" type="button" class="min-h-14 rounded-lg border p-1 text-left text-xs" :class="[dayKey(day)===dayKey(selectedDay)?'border-emerald-500 bg-emerald-50 dark:bg-emerald-950':'border-neutral-200 dark:border-neutral-700',view==='month'&&day.getMonth()!==selectedDay.getMonth()?'opacity-50':'']" @click="selectDay(day)">
          <strong>{{ day.getDate() }}</strong><div v-for="t in dayTasks(day).slice(0,3)" :key="t.id" class="truncate rounded bg-emerald-100 px-1 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100">{{ t.title }}</div><span v-if="dayTasks(day).length>3">+{{ dayTasks(day).length-3 }}</span>
        </button>
      </div>
      <p class="mt-2 text-xs text-neutral-500">Chọn một ngày để điền ngày vào lời nhắc.</p>
    </section>
    <form class="flex flex-col gap-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-700" @submit.prevent="add">
      <label class="text-sm">Nội dung<input v-model="title" required maxlength="160" class="mt-1 w-full rounded-lg border border-neutral-300 bg-transparent p-2" placeholder="Ví dụ: Ôn bài"></label>
      <label class="text-sm">Ngày giờ (giờ máy)<input v-model="when" required type="datetime-local" class="mt-1 w-full rounded-lg border border-neutral-300 bg-transparent p-2"></label>
      <label class="text-sm">Mức ưu tiên<select v-model="priority" class="ml-2 rounded-lg border bg-transparent p-2"><option value="normal">Bình thường</option><option value="high">Quan trọng</option></select></label>
      <label class="flex items-center gap-2 text-sm"><input v-model="repeat" type="checkbox"> Lặp mỗi ngày sau khi đánh dấu hoàn thành</label>
      <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
      <button type="submit" class="self-start rounded-lg bg-emerald-700 px-4 py-2 text-white">Thêm lời nhắc</button>
    </form>
    <p v-if="!shownTasks.length" class="p-4 text-sm text-neutral-500">Chưa có lời nhắc.</p>
    <article v-for="task in shownTasks" :key="task.id" class="rounded-xl border border-neutral-200 p-4 dark:border-neutral-700">
      <strong>{{ task.title }}</strong>
      <p class="text-sm text-neutral-500">{{ task.dueAt ? new Date(task.dueAt).toLocaleString('vi-VN') : '' }} · {{ task.status === 'done' ? 'Đã xong' : task.lastNotifiedAt ? 'Đã nhắc' : 'Chờ nhắc' }}{{ task.recurrence ? ' · Hằng ngày' : '' }}</p>
      <div v-if="task.status !== 'done'" class="mt-3 flex gap-3 text-sm"><button type="button" class="text-emerald-700 dark:text-emerald-300" @click="notebook.markTaskDone(task.id)">Hoàn thành</button><button type="button" class="text-red-600" @click="cancel(task.id)">Hủy</button></div>
    </article>
  </section>
</template>
<route lang="yaml">
meta:
  layout: settings
  title: Lịch nhắc việc
</route>
