<script setup lang="ts">
import { usePersonalMemoryStore } from '@proj-airi/stage-ui/stores/modules/personal-memory'
import { useCharacterNotebookStore } from '@proj-airi/stage-ui/stores/character'
import { useOnboardingStore } from '@proj-airi/stage-ui/stores/onboarding'
import { IconItem } from '@proj-airi/stage-ui/components'
import { useSettings } from '@proj-airi/stage-ui/stores/settings'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const router = useRouter()
const resolveAnimation = ref<() => void>()
const { t } = useI18n()
const settingsStore = useSettings()
const memory = usePersonalMemoryStore()
const notebook = useCharacterNotebookStore()
const onboarding = useOnboardingStore()
const quickLinks = computed(() => [{title:'Agent Center',detail:notebook.workflows.filter(w=>!['completed','cancelled'].includes(w.status)).length + ' công việc đang mở',to:'/settings/agent-center'}, {title:'Kết nối AI', detail:onboarding.hasEssentialProviderConfigured ? 'Đã cấu hình' : 'Thiết lập nhà cung cấp',to:'/settings/modules/consciousness'}, {title:'Trí nhớ',detail:memory.entries.length + ' ký ức',to:'/settings/memory'}, {title:'Lịch nhắc việc',detail:notebook.tasks.filter(t=>t.metadata?.bongLocalReminder === true && t.status === 'scheduled').length + ' lời nhắc',to:'/settings/reminders'},{title:'Giọng nói và quyền riêng tư',detail:'Mai Chi · Microphone · Chủ động',to:'/settings/system/general'}])

const removeBeforeEach = router.beforeEach(async (_, __, next) => {
  if (!settingsStore.usePageSpecificTransitions || settingsStore.disableTransitions) {
    next()
    return
  }

  await new Promise<void>((resolve) => {
    resolveAnimation.value = resolve
  })
  removeBeforeEach()
  next()
})

const settings = computed(() => {
  return router
    .getRoutes()
    .filter(route => route.meta?.settingsEntry)
    .sort((a, b) => (Number(a.meta?.order ?? 0) - Number(b.meta?.order ?? 0)))
    .map(route => ({
      title: route.meta?.titleKey ? t(route.meta.titleKey as string) : (route.meta?.title as string | undefined) ?? '',
      description: route.meta?.descriptionKey ? t(route.meta.descriptionKey as string) : (route.meta?.description as string | undefined) || '',
      icon: (route.meta?.icon as string | undefined) ?? '',
      to: route.path,
    }))
})
</script>

<template>
  <div flex="~ col gap-4" font-normal>
    <section class="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
      <div class="flex items-center gap-3">
        <img :src="'./bong-mascot.webp'" alt="" class="size-14 rounded-xl object-contain">
        <div><h2 class="text-xl font-bold">Trung tâm BÔNG</h2><p class="text-sm text-neutral-500">Tất cả thiết lập trợ lý cá nhân của anh.</p></div>
      </div>
      <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button v-for="link in quickLinks" :key="link.to" type="button" class="rounded-xl border border-emerald-100 bg-white p-3 text-left hover:border-emerald-500 dark:border-emerald-900 dark:bg-neutral-900" @click="router.push(link.to)">
          <strong class="text-sm">{{ link.title }}</strong><p class="mt-1 text-xs text-neutral-500">{{ link.detail }}</p>
        </button>
      </div>
    </section>
    <div flex="~ col gap-4" pb-12>
      <IconItem
        v-for="(setting, index) in settings"
        :key="setting.to"
        v-motion
        :initial="{ opacity: 0, y: 10 }"
        :enter="{ opacity: 1, y: 0 }"
        :duration="250"
        :style="{
          transitionDelay: `${index * 50}ms`, // delay between each item, unocss doesn't support dynamic generation of classes now
        }"
        :title="setting.title"
        :description="setting.description"
        :icon="setting.icon"
        :to="setting.to"
      />
    </div>
    <div
      v-motion
      text="neutral-200/50 dark:neutral-600/20" pointer-events-none
      fixed top="[calc(100dvh-12rem)]" bottom-0 right--10 z--1
      :initial="{ scale: 0.9, opacity: 0, rotate: 180 }"
      :enter="{ scale: 1, opacity: 1, rotate: 0 }"
      :duration="500"
      size-60
      flex items-center justify-center
    >
      <div v-motion text="60" i-solar:settings-bold-duotone />
    </div>
  </div>
</template>

<route lang="yaml">
meta:
  layout: settings
  titleKey: settings.title
  stageTransition:
    name: slide
</route>
