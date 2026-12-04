<script setup lang="ts">
import type { PersonalMemoryKind } from '@proj-airi/stage-ui/stores/modules/personal-memory'

import { usePersonalMemoryStore } from '@proj-airi/stage-ui/stores/modules/personal-memory'
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'

// Native confirmation is used for destructive local-memory operations.
const confirmAction = globalThis.confirm.bind(globalThis)
const store = usePersonalMemoryStore()
const { entries, enabled } = storeToRefs(store)
const search = ref('')
const filter = ref('all')
const newMemory = ref('')
const newKind = ref<PersonalMemoryKind>('explicit')
const important = ref(false)
const importantOnly = ref(false)
const labels: Record<PersonalMemoryKind, string> = {
  profile: 'Thông tin',
  preference: 'Sở thích',
  habit: 'Thói quen',
  work: 'Công việc',
  goal: 'Mục tiêu',
  relationship: 'Mối quan hệ',
  explicit: 'Ghi nhớ chủ động',
}
const visibleEntries = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('vi')
  return entries.value.filter(entry =>
    (!importantOnly.value || entry.important)
    && (filter.value === 'all' || entry.kind === filter.value)
    && (!term || `${entry.value} ${labels[entry.kind]}`.toLocaleLowerCase('vi').includes(term)),
  ).toSorted((a, b) => Number(!!b.important) - Number(!!a.important) || b.updatedAt - a.updatedAt)
})

function addMemory() {
  const value = newMemory.value.trim()
  if (!value)
    return
  if (!enabled.value) {
    toast.error('Hãy bật bộ nhớ trước khi thêm ký ức.')
    return
  }
  if (!store.rememberExplicit(value, newKind.value, important.value)) {
    toast.error('Không thể lưu. Tránh mật khẩu, OTP, API key, dữ liệu nhạy cảm hoặc nội dung trùng lặp.')
    return
  }
  newMemory.value = ''
  toast.success('Đã ghi nhớ.')
}
function removeMemory(id: string, value: string) {
  if (!confirmAction(`Xóa ký ức này?\n\n${value.slice(0, 120)}`))
    return
  store.removeById(id)
  toast.success('Đã xóa ký ức.')
}
function clearAll() {
  if (!entries.value.length)
    return
  if (!confirmAction(`Xóa toàn bộ ${entries.value.length} ký ức? Thao tác này không thể hoàn tác.`))
    return
  store.clear()
  toast.success('Đã xóa toàn bộ ký ức.')
}
</script>

