<script setup lang="ts">
import { Alert, ErrorContainer, RadioCardManySelect, RadioCardSimple } from '@proj-airi/stage-ui/components'
import { useAnalytics } from '@proj-airi/stage-ui/composables'
import { BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS, bongGeminiQuotaGuard } from '@proj-airi/stage-ui/stores/ai/chat-llm/bong-gemini-budget'
import { useAiriCardStore } from '@proj-airi/stage-ui/stores/modules/airi-card'
import { useConsciousnessStore } from '@proj-airi/stage-ui/stores/modules/consciousness'
import { useConsciousnessSettingsStore } from '@proj-airi/stage-ui/stores/modules/consciousness-settings'
import { useProviderConfigStore } from '@proj-airi/stage-ui/stores/providers/config'
import { useProviderStore } from '@proj-airi/stage-ui/stores/providers/provider'
import { FieldCheckbox, FieldRange } from '@proj-airi/ui'
import { storeToRefs } from 'pinia'
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

const providersStore = useProviderStore()
const providerStore = useProviderConfigStore()
const airiCardStore = useAiriCardStore()
const consciousnessStore = useConsciousnessStore()
const consciousnessSettingsStore = useConsciousnessSettingsStore()
const { configuredProviders } = storeToRefs(providerStore)
const { moduleChatProvidersMetadata } = storeToRefs(providersStore)
const { reasoning, temperatureEnabled, topPEnabled } = storeToRefs(consciousnessSettingsStore)
const {
  activeProvider,
  activeModel,
  customModelName,
  modelSearchQuery,
  supportsModelListing,
  providerModels,
  isLoadingActiveProviderModels,
  activeProviderModelError,
  temperature,
  topP,
} = storeToRefs(consciousnessStore)

const { t } = useI18n()
// These are only BÔNG's on-device counters, never Google's account/project quota.
const localGeminiBudget = shallowRef(bongGeminiQuotaGuard.snapshot())
const localGeminiLimits = BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS
const showLocalGeminiBudget = computed(() => activeProvider.value === 'google-generative-ai'
  && activeModel.value === 'gemini-3.5-flash-lite')
let budgetRefreshTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  localGeminiBudget.value = bongGeminiQuotaGuard.snapshot()
  budgetRefreshTimer = setInterval(() => {
    localGeminiBudget.value = bongGeminiQuotaGuard.snapshot()
  }, 5_000)
})
onUnmounted(() => {
  if (budgetRefreshTimer)
    clearInterval(budgetRefreshTimer)
})
const { trackModelSwitched, trackProviderClick } = useAnalytics()
watch(activeProvider, async (provider) => {
  if (!provider)
    return

  await consciousnessStore.loadModelsForProvider(provider)
}, { immediate: true })

async function persistSelection() {
  await airiCardStore.updateActiveCardConsciousness({ provider: activeProvider.value, model: activeModel.value })
}

function updateCustomModelName(value: string) {
  customModelName.value = value
}

async function selectModel(modelId: string) {
  const previousModelId = activeModel.value
  activeModel.value = modelId
  await persistSelection()

  if (previousModelId !== modelId)
    trackModelSwitched(previousModelId || 'none', modelId)
}

async function handleDeleteProvider(providerId: string) {
  await airiCardStore.clearProviderSelections(providerId)
  await providersStore.deleteProvider(providerId)
}

async function updateReasoning(value: boolean) {
  await consciousnessSettingsStore.setReasoning(value)
}

async function updateTemperatureEnabled(value: boolean) {
  await consciousnessSettingsStore.setTemperatureEnabled(value)
}

async function updateTopPEnabled(value: boolean) {
  await consciousnessSettingsStore.setTopPEnabled(value)
}
</script>

