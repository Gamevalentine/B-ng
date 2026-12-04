<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const containerRef = ref<HTMLDivElement>()

// The slot content fills this box, so its size is the only measurement. The
// parent or the window gives a second answer whenever the box differs from
// them, as it does under a minimum height.
const width = ref(0)
const height = ref(0)
let observer: ResizeObserver | undefined
let frame = 0

function measure() {
  const element = containerRef.value
  if (!element)
    return
  width.value = element.clientWidth
  height.value = element.clientHeight
}

onMounted(() => {
  measure()
  frame = requestAnimationFrame(measure)
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    observer = new ResizeObserver(measure)
    observer.observe(containerRef.value)
  }
  window.addEventListener('resize', measure)
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.removeEventListener('resize', measure)
})

defineExpose({
  containerRef,
})
</script>

<template>
  <div ref="containerRef" h-full w-full>
    <slot :width="width" :height="height" />
  </div>
</template>