<template>
  <section class="bong-memory-page">
    <header class="bong-memory-header">
      <div>
        <h2><span i-solar:database-bold-duotone /> Bộ nhớ BÔNG</h2>
        <p>Kiểm soát những điều BÔNG ghi nhớ để hiểu anh hơn theo thời gian.</p>
      </div>
      <span class="bong-memory-count">{{ entries.length }} / 80 ký ức</span>
    </header>

    <div class="bong-memory-status">
      <div>
        <strong>Ghi nhớ hội thoại</strong>
        <p>{{ enabled ? 'Đang bật: BÔNG có thể ghi nhớ những thông tin phù hợp trong hội thoại.' : 'Đang tắt: BÔNG không tự ghi nhớ hoặc sử dụng bộ nhớ cá nhân.' }}</p>
      </div>
      <button type="button" class="bong-memory-switch" role="switch" :aria-checked="enabled" aria-label="Bật hoặc tắt ghi nhớ" :class="{ active: enabled }" @click="enabled = !enabled">
        <span />
      </button>
    </div>

    <form class="bong-memory-add" @submit.prevent="addMemory">
      <label for="bong-new-memory">Thêm điều BÔNG cần nhớ</label>
      <textarea id="bong-new-memory" v-model="newMemory" rows="3" maxlength="280" placeholder="Ví dụ: Anh thích được trả lời ngắn gọn, rõ ràng." />
      <label>Chủ đề <select v-model="newKind"><option v-for="(label, kind) in labels" :key="kind" :value="kind">{{ label }}</option></select></label>
      <label class="flex items-center gap-2 text-sm"><input v-model="important" type="checkbox"> Ký ức quan trọng</label>
      <div class="bong-memory-actions">
        <small>Không nhập mật khẩu, OTP, API key hoặc dữ liệu nhạy cảm. Tối đa 280 ký tự.</small>
        <button type="submit" :disabled="!enabled || !newMemory.trim()">
          <span i-solar:add-circle-line-duotone /> Ghi nhớ
        </button>
      </div>
    </form>

    <div class="bong-memory-list-heading">
      <div><h3>Ký ức đã lưu</h3><p>Anh có thể tìm kiếm và xóa từng ký ức không còn phù hợp.</p></div>
      <button type="button" class="bong-memory-danger" :disabled="!entries.length" @click="clearAll">
        <span i-solar:trash-bin-trash-line-duotone /> Xóa tất cả
      </button>
    </div>
    <label class="flex items-center gap-2 text-sm"><input v-model="importantOnly" type="checkbox"> Chỉ xem mục quan trọng</label>
    <div class="bong-memory-filters">
      <input v-model="search" type="search" aria-label="Tìm ký ức" placeholder="Tìm ký ức...">
      <select v-model="filter" aria-label="Lọc loại ký ức">
        <option value="all">
          Tất cả loại ký ức
        </option>
        <option v-for="(label, kind) in labels" :key="kind" :value="kind">
          {{ label }}
        </option>
      </select>
    </div>

    <div v-if="!visibleEntries.length" class="bong-memory-empty">
      <span i-solar:heart-angle-line-duotone />
      <strong>{{ entries.length ? 'Không tìm thấy ký ức phù hợp' : 'Chưa có ký ức nào được lưu' }}</strong>
      <p>{{ entries.length ? 'Hãy thử bộ lọc hoặc từ khóa khác.' : 'Thêm một điều muốn BÔNG nhớ ở phía trên.' }}</p>
    </div>
    <ul v-else class="bong-memory-list">
      <li v-for="entry in visibleEntries" :key="entry.id" class="bong-memory-item">
        <div>
          <div class="bong-memory-item-meta">
            <span class="bong-memory-kind">{{ labels[entry.kind] }}</span><time :datetime="new Date(entry.updatedAt).toISOString()">{{ new Date(entry.updatedAt).toLocaleString('vi-VN') }}</time>
          </div>
          <p>{{ entry.value }}</p>
          <button type="button" class="text-sm" :aria-pressed="!!entry.important" @click="store.setImportant(entry.id, !entry.important)">{{ entry.important ? '★ Quan trọng' : '☆ Đánh dấu quan trọng' }}</button>
          <small>{{ entry.source === 'user-explicit' ? 'Do anh yêu cầu ghi nhớ' : 'Được nhận diện từ hội thoại' }}</small>
        </div>
        <button type="button" :aria-label="`Xóa ký ức: ${entry.value.slice(0, 40)}`" @click="removeMemory(entry.id, entry.value)">
          <span i-solar:trash-bin-trash-line-duotone />
        </button>
      </li>
    </ul>
    <p class="bong-memory-notice">
      <span i-solar:info-circle-line-duotone /> Tắt bộ nhớ không xóa các ký ức đã lưu. Để xóa dữ liệu, sử dụng các nút xóa phía trên. Dữ liệu lưu cục bộ trong hồ sơ ứng dụng.
    </p>
  </section>
</template>