<template>
  <div bg="neutral-50 dark:[rgba(0,0,0,0.3)]" rounded-xl p-4 flex="~ col gap-4">
    <div>
      <div flex="~ col gap-4">
        <div>
          <h2 class="text-lg text-neutral-500 md:text-2xl dark:text-neutral-500">
            {{ t('settings.pages.providers.title') }}
          </h2>
          <div text="neutral-400 dark:neutral-400">
            <span>{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.description') }}</span>
          </div>
        </div>
        <div max-w-full>
          <!--
          fieldset has min-width set to --webkit-min-container, in order to use over flow scroll,
          we need to set the min-width to 0.
          See also: https://stackoverflow.com/a/33737340
        -->
          <fieldset
            v-if="moduleChatProvidersMetadata.length > 0"
            flex="~ row gap-4"
            min-w-0 overflow-x-auto scroll-smooth
            role="radiogroup"
          >
            <RadioCardSimple
              v-for="metadata in moduleChatProvidersMetadata"
              :id="metadata.id"
              :key="metadata.id"
              v-model="activeProvider"
              name="provider"
              :value="metadata.id"
              :title="metadata.localizedName || 'Không xác định'"
              :description="metadata.localizedDescription"
              @update:model-value="persistSelection"
              @click="trackProviderClick(metadata.id, 'consciousness')"
            >
              <template v-if="!metadata.id.startsWith('official-provider')" #topRight>
                <button
                  type="button"
                  class="rounded bg-neutral-100 p-1 text-neutral-600 transition-colors dark:bg-neutral-800/60 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-700/60"
                  @click.stop.prevent="handleDeleteProvider(metadata.id)"
                >
                  <div i-solar:trash-bin-trash-bold-duotone class="text-base" />
                </button>
              </template>

              <template v-if="configuredProviders[metadata.id] === false" #bottomRight>
                <div class="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-700 font-medium dark:bg-amber-900/30 dark:text-amber-300">
                  {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.health_check_failed') }}
                </div>
              </template>
            </RadioCardSimple>
            <RouterLink
              to="/settings/providers"
              border="2px solid"
              class="border-neutral-100 bg-white dark:border-neutral-900 hover:border-primary-500/30 dark:bg-neutral-900/20 dark:hover:border-primary-400/30"
              flex="~ col items-center justify-center"
              transition="all duration-200 ease-in-out"
              relative min-w-50 w-fit rounded-xl p-4
            >
              <div i-solar:add-circle-line-duotone class="text-2xl text-neutral-500 dark:text-neutral-500" />
              <div
                class="bg-dotted-neutral-200/80 dark:bg-dotted-neutral-700/50"
                absolute inset-0 z--1
                style="background-size: 10px 10px; mask-image: linear-gradient(165deg, white 30%, transparent 50%);"
              />
            </RouterLink>
          </fieldset>
          <div v-else>
            <RouterLink
              class="flex items-center gap-3 rounded-lg p-4"
              border="2 dashed neutral-200 dark:neutral-800"
              bg="neutral-50 dark:neutral-800"
              transition="colors duration-200 ease-in-out"
              to="/settings/providers"
            >
              <div i-solar:warning-circle-line-duotone class="text-2xl text-amber-500 dark:text-amber-400" />
              <div class="flex flex-col">
                <span class="font-medium">{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_providers_configured_title') }}</span>
                <span class="text-sm text-neutral-400 dark:text-neutral-500">{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_providers_configured_description') }}</span>
              </div>
              <div i-solar:arrow-right-line-duotone class="ml-auto text-xl text-neutral-400 dark:text-neutral-500" />
            </RouterLink>
          </div>
        </div>
      </div>
    </div>

    <section
      v-if="showLocalGeminiBudget"
      class="border border-primary-200 rounded-xl bg-primary-50/60 p-4 text-neutral-800 dark:border-primary-800 dark:bg-primary-900/20 dark:text-neutral-100"
      aria-label="Hạn mức Gemini cục bộ của BÔNG"
    >
      <div class="text-base font-semibold">
        Hạn mức an toàn AI trên máy này
      </div>
      <div class="mt-1 text-sm opacity-75">
        Gemini 3.5 Flash-Lite · bộ đếm riêng của BÔNG
      </div>
      <div class="grid grid-cols-1 mt-3 gap-2 text-sm sm:grid-cols-2">
        <div>Trong ngày (giờ Thái Bình Dương): <strong>{{ localGeminiBudget.localDayCount }} / {{ localGeminiLimits.requestsPerPacificDay }}</strong></div>
        <div>Trong 60 giây gần nhất: <strong>{{ localGeminiBudget.localMinuteCount }} / {{ localGeminiLimits.requestsPerRollingMinute }}</strong></div>
      </div>
      <p v-if="localGeminiBudget.coolingDown" class="mt-2 text-sm text-amber-700 font-medium dark:text-amber-300">
        Gemini vừa báo hạn mức; BÔNG đang tạm ngừng gọi lại tự động.
      </p>
      <p class="mt-2 text-xs opacity-70">
        Chỉ tính yêu cầu BÔNG đã ghi nhận trên máy này. Không phải số lượt còn lại của Google và không bao gồm các ứng dụng, thiết bị hay API key khác.
      </p>
    </section>

    <!-- Model selection section -->
    <div v-if="activeProvider && supportsModelListing">
      <div flex="~ col gap-4">
        <div>
          <h2 class="text-lg md:text-2xl">
            {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.title') }}
          </h2>
          <div class="flex flex-col items-start gap-1 text-neutral-400 md:flex-row md:items-center md:justify-between dark:text-neutral-400">
            <span>{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.subtitle') }}</span>
            <span v-if="activeModel" class="text-sm text-neutral-400 font-medium dark:text-neutral-400">{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.current_model_label') }} {{ activeModel }}</span>
          </div>
        </div>

        <!-- Loading state -->
        <div v-if="isLoadingActiveProviderModels" class="flex items-center justify-center py-4">
          <div class="mr-2 animate-spin">
            <div i-solar:spinner-line-duotone text-xl />
          </div>
          <span>{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.loading') }}</span>
        </div>

        <!-- Error state -->
        <template v-else-if="activeProviderModelError">
          <ErrorContainer
            :title="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.error')"
            :error="activeProviderModelError"
          />
          <!-- Manual model input fallback when model list fails to load -->
          <div class="mt-2">
            <label class="mb-1 block text-sm font-medium">
              {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.manual_model_name') }}
            </label>
            <input
              v-model="activeModel" type="text"
              class="w-full border border-neutral-300 rounded bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
              :placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.manual_model_placeholder')"
              @input="persistSelection"
            >
          </div>
        </template>

        <!-- No models available - Allow custom model input via search -->
        <!-- Only show when there are truly no models (not when fetch error occurred) to avoid competing UIs -->
        <template v-else-if="providerModels.length === 0 && !isLoadingActiveProviderModels && !activeProviderModelError">
          <Alert type="warning">
            <template #title>
              {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_models') }}
            </template>
            <template #content>
              {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_models_description') }}
            </template>
          </Alert>

          <!-- Using the new RadioCardManySelect component - works with empty list for custom input -->
          <RadioCardManySelect
            v-model:search-query="modelSearchQuery"
            :model-value="activeModel"
            :items="[]"
            :searchable="true"
            :allow-custom="true"
            :search-placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.search_placeholder')"
            :search-no-results-title="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_search_results')"
            :search-no-results-description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_search_results_description', { query: modelSearchQuery })"
            :search-results-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.search_results', { count: '{count}', total: '{total}' })"
            :custom-input-placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.custom_model_placeholder')"
            :expand-button-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.expand')"
            :collapse-button-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.collapse')"
            @update:model-value="selectModel"
            @update:custom-value="updateCustomModelName"
          />
        </template>

        <!-- Using the new RadioCardManySelect component -->
        <template v-else-if="providerModels.length > 0">
          <RadioCardManySelect
            v-model:search-query="modelSearchQuery"
            :model-value="activeModel"
            :items="providerModels"
            :searchable="true"
            :allow-custom="true"
            :search-placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.search_placeholder')"
            :search-no-results-title="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_search_results')"
            :search-no-results-description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.no_search_results_description', { query: modelSearchQuery })"
            :search-results-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.search_results', { count: '{count}', total: '{total}' })"
            :custom-input-placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.custom_model_placeholder')"
            :expand-button-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.expand')"
            :collapse-button-text="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.collapse')"
            expanded-class="mb-12"
            @update:model-value="selectModel"
            @update:custom-value="updateCustomModelName"
          />
        </template>
      </div>
    </div>

    <!-- Provider doesn't support model listing -->
    <div v-else-if="activeProvider && !supportsModelListing">
      <div flex="~ col gap-4">
        <div>
          <h2 class="text-lg text-neutral-500 md:text-2xl dark:text-neutral-400">
            {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.title') }}
          </h2>
          <div text="neutral-400 dark:neutral-500">
            <span>{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.subtitle') }}</span>
          </div>
        </div>

        <div
          class="flex items-center gap-3 border border-primary-200 rounded-lg bg-primary-50 p-4 dark:border-primary-800 dark:bg-primary-900/20"
        >
          <div i-solar:info-circle-line-duotone class="text-2xl text-primary-500 dark:text-primary-400" />
          <div class="flex flex-col">
            <span class="font-medium">{{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.not_supported')
            }}</span>
            <span class="text-sm text-primary-600 dark:text-primary-400">{{
              t('settings.pages.modules.consciousness.sections.section.provider-model-selection.not_supported_description') }}</span>
          </div>
        </div>

        <!-- Manual model input for providers without model listing -->
        <div class="mt-2">
          <label class="mb-1 block text-sm font-medium">
            {{ t('settings.pages.modules.consciousness.sections.section.provider-model-selection.manual_model_name') }}
          </label>
          <input
            v-model="activeModel" type="text"
            class="w-full border border-neutral-300 rounded bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
            :placeholder="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.manual_model_placeholder')"
            @input="persistSelection"
          >
        </div>
      </div>
    </div>

    <section
      v-if="activeProvider && activeModel"
      :class="['flex', 'flex-col', 'gap-4', 'border-t', 'border-neutral-200', 'pt-4', 'dark:border-neutral-800']"
    >
      <h2 :class="['text-lg', 'text-neutral-500', 'md:text-2xl', 'dark:text-neutral-400']">
        {{ t('settings.pages.modules.consciousness.sections.section.model-options.title') }}
      </h2>

      <FieldCheckbox
        :model-value="reasoning"
        :label="t('settings.pages.modules.consciousness.sections.section.model-options.thinking.label')"
        @update:model-value="updateReasoning"
      />
    </section>
  </div>

  <div v-if="activeProvider" :class="['bg-neutral-50 dark:bg-[rgba(0,0,0,0.3)]', 'rounded-xl', 'p-4', 'flex flex-col gap-4', 'mt-4']">
    <div :class="['flex flex-col gap-4']">
      <FieldCheckbox
        :model-value="temperatureEnabled"
        :label="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.temperature_enabled')"
        :description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.sampling_override_description')"
        @update:model-value="updateTemperatureEnabled"
      />
      <FieldRange
        v-if="temperatureEnabled"
        v-model="temperature"
        :label="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.temperature_label')"
        :description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.temperature_description')"
        :min="0"
        :max="2"
        :step="0.1"
        :format-value="value => value.toFixed(1)"
      />
      <FieldCheckbox
        :model-value="topPEnabled"
        :label="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.top_p_enabled')"
        :description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.sampling_override_description')"
        @update:model-value="updateTopPEnabled"
      />
      <FieldRange
        v-if="topPEnabled"
        v-model="topP"
        :label="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.top_p_label')"
        :description="t('settings.pages.modules.consciousness.sections.section.provider-model-selection.top_p_description')"
        :min="0"
        :max="1"
        :step="0.1"
        :format-value="value => value.toFixed(1)"
      />
    </div>
  </div>

  <div
    v-motion
    text="neutral-200/50 dark:neutral-600/20" pointer-events-none
    fixed top="[calc(100dvh-15rem)]" bottom-0 right--5 z--1
    :initial="{ scale: 0.9, opacity: 0, x: 20 }"
    :enter="{ scale: 1, opacity: 1, x: 0 }"
    :duration="500"
    size-60
    flex items-center justify-center
  >
    <div text="60" i-solar:ghost-bold-duotone />
  </div>
</template>

<route lang="yaml">
meta:
  layout: settings
  titleKey: settings.pages.modules.consciousness.title
  subtitleKey: settings.title
  stageTransition:
    name: slide
</route>