<style scoped>
.bong-memory-page { display:flex; flex-direction:column; gap:18px; padding-bottom:30px; color:#273957; }
.bong-memory-header,.bong-memory-status,.bong-memory-add,.bong-memory-item,.bong-memory-empty { border:1px solid #dce8fa; border-radius:22px; background:#fff; box-shadow:0 14px 36px #7296cd16; }
.bong-memory-header { padding:22px; display:flex; align-items:center; justify-content:space-between; gap:16px; background:linear-gradient(120deg,#fff,#f2f7ff 75%,#fff4fb); }
.bong-memory-header h2 { display:flex; align-items:center; gap:11px; font-size:25px; margin:0; color:#1b427e; }
.bong-memory-header h2 span { color:#4f87e9; }
.bong-memory-header p,.bong-memory-status p,.bong-memory-list-heading p { font-size:14px; margin:7px 0 0; color:#7b8ba7; line-height:1.5; }
.bong-memory-count { flex-shrink:0; border-radius:15px; background:#e6f1ff; padding:8px 12px; color:#4271c9; font-size:13px; font-weight:700; }
.bong-memory-status { padding:21px; display:flex; align-items:center; justify-content:space-between; gap:15px; }
.bong-memory-switch { flex:0 0 auto; position:relative; width:60px; height:34px; border:0; border-radius:100px; background:#c9d5e7; cursor:pointer; }
.bong-memory-switch.active { background:linear-gradient(115deg,#67abff,#3475f5); }
.bong-memory-switch span { position:absolute; left:4px; top:4px; width:26px; height:26px; border-radius:50%; background:#fff; box-shadow:0 3px 10px #3f558b35; transition:transform .2s; }
.bong-memory-switch.active span { transform:translateX(26px); }
.bong-memory-add { display:flex; flex-direction:column; gap:10px; padding:23px; }
.bong-memory-add label { font-weight:700; }
.bong-memory-add textarea,.bong-memory-filters input,.bong-memory-filters select { font:inherit; background:#fff; color:#2d3e59; border:1px solid #cedef2; border-radius:14px; padding:12px; outline:0; }
.bong-memory-add textarea { resize:vertical; min-height:96px; width:100%; }
.bong-memory-add textarea:focus,.bong-memory-filters input:focus,.bong-memory-filters select:focus { border-color:#65a0f8; box-shadow:0 0 0 3px #6b9ef522; }
.bong-memory-actions { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.bong-memory-actions small { color:#8090aa; line-height:1.5; }
.bong-memory-actions button { border:0; padding:11px 17px; background:linear-gradient(115deg,#69acff,#3676f0); color:white; border-radius:13px; font-weight:700; white-space:nowrap; cursor:pointer; }
.bong-memory-actions button:disabled,.bong-memory-danger:disabled { opacity:.5; cursor:not-allowed; }
.bong-memory-list-heading { display:flex; align-items:center; justify-content:space-between; gap:16px; }
.bong-memory-list-heading h3 { font-size:21px; margin:0; }
.bong-memory-danger { cursor:pointer; background:#fff8fb; border:1px solid #f1d0dd; border-radius:12px; color:#ba5979; padding:10px 13px; white-space:nowrap; }
.bong-memory-filters { display:flex; gap:12px; }
.bong-memory-filters input { min-width:0; flex:1; }
.bong-memory-filters select { width:min(220px,45%); }
.bong-memory-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:12px; }
.bong-memory-item { display:flex; gap:12px; justify-content:space-between; align-items:center; padding:17px; }
.bong-memory-item > div { min-width:0; overflow-wrap:anywhere; }
.bong-memory-item p { margin:12px 0 8px; line-height:1.55; white-space:pre-wrap; }
.bong-memory-item small,.bong-memory-item-meta time { font-size:12px; color:#8a9bb2; }
.bong-memory-item-meta { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.bong-memory-kind { background:#e9f3ff; color:#3470cd; border-radius:10px; padding:5px 10px; font-size:12px; font-weight:700; }
.bong-memory-item > button { flex-shrink:0; border:0; border-radius:12px; padding:11px; background:#fff3f7; color:#c55b82; font-size:18px; cursor:pointer; }
.bong-memory-item > button:hover { background:#ffe5ee; }
.bong-memory-empty { display:flex; flex-direction:column; gap:10px; align-items:center; text-align:center; padding:38px 20px; color:#8090aa; }
.bong-memory-empty > span { color:#ef8db7; font-size:33px; }
.bong-memory-empty strong { color:#556b92; }
.bong-memory-empty p { margin:0; }
.bong-memory-notice { display:flex; gap:10px; border-radius:14px; background:#ebf5ff; padding:13px; font-size:13px; color:#7386a6; line-height:1.6; }
@media(max-width:740px) { .bong-memory-header,.bong-memory-list-heading,.bong-memory-actions { flex-wrap:wrap; } .bong-memory-filters { flex-direction:column; } .bong-memory-filters select { width:100%; } }
</style>

<route lang="yaml">
meta:
  layout: settings
  titleKey: settings.pages.memory.title
  subtitleKey: settings.title
  descriptionKey: settings.pages.memory.description
  icon: i-solar:leaf-bold-duotone
  settingsEntry: true
  order: 5
  stageTransition:
    name: slide
</route>
